import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PARAMETRES_IMF,
  emptyApproPca,
  genererDocumentHtml,
  normalizeApproPca,
  normalizeParametresImf,
  numeroMemoConseil,
  preremplirApproPca,
  normalizeFormulaires,
  tauxFraisDossierMemo,
  type DossierContexte,
} from '../dist/index.js';
import { excelExemple } from './fixtures.ts';

function contexte(appro: Record<string, unknown>): DossierContexte {
  return {
    id: 'd1',
    reference: 'AGR-TEST',
    etat: 'CONSEIL',
    createdAt: '2026-10-09T00:00:00.000Z',
    produit: { code: 'AGR', label: 'Crédit AGR', famille: 'ACTIVITE' },
    payload: { devise: 'USD', montantSollicite: 3000, demandeur: { prenom: 'JUSTINE', nom: 'KUTOLO' }, pret: { dureeMois: 6 } },
    client: { fullName: 'KUTOLO JUSTINE' },
    agent: null,
    analyse: excelExemple(),
    formulaires: normalizeFormulaires({
      DECISION_COMITE: { montantApprouve: '1700', dureeMois: '6', decision: 'APPROUVE' },
      APPRO_PCA: appro,
    }),
    parametres: DEFAULT_PARAMETRES_IMF,
    nouveauClient: true,
  };
}

describe('Mémo du Conseil (APPRO PCA)', () => {
  test('numéro proposé : ordre/CDT-produit/agence/mois/année', () => {
    assert.equal(
      numeroMemoConseil({ ordre: 3, produitCode: 'agr', codeAgence: 'btl', date: new Date('2026-06-15T10:00:00Z') }),
      '3/CDT-AGR/BTL/06/2026',
    );
  });

  test('préremplissage : ne remplace jamais une saisie du Conseil', () => {
    const vide = preremplirApproPca(emptyApproPca(), { numeroMemo: '4/CDT-AGR/SIEGE/12/2026', agence: 'SIEGE', dateDemande: '2026-12-14' });
    assert.equal(vide.numeroMemo, '4/CDT-AGR/SIEGE/12/2026');
    assert.equal(vide.agence, 'SIEGE');
    assert.equal(vide.dateDemande, '2026-12-14');
    const saisi = preremplirApproPca({ ...emptyApproPca(), numeroMemo: 'manuel' }, { numeroMemo: 'auto', agence: 'X', dateDemande: '2026-12-14' });
    assert.equal(saisi.numeroMemo, 'manuel');
  });

  test('conditions du Conseil conservées par la normalisation', () => {
    assert.equal(normalizeApproPca({ conditionsCa: '  Versements tous les jours ' }).conditionsCa, 'Versements tous les jours');
    assert.equal(emptyApproPca().conditionsCa, '');
  });

  test('agence et code agence : paramètres avec valeurs par défaut', () => {
    const p = normalizeParametresImf({});
    assert.ok(p.institution.agence && p.institution.codeAgence);
  });

  test('frais de dossier du mémo = dossier + décaissement (2,5 %)', () => {
    assert.ok(Math.abs(tauxFraisDossierMemo(DEFAULT_PARAMETRES_IMF) - 0.025) < 1e-9);
  });

  test('lettre et contrat reprennent la condition du Conseil une fois approuvée', () => {
    const ctx = contexte({ decision: 'APPROUVE', conditionsCa: 'Obligation de faire les versements tous les jours' });
    const lettre = genererDocumentHtml('LETTRE', ctx);
    const contrat = genererDocumentHtml('CONTRAT', ctx);
    assert.match(lettre, /versements tous les jours/);
    assert.match(contrat, /versements tous les jours/);
    const sansDecision = contexte({ decision: '', conditionsCa: 'Obligation de faire les versements tous les jours' });
    assert.doesNotMatch(genererDocumentHtml('LETTRE', sansDecision), /versements tous les jours/);
  });
});
