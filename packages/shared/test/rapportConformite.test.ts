import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  avecControlesRecalcules,
  avisConformiteDiverge,
  blocageTransmissionConformite,
  conformiteIaSchema,
  controlesConformite,
  DEFAULT_PARAMETRES_IMF,
  fusionnerConstatsRepris,
  fusionnerPremierJet,
  identificationConformite,
  normalizeAvisConformite,
  normalizeFormulaires,
  premierJetParRegles,
  type DossierContexte,
} from '../dist/index.js';
import { close, excelExemple } from './fixtures.ts';

describe('Avis de conformité — format', () => {
  test('un ancien avis « Conforme » devient « Favorable » sans perte du commentaire', () => {
    const a = normalizeAvisConformite({ decision: 'CONFORME', commentaire: 'RAS', constats: [] });
    assert.equal(a.avis, 'FAVORABLE');
    assert.equal(a.commentaires, 'RAS');
    assert.equal(a.lieu, 'Kinshasa');
  });

  test('un ancien avis « Non conforme » devient « Défavorable »', () => {
    assert.equal(normalizeAvisConformite({ decision: 'NON_CONFORME' }).avis, 'DEFAVORABLE');
  });

  test('avis sous réserve : réserve conservée, lignes vides des listes retirées', () => {
    const a = normalizeAvisConformite({
      avis: 'FAVORABLE_SOUS_RESERVE',
      reserve: 'de conformité du taux',
      faiblesses: ['a', '', 'b'],
      recommandations: ['  ', 'r1'],
    });
    assert.equal(a.avis, 'FAVORABLE_SOUS_RESERVE');
    assert.equal(a.reserve, 'de conformité du taux');
    assert.deepEqual(a.faiblesses, ['a', 'b']);
    assert.deepEqual(a.recommandations, ['r1']);
  });

  test('un constat sans origine est un constat des manuels', () => {
    const a = normalizeAvisConformite({ constats: [{ exigence: 'KYC', statut: 'CONFORME' }] });
    assert.equal(a.constats[0].origine, 'manuel');
  });
});

// ── Identification et contrôles chiffrés ─────────────────────────────────

/** Cas du rapport papier n° 3 : 1 700 USD proposés à 5 %, caution cash 907,55 USD. */
function contexteConformite(over: { taux?: string; analyse?: null; nouveauClient?: boolean | null } = {}): DossierContexte {
  const formulaires = normalizeFormulaires({
    CF5_1_DEMANDEUR: { biens: [{ type: 'CDTG', description: 'Caution cash', valeurMarchande: '907.55' }] },
  });
  const analyse = excelExemple();
  analyse.cf25.montantPropose = '1700';
  analyse.cf25.echeanceMois = '6';
  analyse.cf25.tauxPeriodique = over.taux ?? '5';
  return {
    id: 'd1',
    reference: 'AGR-0042',
    etat: 'CONFORMITE',
    createdAt: '2026-10-09T00:00:00.000Z',
    produit: { code: 'AGR', label: 'Crédit AGR', famille: 'ACTIVITE' },
    payload: {
      numeroCompte: 'BBA0105558',
      devise: 'USD',
      montantSollicite: 3000,
      demandeur: { prenom: 'JUSTINE', nom: 'MABETA', postNom: 'KUTOLO' },
      business: { secteurBusiness: 'COMMERCE' },
      pret: { dureeMois: 6 },
    },
    client: { fullName: 'MABETA KUTOLO JUSTINE' },
    agent: { displayName: 'BOSSO LOUANGE' },
    analyste: { displayName: 'ANALYSTE TEST' },
    conformite: { displayName: 'LOIS NDUAYA' },
    analyse: over.analyse === null ? null : analyse,
    formulaires,
    parametres: { ...DEFAULT_PARAMETRES_IMF, grilleTaux: [{ min: 0, max: 5000, tauxMensuel: 0.04 }] },
    nouveauClient: over.nouveauClient === undefined ? true : over.nouveauClient,
  };
}

const constat = (cs: Array<{ id: string }>, id: string) => cs.find((c) => c.id === id) as any;

describe('Rapport de conformité — identification', () => {
  test('reprend client, montants, caution cash, cycle et taux du dossier', () => {
    const id = identificationConformite(contexteConformite());
    assert.equal(id.client, 'MABETA KUTOLO JUSTINE');
    assert.equal(id.agent, 'BOSSO LOUANGE');
    assert.equal(id.analyste, 'ANALYSTE TEST');
    assert.equal(id.secteur, 'COMMERCE');
    assert.equal(id.numeroCompte, 'BBA0105558');
    assert.equal(id.numeroDossier, 'AGR-0042');
    assert.equal(id.montantSollicite, 3000);
    assert.equal(id.montantPropose, 1700);
    close(id.cautionCash, 907.55);
    assert.equal(id.cycle, 1);
    assert.equal(id.dureeMois, 6);
    assert.equal(id.frequence, 'Mensuel');
    close(id.tauxMensuel, 0.05);
  });

  test('dossier sans analyse CF2 : pas d’erreur, montant proposé inconnu', () => {
    const id = identificationConformite(contexteConformite({ analyse: null }));
    assert.equal(id.montantPropose, null);
    assert.equal(id.tauxMensuel, null);
  });
});

describe('Rapport de conformité — contrôles chiffrés', () => {
  test('taux 5 % au-dessus de la grille à 4 % : non conforme', () => {
    const cs = controlesConformite(contexteConformite());
    const t = constat(cs, 'regle-taux');
    assert.equal(t.statut, 'NON_CONFORME');
    assert.equal(t.origine, 'regle');
    assert.match(t.commentaire, /5 %/);
    assert.match(t.commentaire, /4 %/);
  });

  test('taux saisi « 0.05 » : même contrôle que « 5 »', () => {
    assert.equal(constat(controlesConformite(contexteConformite({ taux: '0.05' })), 'regle-taux').statut, 'NON_CONFORME');
  });

  test('taux à 4 % : conforme', () => {
    assert.equal(constat(controlesConformite(contexteConformite({ taux: '4' })), 'regle-taux').statut, 'CONFORME');
  });

  test('caution cash 907,55 sur 1 700 : 53,38 % de couverture, conforme', () => {
    const c = constat(controlesConformite(contexteConformite()), 'regle-caution');
    assert.equal(c.statut, 'CONFORME');
    assert.match(c.commentaire, /53,38 %/);
  });

  test('montant proposé ≤ montant sollicité : conforme', () => {
    assert.equal(constat(controlesConformite(contexteConformite()), 'regle-montant').statut, 'CONFORME');
  });

  test('sans analyse : taux et caution à vérifier, sans erreur', () => {
    const cs = controlesConformite(contexteConformite({ analyse: null }));
    assert.equal(constat(cs, 'regle-taux').statut, 'A_VERIFIER');
    assert.equal(constat(cs, 'regle-caution').statut, 'A_VERIFIER');
  });
});

describe('Rapport de conformité — transmission au RC', () => {
  const avis = (over: Record<string, unknown>) => normalizeAvisConformite(over);
  const nonConforme = { id: 'x', exigence: 'Taux', statut: 'NON_CONFORME' };

  test('avis vide : transmission refusée', () => {
    assert.match(blocageTransmissionConformite(avis({})) ?? '', /Choisissez l’avis/);
  });

  test('sous réserve sans réserve : transmission refusée', () => {
    assert.match(blocageTransmissionConformite(avis({ avis: 'FAVORABLE_SOUS_RESERVE' })) ?? '', /Précisez la réserve/);
  });

  test('favorable avec un constat non conforme : orienter vers sous réserve ou défavorable', () => {
    const m = blocageTransmissionConformite(avis({ avis: 'FAVORABLE', constats: [nonConforme] })) ?? '';
    assert.match(m, /1 constat\(s\) non conforme\(s\)/);
    assert.match(m, /Favorable sous réserve/);
  });

  test('défavorable ou sous réserve renseignée : transmission autorisée', () => {
    assert.equal(blocageTransmissionConformite(avis({ avis: 'DEFAVORABLE', constats: [nonConforme] })), null);
    assert.equal(
      blocageTransmissionConformite(avis({ avis: 'FAVORABLE_SOUS_RESERVE', reserve: 'du taux', constats: [nonConforme] })),
      null,
    );
  });

  test('écart avec l’IA', () => {
    assert.equal(avisConformiteDiverge('NON_CONFORME', 'FAVORABLE'), true);
    assert.equal(avisConformiteDiverge('CONFORME', 'DEFAVORABLE'), true);
    assert.equal(avisConformiteDiverge('NON_CONFORME', 'FAVORABLE_SOUS_RESERVE'), false);
    assert.equal(avisConformiteDiverge(null, 'FAVORABLE'), null);
  });
});

describe('Rapport de conformité — premier jet', () => {
  test('par règles : une faiblesse et une recommandation par non-conformité, avis sous réserve suggéré', () => {
    const jet = premierJetParRegles(controlesConformite(contexteConformite()));
    assert.equal(jet.faiblesses.length, 1);
    assert.match(jet.faiblesses[0], /Taux d’intérêt conforme à la grille/);
    assert.deepEqual(jet.recommandations, ['Régulariser : Taux d’intérêt conforme à la grille']);
    assert.equal(jet.avisSuggere, 'FAVORABLE_SOUS_RESERVE');
  });

  test('par règles : sans non-conformité, avis favorable suggéré', () => {
    const jet = premierJetParRegles(controlesConformite(contexteConformite({ taux: '4' })));
    assert.deepEqual(jet.faiblesses, []);
    assert.equal(jet.avisSuggere, 'FAVORABLE');
  });

  test('la reprise ne remplace jamais ce que la conformité a écrit, ni son avis', () => {
    const a = normalizeAvisConformite({ avis: 'DEFAVORABLE', commentaires: 'écrit', faiblesses: [] });
    const f = fusionnerPremierJet(a, {
      commentaires: 'proposé',
      faiblesses: ['f1'],
      recommandations: ['r1'],
      avisSuggere: 'FAVORABLE',
    });
    assert.equal(f.commentaires, 'écrit');
    assert.deepEqual(f.faiblesses, ['f1']);
    assert.deepEqual(f.recommandations, ['r1']);
    assert.equal(f.avis, 'DEFAVORABLE');
  });

  test('un avis IA à l’ancien format reste lisible', () => {
    const ia = conformiteIaSchema.parse({ verdict: 'CONFORME', constats: [], resume: 'ok' });
    assert.deepEqual(ia.faiblesses, []);
    assert.deepEqual(ia.recommandations, []);
    assert.equal(ia.commentaires, '');
  });
});

describe('Rapport de conformité — corrections de revue', () => {
  const regleTaux = (statut: string) => ({ id: 'regle-taux', exigence: 'Taux', statut, origine: 'regle' });

  test('ancien avis jamais réenregistré : les contrôles recalculés bloquent « Favorable »', () => {
    const ancien = normalizeAvisConformite({ decision: 'CONFORME', constats: [] });
    const a = avecControlesRecalcules(ancien, controlesConformite(contexteConformite()));
    assert.match(blocageTransmissionConformite(a) ?? '', /1 constat\(s\) non conforme\(s\)/);
  });

  test('contrôle corrigé depuis l’enregistrement : plus de blocage fantôme', () => {
    const stocke = normalizeAvisConformite({ avis: 'FAVORABLE', constats: [regleTaux('NON_CONFORME')] });
    const a = avecControlesRecalcules(stocke, controlesConformite(contexteConformite({ taux: '4' })));
    assert.equal(blocageTransmissionConformite(a), null);
  });

  test('reprise des constats : statut et justification saisis par la conformité conservés', () => {
    const existants = normalizeAvisConformite({
      constats: [{ id: 'C1', exigence: 'KYC', statut: 'CONFORME', commentaire: 'levé', origine: 'manuel' }],
    }).constats;
    const repris = normalizeAvisConformite({
      constats: [
        { id: 'C1', exigence: 'KYC', statut: 'NON_CONFORME', commentaire: 'IA', origine: 'manuel' },
        { id: 'C2', exigence: 'LBC/FT', statut: 'A_VERIFIER', origine: 'manuel' },
      ],
    }).constats;
    const f = fusionnerConstatsRepris(existants, repris);
    assert.equal(f.length, 2);
    assert.equal(f[0].statut, 'CONFORME');
    assert.equal(f[0].commentaire, 'levé');
    assert.equal(f[1].exigence, 'LBC/FT');
  });
});
