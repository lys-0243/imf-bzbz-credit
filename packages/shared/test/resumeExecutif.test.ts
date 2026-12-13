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
  resumeExecutifHtml,
  texteResumeExecutif,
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
