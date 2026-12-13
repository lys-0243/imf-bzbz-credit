import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { normaliserReleve, releveHtml, syntheseReleve, type BankingReleve } from '../dist/index.js';

const releve = (over: Partial<BankingReleve> = {}): BankingReleve => ({
  numeroCompte: '1002003001',
  codeClient: 'BBA0118724',
  intitule: 'MUKENDI KABONGO Jean',
  extraitLe: '2026-12-13T10:00:00Z',
  periode: { du: '2026-10-01', au: '2026-11-30' },
  soldes: { USD: 1250, CDF: null },
  mouvements: [
    { date: '2026-10-03', libelle: 'Dépôt espèces', devise: 'USD', debit: 0, credit: 500, solde: 1000 },
    { date: '2026-10-20', libelle: 'Retrait guichet', devise: 'USD', debit: 200, credit: 0, solde: 800 },
    { date: '2026-11-05', libelle: 'Virement reçu', devise: 'USD', debit: 0, credit: 700, solde: 1500 },
    { date: '2026-11-28', libelle: 'Frais de tenue de compte', devise: 'USD', debit: 250, credit: 0, solde: 1250 },
  ],
  ...over,
});

describe('Relevé CBS', () => {
  test('normaliserReleve : null sans compte, objet complet sinon', () => {
    assert.equal(normaliserReleve(null), null);
    assert.equal(normaliserReleve({ codeClient: 'X' }), null);
    const r = normaliserReleve(releve());
    assert.equal(r?.codeClient, 'BBA0118724');
    assert.equal(r?.mouvements.length, 4);
  });

  test('synthèse par devise : totaux, soldes, moyenne mensuelle ; devise absente → null', () => {
    const s = syntheseReleve(releve());
    assert.equal(s.CDF, null);
    assert.deepEqual(s.USD, {
      operations: 4,
      totalCredits: 1200,
      totalDebits: 450,
      soldeDebut: 500,
      soldeFin: 1250,
      creditsMensuelsMoyens: 600,
    });
  });

  test('releveHtml échappe les libellés et affiche « — » pour un solde absent', () => {
    const html = releveHtml(
      releve({ mouvements: [{ date: '2026-10-03', libelle: '<script>x</script>', devise: 'USD', debit: 0, credit: 1, solde: 1 }] }),
    );
    assert.ok(!html.includes('<script>'));
    assert.ok(html.includes('&lt;script&gt;'));
    assert.match(html, /BBA0118724/);
    assert.match(html, /Solde CDF[^]*?—/);
  });
});

describe('Moyenne mensuelle des dépôts', () => {
  test('divisée par les mois de la période, pas par les mois avec mouvement', () => {
    const r = {
      numeroCompte: '1', codeClient: 'C', intitule: 'X', extraitLe: '2026-12-13T10:00:00Z',
      periode: { du: '2026-09-13', au: '2026-12-13' },
      soldes: { USD: 900, CDF: null },
      mouvements: [{ date: '2026-10-05', libelle: 'Dépôt', devise: 'USD', debit: 0, credit: 900, solde: 900 }],
    } as unknown as BankingReleve;
    const usd = syntheseReleve(r).USD!;
    assert.equal(usd.creditsMensuelsMoyens, 300);
  });
});
