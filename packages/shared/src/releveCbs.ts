import { docDate, esc } from './documentsHtml';

/**
 * Relevé de compte fourni par le core banking (mock tant que l'accès CBS n'est pas
 * ouvert). Instantané enregistré au dossier par l'agent, figé à l'envoi.
 */

export const DEVISES_RELEVE = ['USD', 'CDF'] as const;
export type DeviseReleve = (typeof DEVISES_RELEVE)[number];

export type MouvementReleve = {
  date: string;
  libelle: string;
  devise: DeviseReleve;
  debit: number;
  credit: number;
  /** Solde du compte de cette devise après l'opération. */
  solde: number;
};

export type BankingReleve = {
  numeroCompte: string;
  codeClient: string;
  intitule: string;
  /** Date et heure de l'extraction (ISO). */
  extraitLe: string;
  periode: { du: string; au: string };
  soldes: Record<DeviseReleve, number | null>;
  mouvements: MouvementReleve[];
};

export type SyntheseDevise = {
  operations: number;
  totalCredits: number;
  totalDebits: number;
  soldeDebut: number | null;
  soldeFin: number | null;
  creditsMensuelsMoyens: number;
};

const nombre = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const nombreOuNull = (v: unknown): number | null => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const texte = (v: unknown): string => (v == null ? '' : String(v));
const arrondi = (n: number) => Math.round(n * 100) / 100;

export function normaliserReleve(json: unknown): BankingReleve | null {
  if (!json || typeof json !== 'object') return null;
  const r = json as Record<string, any>;
  if (!texte(r.numeroCompte).trim()) return null;
  const mouvements: MouvementReleve[] = Array.isArray(r.mouvements)
    ? r.mouvements
        .filter((m: any) => m && DEVISES_RELEVE.includes(m.devise))
        .map((m: any) => ({
          date: texte(m.date),
          libelle: texte(m.libelle),
          devise: m.devise as DeviseReleve,
          debit: nombre(m.debit),
          credit: nombre(m.credit),
          solde: nombre(m.solde),
        }))
    : [];
  return {
    numeroCompte: texte(r.numeroCompte),
    codeClient: texte(r.codeClient),
    intitule: texte(r.intitule),
    extraitLe: texte(r.extraitLe),
    periode: { du: texte(r.periode?.du), au: texte(r.periode?.au) },
    soldes: { USD: nombreOuNull(r.soldes?.USD), CDF: nombreOuNull(r.soldes?.CDF) },
    mouvements,
  };
}

/** Agrégats par devise : seule forme du relevé transmise au LLM (pas de libellés). */
export function syntheseReleve(r: BankingReleve): Record<DeviseReleve, SyntheseDevise | null> {
  const out = {} as Record<DeviseReleve, SyntheseDevise | null>;
  // Durée de la période en mois (3 mois glissants → 3), pour une moyenne qui ne gonfle pas un compte peu actif.
  const jours = (Date.parse(r.periode.au) - Date.parse(r.periode.du)) / 86_400_000;
  const moisPeriode = Number.isFinite(jours) && jours > 0 ? Math.max(1, Math.round(jours / 30.44)) : 0;
  for (const devise of DEVISES_RELEVE) {
    const ms = r.mouvements.filter((m) => m.devise === devise).sort((a, b) => a.date.localeCompare(b.date));
    const soldeFin = r.soldes[devise] ?? (ms.length ? ms[ms.length - 1].solde : null);
    if (!ms.length && soldeFin == null) {
      out[devise] = null;
      continue;
    }
    const totalCredits = arrondi(ms.reduce((s, m) => s + m.credit, 0));
    const totalDebits = arrondi(ms.reduce((s, m) => s + m.debit, 0));
    const mois = moisPeriode || new Set(ms.map((m) => m.date.slice(0, 7))).size;
    out[devise] = {
      operations: ms.length,
      totalCredits,
      totalDebits,
      soldeDebut: ms.length ? arrondi(ms[0].solde - ms[0].credit + ms[0].debit) : soldeFin,
      soldeFin,
      creditsMensuelsMoyens: mois ? arrondi(totalCredits / mois) : 0,
    };
  }
  return out;
}

const montant = (n: number | null, devise: string) =>
  n == null ? '—' : `${n.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${devise}`;

/** Rendu HTML du relevé (aperçu et impression) ; toutes les valeurs sont échappées. */
export function releveHtml(r: BankingReleve): string {
  const cell = 'padding:4px 6px;border:1px solid #c9ced6;vertical-align:top';
  const num = `${cell};text-align:right;white-space:nowrap`;
  const entete: [string, string][] = [
    ['Intitulé du compte', r.intitule || '—'],
    ['Code client', r.codeClient || '—'],
    ['Numéro de compte', r.numeroCompte],
    ['Période', `du ${docDate(r.periode.du)} au ${docDate(r.periode.au)}`],
    ['Extrait le', r.extraitLe ? new Date(r.extraitLe).toLocaleString('fr-FR') : '—'],
    ['Solde USD', montant(r.soldes.USD, 'USD')],
    ['Solde CDF', montant(r.soldes.CDF, 'CDF')],
  ];
  const tableDevise = (devise: DeviseReleve) => {
    const ms = r.mouvements.filter((m) => m.devise === devise).sort((a, b) => a.date.localeCompare(b.date));
    if (!ms.length) return '';
    const lignes = ms
      .map(
        (m) =>
          `<tr><td style="${cell}">${esc(docDate(m.date))}</td><td style="${cell}">${esc(m.libelle)}</td>` +
          `<td style="${num}">${m.debit ? esc(montant(m.debit, '').trim()) : ''}</td><td style="${num}">${m.credit ? esc(montant(m.credit, '').trim()) : ''}</td>` +
          `<td style="${num}">${esc(montant(m.solde, '').trim())}</td></tr>`,
      )
      .join('');
    return (
      `<h3 style="margin:14px 0 6px">Mouvements en ${devise}</h3>` +
      `<div style="overflow-x:auto"><table style="border-collapse:collapse;width:100%;min-width:520px;table-layout:auto"><tr>` +
      ['Date', 'Libellé', 'Débit', 'Crédit', 'Solde'].map((h) => `<th style="${cell};text-align:left">${h}</th>`).join('') +
      `</tr>${lignes}</table></div>`
    );
  };
  return (
    `<h2 style="text-align:center;margin:0 0 12px">Relevé de compte</h2>` +
    `<table style="border-collapse:collapse;margin-bottom:12px">${entete
      .map(([k, v]) => `<tr><td style="padding:2px 12px 2px 0;border:none;font-weight:600">${k}</td><td style="padding:2px 0;border:none">${esc(v)}</td></tr>`)
      .join('')}</table>` +
    (r.mouvements.length ? DEVISES_RELEVE.map(tableDevise).join('') : '<p>Aucun mouvement sur la période.</p>') +
    `<p style="font-size:12px;color:#5b6472;margin-top:8px">Source : core banking de l’IMF.</p>`
  );
}
