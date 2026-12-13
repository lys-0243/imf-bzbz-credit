import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PARAMETRES_IMF,
  chiffresResumeExecutif,
  etatResumeExecutif,
  libelleCycle,
  lireSectionsIa,
  normalizeFormulaires,
  normaliserResumeExecutif,
  releveChangeDepuisRedaction,
  resumeExecutifHtml,
  texteResumeExecutif,
  texteResumePourIa,
  type BankingReleve,
  type DossierContexte,
  type ResumeExecutifData,
} from '../dist/index.js';

const bien = (type: string, valeurMarchande: string) => ({
  id: `b-${type}`,
  type,
  description: type,
  dateFabrication: '',
  etat: '',
  prixAchat: '',
  valeurMarchande,
  source: '',
});

function contexte(over: Partial<DossierContexte> = {}): DossierContexte {
  return {
    id: 'd1',
    reference: 'AGR-001',
    etat: 'DESCENTE',
    createdAt: '2026-12-01T10:00:00Z',
    produit: { code: 'AGR', label: 'Crédit AGR', famille: 'ACTIVITE' },
    payload: {
      devise: 'USD',
      pret: { montantDesire: 3000, dureeMois: 6, butInvestissement: 'Renforcer son stock' },
      business: { typeBusiness: 'Fast food', secteurBusiness: 'Restauration' },
    },
    client: { fullName: 'Guelord Nkuabileko' },
    agent: { displayName: 'Plamedi Kitoko' },
    analyse: null,
    formulaires: normalizeFormulaires({
      CF5_1_DEMANDEUR: { biens: [bien('ST', '1000'), bien('HYPO', '5000'), bien('CDTG', '300')] },
      CF5_1_GARANT: { biens: [bien('VEH', '2000')] },
    }),
    parametres: DEFAULT_PARAMETRES_IMF,
    nouveauClient: true,
    ...over,
  };
}

const chiffres = (ctx = contexte()) => chiffresResumeExecutif(ctx, { cycle: 1, recommandation: 'Avis favorable.' });

function brouillon(over: Partial<ResumeExecutifData> = {}): ResumeExecutifData {
  return {
    ...normaliserResumeExecutif(undefined),
    pronosticId: 'p1',
    sections: {
      presentation: 'Le client est commerçant.',
      contexte: 'Demande pour son stock.',
      analyse: 'Activité rentable.',
      releveBancaire: 'Quelques mouvements.',
      garanties: 'Garanti par un véhicule.',
      ratios: 'Ratios satisfaisants.',
    },
    ...over,
  };
}

describe('chiffresResumeExecutif', () => {
  test('en-tête repris de la demande', () => {
    const c = chiffres();
    assert.equal(c.devise, 'USD');
    assert.equal(c.montantSollicite, 3000);
    assert.equal(c.dureeMois, 6);
    assert.equal(c.objet, 'Renforcer son stock');
    assert.equal(c.typeActivite, 'Fast food');
    assert.equal(c.cycle, 1);
    assert.equal(c.recommandation, 'Avis favorable.');
  });

  test('garanties : stock, matérielles, financières (demandeur + garant)', () => {
    assert.deepEqual(chiffres().garanties, { stock: 1000, materielles: 7000, financieres: 300, total: 8300 });
  });

  test('sans analyse CF2 : pas de compte de résultat, pas d’exception', () => {
    const c = chiffres();
    assert.equal(c.compteResultat, null);
    assert.equal(c.capacite, null);
  });

  test('dossier vide : chiffres à zéro', () => {
    const c = chiffresResumeExecutif(contexte({ payload: {}, formulaires: normalizeFormulaires({}) }), {
      cycle: 2,
      recommandation: '',
    });
    assert.deepEqual(c.garanties, { stock: 0, materielles: 0, financieres: 0, total: 0 });
    assert.equal(c.montantSollicite, null);
  });
});

describe('etatResumeExecutif', () => {
  const c = chiffres();
  const courant = { chiffres: c, pronosticId: 'p1', pronosticAJour: true };
  const signe = (ch = c) =>
    brouillon({ signature: { nomSignataire: 'Plamedi Kitoko', signeAt: '2026-12-13T10:00:00Z', pronosticId: 'p1', chiffres: ch } });

  test('à rédiger, brouillon, signé', () => {
    assert.equal(etatResumeExecutif(null, courant), 'A_REDIGER');
    assert.equal(etatResumeExecutif(normaliserResumeExecutif(undefined), courant), 'A_REDIGER');
    assert.equal(etatResumeExecutif(brouillon(), courant), 'BROUILLON');
    assert.equal(etatResumeExecutif(signe(), courant), 'SIGNE');
  });

  test('à re-signer : chiffres changés, pronostic périmé ou différent', () => {
    const autres = { ...c, garanties: { ...c.garanties, total: 9000 } };
    assert.equal(etatResumeExecutif(signe(), { ...courant, chiffres: autres }), 'A_RESIGNER');
    assert.equal(etatResumeExecutif(signe(), { ...courant, pronosticAJour: false }), 'A_RESIGNER');
    assert.equal(etatResumeExecutif(signe(), { ...courant, pronosticId: 'p2' }), 'A_RESIGNER');
  });
});

test('normaliserResumeExecutif : vide et partiel', () => {
  const vide = normaliserResumeExecutif(undefined);
  assert.equal(vide.signature, null);
  assert.equal(vide.sections.presentation, '');
  assert.equal(vide.manuel.codeClient, '');
  const partiel = normaliserResumeExecutif({ manuel: { codeClient: 'BBA01' }, sections: { contexte: 'abc' } });
  assert.equal(partiel.manuel.codeClient, 'BBA01');
  assert.equal(partiel.sections.contexte, 'abc');
  assert.equal(partiel.sections.ratios, '');
});

test('texteResumeExecutif', () => {
  const t = texteResumeExecutif(brouillon(), chiffres());
  for (const attendu of ['Présentation du client', 'Le client est commerçant.', 'Ratios satisfaisants.', 'Avis favorable.']) {
    assert.ok(t.includes(attendu), attendu);
  }
});

test('resumeExecutifHtml', () => {
  const d = brouillon({ sections: { ...brouillon().sections, presentation: '<script>x</script>' } });
  const html = resumeExecutifHtml(d, chiffres(), { signataire: 'Plamedi Kitoko', signeAt: '2026-12-13T10:00:00Z' });
  for (const attendu of [
    'Résumé Exécutif de la Demande de crédit AGR USD',
    '100 %',
    '80 %',
    '50 %',
    '40 %',
    '25 %',
    'TOTAL',
    'Fait à Kinshasa, le 13/12/2026',
    'Plamedi Kitoko',
    '&lt;script&gt;',
  ]) {
    assert.ok(html.includes(attendu), attendu);
  }
  assert.ok(!html.includes('<script>'));
});

test('libelleCycle', () => {
  assert.equal(libelleCycle(1), '1ère');
  assert.equal(libelleCycle(2), '2e');
});

describe('lireSectionsIa', () => {
  const complet = {
    presentation: 'a', contexte: 'b', analyse: 'c', releveBancaire: 'd', garanties: 'e', ratios: 'f',
  };
  test('JSON complet', () => {
    assert.deepEqual(lireSectionsIa(JSON.stringify(complet)), complet);
  });
  test('bloc ```json', () => {
    assert.deepEqual(lireSectionsIa('Voici :\n```json\n' + JSON.stringify(complet) + '\n```'), complet);
  });
  test('clé manquante ou vide → null', () => {
    const { ratios: _r, ...sans } = complet;
    assert.equal(lireSectionsIa(JSON.stringify(sans)), null);
    assert.equal(lireSectionsIa(JSON.stringify({ ...complet, ratios: '  ' })), null);
  });
  test('texte non JSON → null', () => {
    assert.equal(lireSectionsIa('Je ne peux pas répondre.'), null);
  });
});

describe('Résumé exécutif — revue finale', () => {
  test('la durée vient de la demande, pas de la décision du comité (le résumé signé ne bouge pas après envoi)', () => {
    const avant = chiffres();
    const apresComite = chiffres(
      contexte({
        formulaires: normalizeFormulaires({
          CF5_1_DEMANDEUR: { biens: [bien('ST', '1000'), bien('HYPO', '5000'), bien('CDTG', '300')] },
          CF5_1_GARANT: { biens: [bien('VEH', '2000')] },
          DECISION_COMITE: { decision: 'APPROUVE', montantApprouve: '2500', dureeMois: '12' },
        }),
      }),
    );
    assert.equal(avant.dureeMois, 6);
    assert.equal(apresComite.dureeMois, 6);
  });

  test('le texte transmis à l’IA de l’analyste ne contient ni identité, ni code client, ni signataire', () => {
    const d = brouillon({
      manuel: { codeClient: 'BBA01', soldeUsd: '233,95', soldeCdf: '' },
      sections: {
        ...brouillon().sections,
        presentation: 'Guelord Nkuabileko, né(e) le 12/03/1985, résidant Av. Kasa-Vubu 12, Q. Matonge. Le client tient un fast food.',
      },
    });
    const c = chiffres();
    const signe = { ...d, signature: { nomSignataire: 'Plamedi Kitoko', signeAt: '2026-12-13T10:00:00Z', pronosticId: 'p1', chiffres: c } };
    const t = texteResumePourIa(signe);
    for (const interdit of ['BBA01', '12/03/1985', 'Kasa-Vubu', 'Matonge', 'Plamedi', 'Nkuabileko']) {
      assert.ok(!t.includes(interdit), interdit);
    }
    assert.match(t, /Le client tient un fast food\./);
    assert.match(t, /Garanties/);
  });
});

describe('Résumé exécutif — relevé CBS', () => {
  const releve = (usd: number): BankingReleve => ({
    numeroCompte: '1002003001',
    codeClient: 'BBA0118724',
    intitule: 'NKUABILEKO Guelord',
    extraitLe: '2026-12-13T10:00:00Z',
    periode: { du: '2026-09-13', au: '2026-12-13' },
    soldes: { USD: usd, CDF: 50000 },
    mouvements: [],
  });
  const avec = (r: BankingReleve | null) => chiffresResumeExecutif(contexte(), { cycle: 1, recommandation: 'Avis favorable.', releve: r });

  test('code client et soldes viennent du relevé', () => {
    const c = avec(releve(233.95));
    assert.equal(c.codeClient, 'BBA0118724');
    assert.deepEqual(c.soldes, { USD: 233.95, CDF: 50000 });
    assert.equal(c.releveExtraitLe, '2026-12-13T10:00:00Z');
    const html = resumeExecutifHtml(brouillon(), c);
    assert.match(html, /BBA0118724/);
    assert.match(html, /233,95 USD/);
  });

  test('sans relevé : repli sur les champs saisis des anciens résumés', () => {
    const c = avec(null);
    assert.equal(c.codeClient, null);
    const html = resumeExecutifHtml(brouillon({ manuel: { codeClient: 'ANCIEN01', soldeUsd: '', soldeCdf: '' } }), c);
    assert.match(html, /ANCIEN01/);
  });

  test('relevé actualisé après signature → à re-signer', () => {
    const c1 = avec(releve(100));
    const signe = { ...brouillon(), signature: { nomSignataire: 'P K', signeAt: '2026-12-13T10:00:00Z', pronosticId: 'p1', chiffres: c1 } };
    assert.equal(etatResumeExecutif(signe, { chiffres: c1, pronosticId: 'p1', pronosticAJour: true }), 'SIGNE');
    assert.equal(etatResumeExecutif(signe, { chiffres: avec(releve(900)), pronosticId: 'p1', pronosticAJour: true }), 'A_RESIGNER');
  });
});

describe('Relevé actualisé après la rédaction du résumé', () => {
  test('signature refusée tant que le résumé n’est pas régénéré', () => {
    const redige = normaliserResumeExecutif({ genereAt: '2026-12-13T09:00:00Z', releveExtraitLe: '2026-12-13T08:00:00Z' });
    assert.equal(redige.releveExtraitLe, '2026-12-13T08:00:00Z');
    assert.equal(releveChangeDepuisRedaction(redige, '2026-12-13T08:00:00Z'), false);
    assert.equal(releveChangeDepuisRedaction(redige, '2026-12-13T11:00:00Z'), true);
    const sansReleve = normaliserResumeExecutif({ genereAt: '2026-12-13T09:00:00Z' });
    assert.equal(releveChangeDepuisRedaction(sansReleve, '2026-12-13T11:00:00Z'), true);
    assert.equal(releveChangeDepuisRedaction(sansReleve, null), false);
  });
});
