import type { BankingReleve, MouvementReleve } from '@imf/shared';

/**
 * Générateur de relevés du mock CBS (jetable) : mouvements déterministes à partir
 * du numéro de compte et de la période — mêmes données à chaque appel.
 */

function graine(texte: string): () => number {
  let h = 2166136261;
  for (const c of texte) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

const LIBELLES_CREDIT = ['Dépôt espèces', 'Virement reçu', 'Versement guichet', 'Dépôt Mobile Money'];
const LIBELLES_DEBIT = ['Retrait guichet', 'Retrait Mobile Money', 'Paiement fournisseur', 'Frais de tenue de compte'];

/** Niveau d'activité selon le profil du compte de démonstration. */
function profil(cas: string | undefined): { base: number; flux: number } {
  if (cas === 'defaut') return { base: 40, flux: 120 };
  if (cas === 'nouveau_historique_vide') return { base: 80, flux: 250 };
  if (cas?.startsWith('fiable')) return { base: 1800, flux: 1400 };
  return { base: 600, flux: 700 };
}

const iso = (d: Date) => d.toISOString().slice(0, 10);
const arrondi = (n: number) => Math.round(n * 100) / 100;

export function genererReleveMock(input: {
  numeroCompte: string;
  codeClient: string;
  intitule: string;
  cas?: string;
  du: string;
  au: string;
}): BankingReleve {
  const alea = graine(`${input.numeroCompte}|${input.du}|${input.au}`);
  const { base, flux } = profil(input.cas);
  const devises: ('USD' | 'CDF')[] = Number(input.numeroCompte.slice(-1)) % 2 === 0 ? ['USD'] : ['USD', 'CDF'];
  const debut = new Date(`${input.du}T00:00:00Z`);
  const fin = new Date(`${input.au}T00:00:00Z`);
  const mouvements: MouvementReleve[] = [];
  const soldes: BankingReleve['soldes'] = { USD: null, CDF: null };

  for (const devise of devises) {
    const taux = devise === 'CDF' ? 2800 : 1;
    let solde = arrondi((base * (0.6 + alea() * 0.8)) * taux);
    const dates: string[] = [];
    for (let m = new Date(Date.UTC(debut.getUTCFullYear(), debut.getUTCMonth(), 1)); m <= fin; m.setUTCMonth(m.getUTCMonth() + 1)) {
      const n = 3 + Math.floor(alea() * 6);
      for (let i = 0; i < n; i++) {
        const jour = new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth(), 1 + Math.floor(alea() * 28)));
        if (jour >= debut && jour <= fin) dates.push(iso(jour));
      }
    }
    dates.sort();
    for (const date of dates) {
      const credit = alea() < 0.5;
      const libelles = credit ? LIBELLES_CREDIT : LIBELLES_DEBIT;
      const libelle = libelles[Math.floor(alea() * libelles.length)];
      let montant = libelle === 'Frais de tenue de compte' ? 2 * taux : arrondi(flux * (0.1 + alea() * 0.5) * taux);
      if (!credit) montant = Math.min(montant, solde);
      if (montant <= 0) continue;
      solde = arrondi(solde + (credit ? montant : -montant));
      mouvements.push({ date, libelle, devise, debit: credit ? 0 : montant, credit: credit ? montant : 0, solde });
    }
    soldes[devise] = solde;
  }

  return {
    numeroCompte: input.numeroCompte,
    codeClient: input.codeClient,
    intitule: input.intitule,
    extraitLe: new Date().toISOString(),
    periode: { du: input.du, au: input.au },
    soldes,
    mouvements: mouvements.sort((a, b) => a.date.localeCompare(b.date) || a.devise.localeCompare(b.devise)),
  };
}

/** Mouvement saisi tel quel dans mock-clients.json (le solde est recalculé). */
export type MouvementMock = Omit<MouvementReleve, 'solde'>;

/**
 * Relevé d'un compte de démonstration dont les mouvements sont fixés dans mock-clients.json
 * (ex. déblocage d'un crédit réel) : soldes cumulés depuis l'ouverture, mouvements de la période.
 */
export function releveDepuisMouvements(input: {
  numeroCompte: string;
  codeClient: string;
  intitule: string;
  mouvements: MouvementMock[];
  du: string;
  au: string;
}): BankingReleve {
  const tri = [...input.mouvements].sort((a, b) => a.date.localeCompare(b.date));
  const cumul: Record<'USD' | 'CDF', number | null> = { USD: null, CDF: null };
  const mouvements: MouvementReleve[] = [];
  for (const m of tri) {
    if (m.date > input.au) break;
    const solde = arrondi((cumul[m.devise] ?? 0) + m.credit - m.debit);
    cumul[m.devise] = solde;
    if (m.date >= input.du) mouvements.push({ ...m, solde });
  }
  return {
    numeroCompte: input.numeroCompte,
    codeClient: input.codeClient,
    intitule: input.intitule,
    extraitLe: new Date().toISOString(),
    periode: { du: input.du, au: input.au },
    soldes: cumul,
    mouvements,
  };
}
