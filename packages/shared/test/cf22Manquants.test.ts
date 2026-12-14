import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { CF22_JOURS, champsManquantsCf22, emptyCf22, newCf22AchatLine, newCf22StockLine, type Cf22Data } from '../dist/index.js';

function complete(): Cf22Data {
  const c = emptyCf22();
  c.business = { activiteDepuis: '2019', lieuDepuis: '2020', proprieteLocaux: 'oui', nomBailleur: '', pointsDeVente: '1', dateHeureVisite: '2026-12-14T10:00' };
  c.stock = [{ ...newCf22StockLine(), produit: 'Riz', quantite: '10', prixAchat: '20', prixVente: '25' }];
  c.registreVente = 'oui';
  c.joursOuvrablesMois = '26';
  for (const j of CF22_JOURS) c.ventesJours[j] = { qualite: 'N', montant: j === 'dimanche' ? '0' : '50' };
  c.ventesRecents = c.ventesRecents.map((r, i) => ({ ...r, jour: `J-${i + 1}`, montant: '40' }));
  c.aujourdHui = { heure: '12H00', especes: '30', ventePrevue: '60' };
  return c;
}

describe('CF2.2 : valeurs manquantes', () => {
  test('fiche complète : rien à signaler (0 accepté comme montant)', () => {
    assert.deepEqual([...champsManquantsCf22(complete())], []);
  });
  test('fiche vide : champs simples, jours et stock signalés', () => {
    const m = champsManquantsCf22(emptyCf22());
    for (const k of ['business.activiteDepuis', 'business.proprieteLocaux', 'business.dateHeureVisite', 'registreVente', 'joursOuvrablesMois', 'aujourdHui.heure', 'aujourdHui.especes', 'aujourdHui.ventePrevue', 'ventesJours.lundi.montant', 'ventesJours.dimanche.qualite']) {
      assert.ok(m.has(k), k);
    }
    const vide = emptyCf22();
    if (vide.stock.length) assert.ok(champsManquantsCf22(vide).has(`stock.${vide.stock[0].id}.produit`));
    assert.ok(champsManquantsCf22({ ...vide, stock: [] }).has('stock'));
    assert.ok(champsManquantsCf22(vide).has(`ventesRecents.${vide.ventesRecents[0].id}.montant`));
    assert.ok(!m.has('business.nomBailleur'));
  });
  test('bailleur exigé seulement si les locaux ne sont pas à lui', () => {
    const c = complete();
    c.business.proprieteLocaux = 'non';
    assert.ok(champsManquantsCf22(c).has('business.nomBailleur'));
  });
  test('lignes de stock et d’achat incomplètes : cellule par cellule ; ratio coût facultatif', () => {
    const c = complete();
    c.stock[0].prixVente = ' ';
    const a = { ...newCf22AchatLine(), produit: 'Riz', frequenceMensuelle: '4' };
    c.achats = [a];
    const m = champsManquantsCf22(c);
    assert.ok(m.has(`stock.${c.stock[0].id}.prixVente`));
    assert.ok(m.has(`achats.${a.id}.qteParAchat`) && m.has(`achats.${a.id}.prixAchatUnitaire`));
    assert.ok(!m.has(`achats.${a.id}.ratioCout`) && !m.has(`achats.${a.id}.produit`));
  });
});
