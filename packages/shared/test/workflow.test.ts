import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  actionsDisponibles,
  DEFAULT_PARAMETRES_IMF,
  DOSSIER_ETAT_LABELS,
  ETATS_RETIRABLES,
  peutRetirerDossier,
  etapeDeEtat,
  montantEnUsd,
  REGLES_TRANSITION,
  requiertApprobationCa,
  routageApprobationDirection,
  verifierTransition,
} from '../dist/index.js';

const titulaires = (over: Record<string, string | null> = {}) => ({
  userId: 'u1',
  agentId: 'ag',
  analysteId: null,
  conformiteId: null,
  ...over,
});

describe('Machine d’états', () => {
  test('la conformité transmet son avis au RC ou renvoie à l’analyste pour correction', () => {
    const labels = actionsDisponibles('CONFORMITE', 'CONFORMITE').map((r) => r.label).sort();
    assert.deepEqual(labels, ['Renvoyer à l’analyste pour correction', 'Transmettre l’avis au RC']);
  });

  test('l’agent soumet à l’analyste, plus au RC', () => {
    assert.equal(verifierTransition({ from: 'SCORING', to: 'ANALYSTE', role: 'AGENT' }).ok, true);
    assert.equal(verifierTransition({ from: 'SCORING', to: 'EN_ATTENTE_VALIDATION_RC', role: 'AGENT' }).ok, false);
  });

  test('analyste : retour agent avec motif obligatoire', () => {
    const sans = verifierTransition({ from: 'ANALYSTE', to: 'RETOUR_AGENT', role: 'ANALYSTE', motif: ' ' });
    assert.equal(sans.ok, false);
    const avec = verifierTransition({ from: 'ANALYSTE', to: 'RETOUR_AGENT', role: 'ANALYSTE', motif: 'Pièce manquante' });
    assert.equal(avec.ok, true);
  });

  test('titulaire : un autre analyste ne peut pas agir', () => {
    const r = verifierTransition({
      from: 'ANALYSTE',
      to: 'CONFORMITE',
      role: 'ANALYSTE',
      titulaires: titulaires({ analysteId: 'autre' }),
    });
    assert.equal(r.ok, false);
    const libre = verifierTransition({ from: 'ANALYSTE', to: 'CONFORMITE', role: 'ANALYSTE', titulaires: titulaires() });
    assert.equal(libre.ok, true);
  });

  test('conformité : non conforme → analyste, conforme → RC ; pas de rejet ni de direction', () => {
    assert.equal(verifierTransition({ from: 'CONFORMITE', to: 'RETOUR_ANALYSTE', role: 'CONFORMITE', motif: 'x' }).ok, true);
    assert.equal(verifierTransition({ from: 'CONFORMITE', to: 'EN_ATTENTE_VALIDATION_RC', role: 'CONFORMITE' }).ok, true);
    assert.equal(verifierTransition({ from: 'CONFORMITE', to: 'DIRECTION', role: 'CONFORMITE' }).ok, false);
    assert.equal(verifierTransition({ from: 'CONFORMITE', to: 'REJETE', role: 'CONFORMITE', motif: 'x' }).ok, false);
  });

  test('RC : renvoi vers n’importe quelle étape', () => {
    for (const to of ['RETOUR_AGENT', 'RETOUR_ANALYSTE', 'CONFORMITE', 'REJETE'] as const) {
      assert.equal(
        verifierTransition({ from: 'EN_ATTENTE_VALIDATION_RC', to, role: 'RESPONSABLE_CREDIT', motif: 'm' }).ok,
        true,
        to,
      );
    }
    assert.equal(verifierTransition({ from: 'EN_ATTENTE_VALIDATION_RC', to: 'DIRECTION', role: 'RESPONSABLE_CREDIT' }).ok, true);
  });

  test('DG et DGA ont les mêmes droits ; retour au RC seulement', () => {
    for (const role of ['DG', 'DGA'] as const) {
      assert.equal(verifierTransition({ from: 'DIRECTION', to: 'A_DECAISSER', role }).ok, true);
      assert.equal(verifierTransition({ from: 'DIRECTION', to: 'EN_ATTENTE_VALIDATION_RC', role, motif: 'm' }).ok, true);
      assert.equal(verifierTransition({ from: 'DIRECTION', to: 'RETOUR_ANALYSTE', role, motif: 'm' }).ok, false);
    }
    assert.equal(verifierTransition({ from: 'DIRECTION', to: 'A_DECAISSER', role: 'CA' }).ok, false);
  });

  test('CA : approuve ou rejette', () => {
    assert.equal(verifierTransition({ from: 'CONSEIL', to: 'A_DECAISSER', role: 'CA' }).ok, true);
    assert.equal(verifierTransition({ from: 'CONSEIL', to: 'REJETE', role: 'CA', motif: 'm' }).ok, true);
  });

  test('actions de la direction : une seule approbation proposée', () => {
    const a = actionsDisponibles('DIRECTION', 'DGA').map((r) => r.to);
    assert.deepEqual(a.sort(), ['A_DECAISSER', 'EN_ATTENTE_VALIDATION_RC', 'REJETE']);
  });

  test('les transitions système ne sont pas proposées dans la barre de décision', () => {
    assert.deepEqual(actionsDisponibles('SCORING', 'AGENT'), []);
    assert.ok(REGLES_TRANSITION.every((r) => r.nature !== 'retour' || r.motifRequis));
  });

  test('étapes', () => {
    assert.equal(etapeDeEtat('RETOUR_AGENT'), 'AGENT');
    assert.equal(etapeDeEtat('RETOUR_ANALYSTE'), 'ANALYSE');
    assert.equal(etapeDeEtat('A_DECAISSER'), null);
  });
});

describe('Seuil du Conseil d’administration', () => {
  test('≤ 500 USD : clôture par la direction ; au-delà : Conseil', () => {
    assert.equal(routageApprobationDirection(400, 'USD'), 'A_DECAISSER');
    assert.equal(routageApprobationDirection(500, 'USD'), 'A_DECAISSER');
    assert.equal(routageApprobationDirection(501, 'USD'), 'CONSEIL');
  });

  test('montants en CDF convertis au taux paramétré', () => {
    const p = { ...DEFAULT_PARAMETRES_IMF, tauxChangeCdfUsd: 2800 };
    assert.equal(montantEnUsd(1_400_000, 'CDF', p), 500);
    assert.equal(requiertApprobationCa(1_400_000, p, 'CDF'), false);
    assert.equal(requiertApprobationCa(1_500_000, p, 'CDF'), true);
  });
});

describe('Acte d’engagement et retrait', () => {
  test('l’attribution mène à ENGAGEMENT, plus à AFFECTE', () => {
    assert.equal(verifierTransition({ from: 'EN_ATTENTE_ATTRIBUTION_AGENT', to: 'ENGAGEMENT', role: 'RESPONSABLE_CREDIT' }).ok, true);
    assert.equal(verifierTransition({ from: 'EN_ATTENTE_ATTRIBUTION_AGENT', to: 'AFFECTE', role: 'RESPONSABLE_CREDIT' }).ok, false);
  });

  test('seul l’agent titulaire signe : ENGAGEMENT → AFFECTE', () => {
    assert.equal(verifierTransition({ from: 'ENGAGEMENT', to: 'AFFECTE', role: 'AGENT', titulaires: titulaires({ userId: 'ag' }) }).ok, true);
    assert.equal(verifierTransition({ from: 'ENGAGEMENT', to: 'AFFECTE', role: 'AGENT', titulaires: titulaires({ userId: 'autre' }) }).ok, false);
    assert.equal(verifierTransition({ from: 'ENGAGEMENT', to: 'AFFECTE', role: 'ADMIN' }).ok, false);
  });

  test('l’agent ne peut pas refuser', () => {
    assert.equal(verifierTransition({ from: 'ENGAGEMENT', to: 'EN_ATTENTE_ATTRIBUTION_AGENT', role: 'AGENT', motif: 'x' }).ok, false);
  });

  test('le RC retire avec motif depuis chaque état retirable', () => {
    assert.deepEqual([...ETATS_RETIRABLES], ['ENGAGEMENT', 'AFFECTE', 'DESCENTE', 'RETOUR_AGENT']);
    for (const from of ETATS_RETIRABLES) {
      assert.equal(peutRetirerDossier(from), true);
      assert.equal(verifierTransition({ from, to: 'EN_ATTENTE_ATTRIBUTION_AGENT', role: 'RESPONSABLE_CREDIT', motif: ' ' }).ok, false);
      assert.equal(verifierTransition({ from, to: 'EN_ATTENTE_ATTRIBUTION_AGENT', role: 'RESPONSABLE_CREDIT', motif: 'Agent malade' }).ok, true);
      assert.ok(
        actionsDisponibles(from, 'RESPONSABLE_CREDIT').some(
          (a) => a.to === 'EN_ATTENTE_ATTRIBUTION_AGENT' && a.label === 'Retirer le dossier à l’agent',
        ),
      );
    }
  });

  test('pas de retrait une fois le dossier soumis', () => {
    for (const from of ['ANALYSTE', 'CONFORMITE', 'EN_ATTENTE_VALIDATION_RC'] as const) {
      assert.equal(peutRetirerDossier(from), false);
      assert.equal(verifierTransition({ from, to: 'EN_ATTENTE_ATTRIBUTION_AGENT', role: 'RESPONSABLE_CREDIT', motif: 'x' }).ok, false);
    }
  });

  test('ENGAGEMENT compte dans l’étape agent et a son libellé', () => {
    assert.equal(etapeDeEtat('ENGAGEMENT'), 'AGENT');
    assert.equal(DOSSIER_ETAT_LABELS.ENGAGEMENT, 'Acte d’engagement à signer');
  });
});
