import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { estUrlApiLocale, urlApiDeveloppement } from '../dist/index.js';

describe('estUrlApiLocale', () => {
  test('accepte la machine et le réseau local', () => {
    for (const url of [
      'http://localhost:3001',
      'http://127.0.0.1:3001',
      'http://10.0.2.2:3001',
      'http://10.212.210.77:3001',
      'http://192.168.1.59:3001',
      'http://172.16.0.4:3001',
      'http://172.31.255.1:3001',
      'http://mon-mac.local:3001',
      'http://[::1]:3001',
    ]) {
      assert.equal(estUrlApiLocale(url), true, url);
    }
  });

  test('refuse les API en ligne et les adresses invalides', () => {
    for (const url of [
      'https://api.lepasteur.store',
      'https://imf-api-u5bq.onrender.com',
      'http://172.32.0.1:3001',
      'http://8.8.8.8',
      'pas une url',
      '',
    ]) {
      assert.equal(estUrlApiLocale(url), false, url);
    }
  });
});

describe('urlApiDeveloppement', () => {
  test('garde une URL locale', () => {
    assert.deepEqual(
      urlApiDeveloppement('http://192.168.1.59:3001', 'http://localhost:3001'),
      { url: 'http://192.168.1.59:3001', ignoree: null },
    );
  });

  test('remplace une URL en ligne par la valeur locale et la signale', () => {
    assert.deepEqual(
      urlApiDeveloppement('https://api.lepasteur.store', 'http://localhost:3001'),
      { url: 'http://localhost:3001', ignoree: 'https://api.lepasteur.store' },
    );
  });

  test('sans URL configurée, prend la valeur locale', () => {
    assert.deepEqual(urlApiDeveloppement(undefined, 'http://10.0.2.2:3001'), {
      url: 'http://10.0.2.2:3001',
      ignoree: null,
    });
  });
});
