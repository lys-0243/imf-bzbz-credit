import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeAvisConformite } from '../dist/index.js';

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
