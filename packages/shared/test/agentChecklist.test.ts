import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  AGENT_CHECKLIST_CATALOG,
  etatLigneChecklist,
  fichesAnalyseManquantes,
  issuesChecklistPourScore,
  libelleLigneChecklist,
  validateAgentChecklist,
  type SourcesChecklist,
} from '../dist/index.js';

const item = (id: string) => {
  const it = AGENT_CHECKLIST_CATALOG.find((i) => i.id === id);
  assert.ok(it, id);
  return it;
};

const TOUTES = ['CF1', 'CF2', 'CF3', 'CF4', 'CF5_1_DEMANDEUR', 'CF5_1_GARANT', 'CF6_1'];

const sources = (over: Partial<SourcesChecklist> = {}): SourcesChecklist => ({
  acteSigneAt: null,
  fichesRemplies: [],
  preComiteComplet: false,
  resume: null,
  ...over,
});

describe('etatLigneChecklist', () => {
  test('formulaire de demande : rempli à la réception, même sans sources', () => {
    const e = etatLigneChecklist(item('formulaire_demande_credit'), new Set(), null, null, true, 'AGR');
    assert.deepEqual(e, { etat: 'FAIT', libelle: 'Rempli à la réception', automatique: true });
  });

  test('acte d’engagement signé ou non', () => {
    const signe = etatLigneChecklist(
      item('acte_engagement_agent'),
      new Set(),
      sources({ acteSigneAt: '2026-12-12T10:00:00Z' }),
      null,
      true,
      'AGR',
    );
    assert.deepEqual(signe, { etat: 'FAIT', libelle: 'Signé le 12/12/2026', automatique: true });
    const non = etatLigneChecklist(item('acte_engagement_agent'), new Set(), sources(), null, true, 'AGR');
    assert.deepEqual(non, { etat: 'A_FAIRE', libelle: 'Non signé', automatique: true });
  });

  test('fiches d’analyse : toutes, une manquante, sans garant', () => {
    const ok = etatLigneChecklist(item('fiche_analyse'), new Set(), sources({ fichesRemplies: TOUTES }), null, true, 'AGR');
    assert.deepEqual(ok, { etat: 'FAIT', libelle: 'Fiches remplies', automatique: true });
    const sansCf4 = etatLigneChecklist(
      item('fiche_analyse'),
      new Set(),
      sources({ fichesRemplies: TOUTES.filter((c) => c !== 'CF4') }),
      null,
      true,
      'AGR',
    );
    assert.deepEqual(sansCf4, { etat: 'A_FAIRE', libelle: 'Il manque : CF4', automatique: true });
    const sansGarant = etatLigneChecklist(
      item('fiche_analyse'),
      new Set(),
      sources({ fichesRemplies: ['CF1', 'CF2', 'CF3', 'CF5_1_DEMANDEUR', 'CF6_1'] }),
      null,
      false,
      'AGR',
    );
    assert.equal(sansGarant.etat, 'FAIT');
  });

  test('fiche pré-comité complète', () => {
    const e = etatLigneChecklist(
      item('fiche_visite_pre_comite'),
      new Set(),
      sources({ preComiteComplet: true }),
      null,
      true,
      'AGR',
    );
    assert.deepEqual(e, { etat: 'FAIT', libelle: 'Remplie', automatique: true });
  });

  test('plan de route : activité et domicile', () => {
    const ok = etatLigneChecklist(
      item('plan_de_route'),
      new Set(['plan_de_route', 'plan_de_route_domicile']),
      sources(),
      null,
      true,
      'AGR',
    );
    assert.deepEqual(ok, { etat: 'FAIT', libelle: 'Fourni', automatique: true });
    const un = etatLigneChecklist(item('plan_de_route'), new Set(['plan_de_route']), sources(), null, true, 'AGR');
    assert.equal(un.etat, 'A_FAIRE');
  });

  test('lettre de demande : pièce ordinaire', () => {
    const e = etatLigneChecklist(item('lettre_demande_pret'), new Set(), sources(), null, true, 'AGR');
    assert.deepEqual(e, { etat: 'NON_FOURNIE', libelle: 'Non fourni', automatique: false });
  });

  test('sans sources, une ligne automatique est à faire', () => {
    const e = etatLigneChecklist(item('acte_engagement_agent'), new Set(), null, null, true, 'AGR');
    assert.equal(e.etat, 'A_FAIRE');
  });
});

test('fichesAnalyseManquantes', () => {
  assert.deepEqual(fichesAnalyseManquantes([], false), ['CF1', 'CF2', 'CF3', 'CF5.1', 'CF6.1']);
  assert.deepEqual(fichesAnalyseManquantes(['CF1', 'CF2', 'CF3', 'CF5_1_DEMANDEUR', 'CF6_1'], true), ['CF4', 'CF5.2']);
});

describe('validateAgentChecklist : lettre de demande bloquante', () => {
  const answers = { flags: { hasGarant: true }, values: {} };
  test('sans lettre → pièce manquante', () => {
    const issues = validateAgentChecklist('ACTIVITE', {}, answers, new Set(), 'résumé', { produitCode: 'AGR' });
    assert.ok(issues.some((i) => i.itemId === 'lettre_demande_pret' && i.reason === 'Pièce manquante'));
  });
  test('avec lettre → pas d’issue pour elle', () => {
    const issues = validateAgentChecklist('ACTIVITE', {}, answers, new Set(['lettre_demande_pret']), 'résumé', { produitCode: 'AGR' });
    assert.ok(!issues.some((i) => i.itemId === 'lettre_demande_pret'));
  });
});

describe('lettre de demande : Dare-Dare et score', () => {
  const answers = { flags: { hasGarant: true }, values: {} };
  test('Dare-Dare (pas d’onglet checklist) → lettre non exigée', () => {
    const issues = validateAgentChecklist('ACTIVITE', {}, answers, new Set(), 'résumé', { produitCode: 'DARE_DARE' });
    assert.ok(!issues.some((i) => i.itemId === 'lettre_demande_pret'));
  });
  test('AGR → lettre exigée', () => {
    const issues = validateAgentChecklist('ACTIVITE', {}, answers, new Set(), 'résumé', { produitCode: 'AGR' });
    assert.ok(issues.some((i) => i.itemId === 'lettre_demande_pret'));
  });
  test('le score ignore les pièces bloquantes et le résumé exécutif', () => {
    const issues = validateAgentChecklist('ACTIVITE', {}, answers, new Set(), '');
    const pourScore = issuesChecklistPourScore(issues);
    assert.ok(!pourScore.some((i) => i.itemId === 'lettre_demande_pret' || i.itemId === 'resume_executif'));
  });
});

describe('produit pilote AGR uniquement', () => {
  const answers = { flags: { hasGarant: true }, values: {} };
  test('hors AGR : pas de ligne automatique', () => {
    const e = etatLigneChecklist(item('formulaire_demande_credit'), new Set(), null, null, true, 'SALAIRE');
    assert.equal(e.automatique, false);
    const p = etatLigneChecklist(item('piece_identite'), new Set(['piece_identite']), null, null, true, 'SALAIRE');
    assert.equal(p.automatique, false);
  });
  test('hors AGR : lettre non exigée', () => {
    const issues = validateAgentChecklist('ACTIVITE', {}, answers, new Set(), 'x', { produitCode: 'SALAIRE' });
    assert.ok(!issues.some((i) => i.itemId === 'lettre_demande_pret'));
  });
});

describe('résumé exécutif dans la checklist AGR', () => {
  const answers = { flags: { hasGarant: true }, values: {} };
  const avecResume = (resume: SourcesChecklist['resume']) => sources({ resume });
  test('états de la ligne', () => {
    const it = item('resume_executif_pdf');
    assert.deepEqual(etatLigneChecklist(it, new Set(), avecResume(null), null, true, 'AGR'), {
      etat: 'A_FAIRE', libelle: 'À rédiger', automatique: true,
    });
    assert.equal(etatLigneChecklist(it, new Set(), avecResume({ etat: 'BROUILLON', signeAt: null }), null, true, 'AGR').libelle, 'Brouillon');
    assert.deepEqual(
      etatLigneChecklist(it, new Set(), avecResume({ etat: 'SIGNE', signeAt: '2026-12-13T10:00:00Z' }), null, true, 'AGR'),
      { etat: 'FAIT', libelle: 'Signé le 13/12/2026', automatique: true },
    );
    assert.deepEqual(
      etatLigneChecklist(it, new Set(), avecResume({ etat: 'A_RESIGNER', signeAt: '2026-12-13T10:00:00Z' }), null, true, 'AGR'),
      { etat: 'A_FAIRE', libelle: 'À re-signer', automatique: true },
    );
  });
  test('libellé de la ligne', () => {
    assert.equal(libelleLigneChecklist(item('resume_executif_pdf'), 'AGR'), 'Résumé exécutif du crédit');
    assert.equal(libelleLigneChecklist(item('resume_executif_pdf'), 'SALAIRE'), item('resume_executif_pdf').label);
  });
  test('envoi : résumé signé exigé pour AGR', () => {
    const brouillon = validateAgentChecklist('ACTIVITE', {}, answers, new Set(), 'texte', { produitCode: 'AGR', resume: 'BROUILLON' });
    assert.ok(brouillon.some((i) => i.itemId === 'resume_executif' && i.reason === 'Résumé exécutif non signé'));
    const signe = validateAgentChecklist('ACTIVITE', {}, answers, new Set(), '', { produitCode: 'AGR', resume: 'SIGNE' });
    assert.ok(!signe.some((i) => i.itemId === 'resume_executif'));
    const salaire = validateAgentChecklist('ACTIVITE', {}, answers, new Set(), '', { produitCode: 'SALAIRE' });
    assert.ok(salaire.some((i) => i.itemId === 'resume_executif' && i.reason === 'Texte obligatoire'));
  });
});

describe('Relevé de compte CBS (AGR)', () => {
  const answers = { flags: { hasGarant: true }, values: {} };
  const it = item('releve_compte_3mois');
  test('ligne automatique AGR : à récupérer, puis relevé CBS daté', () => {
    const sans = etatLigneChecklist(it, new Set(), sources(), null, true, 'AGR');
    assert.equal(sans.etat, 'A_FAIRE');
    assert.equal(sans.libelle, 'À récupérer');
    assert.equal(sans.automatique, true);
    const avec = etatLigneChecklist(it, new Set(), sources({ releve: { extraitLe: '2026-12-13T10:00:00Z' } }), null, true, 'AGR');
    assert.equal(avec.etat, 'FAIT');
    assert.equal(avec.libelle, 'Relevé CBS du 13/12/2026');
  });
  test('ancien dossier AGR avec relevé scanné et sans relevé CBS : pièce reconnue', () => {
    const l = etatLigneChecklist(it, new Set(['releve_compte_3mois']), sources(), null, true, 'AGR');
    assert.equal(l.etat, 'FAIT');
    assert.equal(l.libelle, 'Pièce téléversée');
  });
  test('hors AGR : pièce à téléverser, comme avant', () => {
    const l = etatLigneChecklist(it, new Set(), sources({ releve: { extraitLe: '2026-12-13T10:00:00Z' } }), null, true, 'SALAIRE');
    assert.notEqual(l.automatique, true);
  });
  test('envoi AGR refusé sans relevé, accepté avec ; hors AGR sans effet', () => {
    const sans = validateAgentChecklist('ACTIVITE', {}, answers, new Set(), 'r', { produitCode: 'AGR' });
    assert.ok(sans.some((i) => i.itemId === 'releve_compte_3mois' && i.reason === 'Relevé CBS non récupéré'));
    const avec = validateAgentChecklist('ACTIVITE', {}, answers, new Set(), 'r', { produitCode: 'AGR', releve: true });
    assert.ok(!avec.some((i) => i.itemId === 'releve_compte_3mois'));
    const autre = validateAgentChecklist('ACTIVITE', {}, answers, new Set(), 'r', { produitCode: 'SALAIRE' });
    assert.ok(!autre.some((i) => i.itemId === 'releve_compte_3mois'));
  });
});
