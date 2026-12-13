import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PARAMETRES_IMF,
  genererActeEngagementHtml,
  nomSignatureCorrespond,
  normaliserNomSignature,
  normalizeParametresImf,
  versionTexteActe,
  type ActeEngagementContexte,
} from '../dist/index.js';

const ctx = (over: Partial<ActeEngagementContexte> = {}): ActeEngagementContexte => ({
  reference: 'AGR-TEST',
  clientNom: 'FRANCIS KAPUMA MUKENDI',
  produitLabel: 'Crédit AGR',
  montant: 7000,
  devise: 'USD',
  agentNom: 'REBECCA MWAKANA',
  rcNom: 'RUTH MUKEBA',
  attribueLe: '2026-12-10T08:00:00.000Z',
  signeLe: '2026-12-11T09:30:00.000Z',
  ...over,
});

describe('Acte d’engagement', () => {
  test('texte par défaut : six engagements et la phrase de sanction', () => {
    const a = DEFAULT_PARAMETRES_IMF.acteEngagement;
    assert.equal(a.engagements.length, 6);
    assert.deepEqual(
      a.engagements.map((e) => e.titre),
      ['Indépendance', 'Intégrité', 'Sincérité', 'Confidentialité', 'Conformité', 'Diligence'],
    );
    assert.ok(a.sanction.startsWith('Je reconnais que tout manquement'));
  });

  test('paramètres : valeur absente ou liste vide → texte par défaut', () => {
    assert.deepEqual(normalizeParametresImf({}).acteEngagement, DEFAULT_PARAMETRES_IMF.acteEngagement);
    assert.deepEqual(
      normalizeParametresImf({ acteEngagement: { engagements: [], sanction: '' } }).acteEngagement,
      DEFAULT_PARAMETRES_IMF.acteEngagement,
    );
  });

  test('paramètres : un texte personnalisé est conservé', () => {
    const perso = { engagements: [{ titre: 'Loyauté', texte: 'Servir l’IMF.' }], sanction: 'Sanctions.' };
    assert.deepEqual(normalizeParametresImf({ acteEngagement: perso }).acteEngagement, perso);
  });

  test('acte signé : en-tête, engagements, lieu et « Lu et approuvé »', () => {
    const html = genererActeEngagementHtml(ctx(), DEFAULT_PARAMETRES_IMF);
    assert.ok(html.includes('ACTE D’ENGAGEMENT DE L’AGENT DE CRÉDIT'));
    assert.ok(html.includes('Dossier n° AGR-TEST'));
    assert.ok(html.includes('REBECCA MWAKANA'));
    assert.ok(html.includes('RUTH MUKEBA'));
    assert.equal((html.match(/<li>/g) ?? []).length, 6);
    assert.ok(html.includes(`Fait à ${DEFAULT_PARAMETRES_IMF.institution.villeSignature}`));
    assert.ok(html.includes('Lu et approuvé'));
  });

  test('projet non signé : pas de « Lu et approuvé »', () => {
    const html = genererActeEngagementHtml(ctx({ signeLe: null }), DEFAULT_PARAMETRES_IMF);
    assert.ok(!html.includes('Lu et approuvé'));
  });

  test('les valeurs dynamiques sont échappées', () => {
    const html = genererActeEngagementHtml(ctx({ clientNom: '<script>' }), DEFAULT_PARAMETRES_IMF);
    assert.ok(html.includes('&lt;script&gt;'));
    assert.ok(!html.includes('<script>'));
  });

  test('version du texte : stable, et change si le texte change', () => {
    const v = versionTexteActe(DEFAULT_PARAMETRES_IMF);
    assert.equal(versionTexteActe(DEFAULT_PARAMETRES_IMF), v);
    const autre = {
      ...DEFAULT_PARAMETRES_IMF,
      acteEngagement: { ...DEFAULT_PARAMETRES_IMF.acteEngagement, sanction: 'Autre.' },
    };
    assert.notEqual(versionTexteActe(autre), v);
  });
});

describe('nomSignatureCorrespond', () => {
  test('ignore majuscules, accents et espaces', () => {
    assert.equal(nomSignatureCorrespond('nadine ilunga', 'Nadine Ilunga'), true);
    assert.equal(nomSignatureCorrespond('  Nadine   ILUNGA ', 'Nadine Ilunga'), true);
    assert.equal(nomSignatureCorrespond('Gisele Tshibanda', 'Gisèle Tshibanda'), true);
  });
  test('refuse un nom partiel, vide ou différent', () => {
    assert.equal(nomSignatureCorrespond('Nadine', 'Nadine Ilunga'), false);
    assert.equal(nomSignatureCorrespond('', 'Nadine Ilunga'), false);
    assert.equal(nomSignatureCorrespond('Ruth Mukeba', 'Nadine Ilunga'), false);
  });
  test('un nom attendu vide ne valide jamais', () => {
    assert.equal(nomSignatureCorrespond('', ''), false);
  });
});

test('normaliserNomSignature', () => {
  assert.equal(normaliserNomSignature('  Gisèle   TSHIBANDA '), 'gisele tshibanda');
});
