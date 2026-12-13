import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ELIGIBILITE_PREREMPLIE,
  controleRendezVous,
  enrichmentFromPayload,
  preremplirEligibilite,
  rendezVousRequis,
  type AgentActiviteEnrichment,
} from '../dist/index.js';

describe('Rendez-vous de visite (AGR)', () => {
  test('requis pour un dossier AGR affecté sans date, seulement', () => {
    assert.equal(rendezVousRequis({ produitCode: 'AGR', etat: 'AFFECTE', rendezVousVisiteAt: null }), true);
    assert.equal(rendezVousRequis({ produitCode: 'AGR', etat: 'AFFECTE', rendezVousVisiteAt: '2026-12-15T09:00:00Z' }), false);
    assert.equal(rendezVousRequis({ produitCode: 'AGR', etat: 'DESCENTE', rendezVousVisiteAt: null }), false);
    assert.equal(rendezVousRequis({ produitCode: 'AGR', etat: 'RETOUR_AGENT', rendezVousVisiteAt: null }), false);
    assert.equal(rendezVousRequis({ produitCode: 'SALAIRE', etat: 'AFFECTE', rendezVousVisiteAt: null }), false);
  });
  test('date contrôlée : valide, passée, trop lointaine, illisible', () => {
    const now = new Date('2026-12-13T10:00:00Z');
    assert.equal(controleRendezVous('2026-12-15T09:00:00Z', now), null);
    assert.equal(controleRendezVous('2026-12-13T09:50:00Z', now), null); // tolérance de 15 min
    assert.match(controleRendezVous('2026-12-12T09:00:00Z', now) ?? '', /passé/);
    assert.match(controleRendezVous('2027-01-20T09:00:00Z', now) ?? '', /30 jours/);
    assert.match(controleRendezVous('demain', now) ?? '', /invalide/);
  });
});

describe('Éligibilité CF2.1 préremplie (AGR)', () => {
  const vide = enrichmentFromPayload('ACTIVITE', {}) as AgentActiviteEnrichment;
  test('valeurs de la fiche : OUI sauf exclusion et listes noires', () => {
    assert.deepEqual(ELIGIBILITE_PREREMPLIE, {
      age18OuPlus: true,
      proprietaireActivite: true,
      exerceActiviteActuellement: true,
      activiteListeExclusion: false,
      congolaisOuDomiciile: true,
      activiteZoneOperationnelle: true,
      activite6MoisConsecutifs: true,
      activiteEnregistreeLegalement: true,
      clientListeNoire: false,
      garantListeNoire: false,
      codebiteurListeNoire: false,
    });
    const e = preremplirEligibilite(vide, {}, 'AGR') as AgentActiviteEnrichment;
    assert.deepEqual(e.eligibilite, ELIGIBILITE_PREREMPLIE);
  });
  test('rien de changé si la CF2.1 a déjà été enregistrée, ni hors AGR', () => {
    const payload = { eligibilite: { age18OuPlus: false } };
    const deja = enrichmentFromPayload('ACTIVITE', payload) as AgentActiviteEnrichment;
    assert.equal((preremplirEligibilite(deja, payload, 'AGR') as AgentActiviteEnrichment).eligibilite.age18OuPlus, false);
    assert.equal((preremplirEligibilite(vide, {}, 'PME') as AgentActiviteEnrichment).eligibilite.age18OuPlus, false);
  });
});
