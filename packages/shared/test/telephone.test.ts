import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { libelleTelephone, normaliserTelephoneRdc } from '../dist/index.js';

describe('Téléphone RDC', () => {
  test('normalise les écritures courantes', () => {
    for (const v of ['0812345678', '243 81 234 56 78', '+243-812.345.678', '+243812345678']) {
      assert.equal(normaliserTelephoneRdc(v), '+243812345678', v);
    }
  });
  test('refuse les numéros invalides ou étrangers', () => {
    for (const v of ['12345', '', '+33612345678', '08123456789']) {
      assert.equal(normaliserTelephoneRdc(v), null, v);
    }
  });
  test('libellé : signale un numéro modifié par rapport au CBS', () => {
    assert.equal(libelleTelephone({ telephone: '+243812345678' }), '+243812345678');
    assert.equal(
      libelleTelephone({ telephone: '+243812345678', bankingLookup: { telephoneCbs: '+243812345678' } }),
      '+243812345678',
    );
    assert.equal(
      libelleTelephone({ telephone: '+243812345678', bankingLookup: { telephoneCbs: '+243810000001' } }),
      '+243812345678 (modifié à la réception ; CBS : +243810000001)',
    );
    assert.equal(libelleTelephone({}), '—');
  });
});

describe('Formats courants en RDC', () => {
  test('préfixe international 00 et 0 national gardé après +243', () => {
    assert.equal(normaliserTelephoneRdc('00243812345678'), '+243812345678');
    assert.equal(normaliserTelephoneRdc('+243 081 234 5678'), '+243812345678');
    assert.equal(normaliserTelephoneRdc('+2430812345678'), '+243812345678');
    assert.equal(normaliserTelephoneRdc('002430812345678'), '+243812345678');
    assert.equal(normaliserTelephoneRdc('+24381234567'), null);
  });
});
