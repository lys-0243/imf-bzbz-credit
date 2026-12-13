import type { EtatResumeExecutif } from './agentChecklist';
import { computeCompteResultat } from './cf2Analyse';
import { GARANTIE_TYPES, type GarantieType } from './cf5Garanties';
import { demandeInitiale, identiteDemandeur, totauxGaranties, type DossierContexte } from './dossierSynthese';
import { docDate, esc } from './documentsHtml';
import type { BankingReleve } from './releveCbs';

/**
 * Résumé exécutif de la demande de crédit AGR (format IMF) : les chiffres sont
 * calculés depuis le dossier, les paragraphes rédigés par l'IA puis l'agent, qui signe.
 */

export const SECTIONS_RESUME = ['presentation', 'contexte', 'analyse', 'releveBancaire', 'garanties', 'ratios'] as const;
export type SectionResume = (typeof SECTIONS_RESUME)[number];

export const SECTION_RESUME_TITRES: Record<SectionResume, string> = {
  presentation: 'Présentation du client',
  contexte: 'Contexte et besoins financiers',
  analyse: 'Analyse chiffrée de l’activité',
  releveBancaire: 'Relevé bancaire',
  garanties: 'Garanties',
  ratios: 'Commentaires sur les ratios calculés',
};

export type ChiffresResume = {
  devise: string;
  nomClient: string;
  typeActivite: string;
  montantSollicite: number | null;
  dureeMois: number | null;
  capacite: number | null;
  objet: string;
  cycle: number;
  compteResultat: {
    chiffreAffaires: number;
    cmv: number;
    profitBrut: number;
    depensesExploitation: number;
    profitNetExploitation: number;
    autresRevenus: number;
    depensesPrivees: number;
    capacitePaiement: number;
  } | null;
  /** Code client et soldes du relevé CBS (null sans relevé : champs saisis des anciens résumés). */
  codeClient?: string | null;
  soldes?: { USD: number | null; CDF: number | null } | null;
  releveExtraitLe?: string | null;
  /** Valeurs à 100 % (CF5.1 demandeur + garant). */
  garanties: { stock: number; materielles: number; financieres: number; total: number };
  recommandation: string;
};

export type ResumeExecutifData = {
  version: 1;
  pronosticId: string | null;
  genereAt: string | null;
  /** Date d'extraction du relevé CBS sur lequel les paragraphes ont été rédigés. */
  releveExtraitLe: string | null;
  manuel: { codeClient: string; soldeUsd: string; soldeCdf: string };
  sections: Record<SectionResume, string>;
  signature: null | {
    nomSignataire: string;
    signeAt: string;
    pronosticId: string;
    chiffres: ChiffresResume;
  };
};

export const QUOTITES_GARANTIE = [1, 0.8, 0.5, 0.4, 0.25] as const;

export const CERTIFICATION_RESUME =
  'Je certifie par la présente que toutes les informations mentionnées dans ce rapport d’enquête de crédit sont véridiques et correctes.';

const str = (v: unknown) => (typeof v === 'string' ? v : '');

export function normaliserResumeExecutif(raw: unknown): ResumeExecutifData {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, any>;
  const m = (o.manuel ?? {}) as Record<string, unknown>;
  const sec = (o.sections ?? {}) as Record<string, unknown>;
  const sig = o.signature as Record<string, any> | null | undefined;
  return {
    version: 1,
    pronosticId: str(o.pronosticId) || null,
    genereAt: str(o.genereAt) || null,
    releveExtraitLe: str(o.releveExtraitLe) || null,
    manuel: { codeClient: str(m.codeClient), soldeUsd: str(m.soldeUsd), soldeCdf: str(m.soldeCdf) },
    sections: Object.fromEntries(SECTIONS_RESUME.map((k) => [k, str(sec[k])])) as Record<SectionResume, string>,
    signature:
      sig && typeof sig === 'object' && str(sig.signeAt) && sig.chiffres
        ? {
            nomSignataire: str(sig.nomSignataire),
            signeAt: str(sig.signeAt),
            pronosticId: str(sig.pronosticId),
            chiffres: sig.chiffres as ChiffresResume,
          }
        : null,
  };
}

/**
 * Vrai quand le relevé CBS a été récupéré ou actualisé après la rédaction des
 * paragraphes : le texte (« Relevé bancaire ») ne correspond plus aux chiffres.
 */
export function releveChangeDepuisRedaction(d: ResumeExecutifData, extraitLeCourant: string | null): boolean {
  return (d.releveExtraitLe ?? null) !== (extraitLeCourant ?? null);
}

const TYPES_STOCK: GarantieType[] = ['ST'];
const TYPES_FINANCIERS: GarantieType[] = ['CDTG'];

export function chiffresResumeExecutif(
  ctx: DossierContexte,
  opts: { cycle: number; recommandation: string; releve?: BankingReleve | null },
): ChiffresResume {
  const demande = demandeInitiale(ctx);
  const identite = identiteDemandeur(ctx.payload ?? {});
  const cr = ctx.analyse ? computeCompteResultat(ctx.analyse) : null;
  const t = totauxGaranties(ctx);
  const somme = (types: GarantieType[]) => types.reduce((acc, k) => acc + t.demandeur.parType[k] + t.garant.parType[k], 0);
  const stock = somme(TYPES_STOCK);
  const financieres = somme(TYPES_FINANCIERS);
  const materielles = somme(GARANTIE_TYPES.filter((k) => !TYPES_STOCK.includes(k) && !TYPES_FINANCIERS.includes(k)));
  return {
    devise: demande.devise,
    codeClient: opts.releve?.codeClient || null,
    soldes: opts.releve ? { USD: opts.releve.soldes.USD, CDF: opts.releve.soldes.CDF } : null,
    releveExtraitLe: opts.releve?.extraitLe ?? null,
    nomClient: identite.nomComplet || ctx.client.fullName,
    typeActivite: demande.business.type || demande.business.secteur,
    montantSollicite: demande.montant,
    // Durée proposée par l'agent (CF2.5), sinon celle de la demande : jamais la
    // décision du comité, pour que le résumé signé ne change pas après l'envoi.
    dureeMois: Number(ctx.analyse?.cf25?.echeanceMois) || demande.dureeMois || null,
    capacite: cr ? cr.capacitePaiement : null,
    objet: demande.but,
    cycle: opts.cycle,
    compteResultat: cr
      ? {
          chiffreAffaires: cr.chiffreAffaires,
          cmv: cr.cmv,
          profitBrut: cr.profitBrut,
          depensesExploitation: cr.depensesExploitation,
          profitNetExploitation: cr.profitNetExploitation,
          autresRevenus: cr.autresRevenus,
          depensesPrivees: cr.depensesPrivees,
          capacitePaiement: cr.capacitePaiement,
        }
      : null,
    garanties: { stock, materielles, financieres, total: stock + materielles + financieres },
    recommandation: opts.recommandation,
  };
}

/** JSON à clés triées : deux instantanés égaux donnent la même chaîne. */
function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.keys(v as object)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(v ?? null);
}

export function etatResumeExecutif(
  d: ResumeExecutifData | null,
  courant: { chiffres: ChiffresResume; pronosticId: string | null; pronosticAJour: boolean },
): EtatResumeExecutif {
  if (!d || !SECTIONS_RESUME.some((k) => d.sections[k].trim())) return 'A_REDIGER';
  if (!d.signature) return 'BROUILLON';
  const valide =
    courant.pronosticAJour &&
    courant.pronosticId === d.signature.pronosticId &&
    stable(courant.chiffres) === stable(d.signature.chiffres);
  return valide ? 'SIGNE' : 'A_RESIGNER';
}

export function libelleCycle(n: number): string {
  return n <= 1 ? '1ère' : `${n}e`;
}

const montant = (n: number | null | undefined, devise: string) =>
  n == null || !Number.isFinite(n)
    ? '—'
    : `${n.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} ${devise}`;

function lignesEntete(d: ResumeExecutifData, c: ChiffresResume): [string, string][] {
  const lignes: [string, string][] = [
    ['Noms client', c.nomClient || '—'],
    ['Code client', c.codeClient || d.manuel.codeClient || '—'],
  ];
  if (c.soldes) {
    lignes.push(['Solde en compte USD', montant(c.soldes.USD, 'USD')], ['Solde en compte CDF', montant(c.soldes.CDF, 'CDF')]);
  } else {
    if (d.manuel.soldeUsd) lignes.push(['Solde en compte USD', `${d.manuel.soldeUsd} USD`]);
    if (d.manuel.soldeCdf) lignes.push(['Solde en compte CDF', `${d.manuel.soldeCdf} CDF`]);
  }
  lignes.push(
    ['Type d’activité', c.typeActivite || '—'],
    ['Montant sollicité', montant(c.montantSollicite, c.devise)],
    ['Durée proposée', c.dureeMois ? `${c.dureeMois} mois` : '—'],
    ['Capacité de remboursement', c.capacite == null ? '—' : `${montant(c.capacite, c.devise)} (selon ses déclaratifs)`],
    ['Objet du crédit', c.objet || '—'],
    ['Cycle', libelleCycle(c.cycle)],
  );
  return lignes;
}

function lignesCompteResultat(c: ChiffresResume): [string, number][] {
  const r = c.compteResultat;
  if (!r) return [];
  return [
    ['Chiffre d’affaires / ventes mensuelles', r.chiffreAffaires],
    ['Coût des marchandises vendues mensuel', r.cmv],
    ['Profit brut d’exploitation mensuel', r.profitBrut],
    ['Dépenses d’exploitation mensuelles', r.depensesExploitation],
    ['Profit net d’exploitation mensuel', r.profitNetExploitation],
    ['Produits hors exploitation (autres revenus nets)', r.autresRevenus],
    ['Dépenses privées mensuelles', r.depensesPrivees],
    ['Profit net (capacité de paiement)', r.capacitePaiement],
  ];
}

function lignesGaranties(c: ChiffresResume): [string, number][] {
  const g = c.garanties;
  return [
    ['STOCK', g.stock],
    ['GARANTIES MATÉRIELLES', g.materielles],
    ['GARANTIES FINANCIÈRES', g.financieres],
    ['TOTAL', g.total],
  ];
}

/** Version texte (enregistrée dans `rapportTexte` à la signature, lue par l'analyste et l'IA). */
export function texteResumeExecutif(d: ResumeExecutifData, c: ChiffresResume): string {
  const out: string[] = [`Résumé exécutif de la demande de crédit AGR ${c.devise}`, ''];
  for (const [k, v] of lignesEntete(d, c)) out.push(`${k} : ${v}`);
  for (const k of SECTIONS_RESUME) {
    out.push('', SECTION_RESUME_TITRES[k], d.sections[k].trim() || '—');
    if (k === 'analyse') for (const [l, v] of lignesCompteResultat(c)) out.push(`- ${l} : ${montant(v, c.devise)}`);
    if (k === 'garanties') for (const [l, v] of lignesGaranties(c)) out.push(`- ${l} : ${montant(v, c.devise)}`);
  }
  out.push('', c.recommandation);
  if (d.signature) out.push('', CERTIFICATION_RESUME, `Fait à Kinshasa, le ${docDate(d.signature.signeAt)}`, d.signature.nomSignataire);
  return out.join('\n');
}

const nombre = (n: number) => n.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const paragraphes = (t: string) =>
  t
    .split(/\n+/)
    .filter((l) => l.trim())
    .map((l) => `<p style="margin:0 0 6px;text-align:justify">${esc(l)}</p>`)
    .join('');

/** Rendu HTML au format des résumés papier (écran, impression, export Word). */
export function resumeExecutifHtml(
  d: ResumeExecutifData,
  c: ChiffresResume,
  opts: { signataire?: string; signeAt?: string } = {},
): string {
  const cell = 'border:1px solid #444;padding:4px 6px';
  const titre = (t: string) => `<h3 style="font-size:15px;margin:16px 0 6px">${esc(t)}</h3>`;
  const entete = lignesEntete(d, c)
    .map(([k, v]) => `<tr><td style="border:none;padding:2px 12px 2px 0;width:42%">${esc(k)}</td><td style="border:none;padding:2px 0">: ${esc(v)}</td></tr>`)
    .join('');
  const cr = lignesCompteResultat(c);
  const tableCr = cr.length
    ? `<table style="border-collapse:collapse;margin:8px 0;width:100%">${cr
        .map(([l, v]) => `<tr><td style="${cell}">${esc(l)}</td><td style="${cell};text-align:right">${esc(montant(v, c.devise))}</td></tr>`)
        .join('')}</table>`
    : '';
  const tableGar = `<div style="overflow-x:auto"><table style="border-collapse:collapse;margin:8px 0;width:100%;min-width:520px;table-layout:auto"><tr><th style="${cell}">RUBRIQUES</th>${QUOTITES_GARANTIE.map(
    (q) => `<th style="${cell}">${q * 100} %</th>`,
  ).join('')}</tr>${lignesGaranties(c)
    .map(
      ([l, v]) =>
        `<tr><td style="${cell}">${esc(l)}</td>${QUOTITES_GARANTIE.map((q) => `<td style="${cell};text-align:right">${v ? nombre(v * q) : '-'}</td>`).join('')}</tr>`,
    )
    .join('')}</table></div>`;
  const corps = SECTIONS_RESUME.map((k) => {
    let bloc = titre(SECTION_RESUME_TITRES[k]) + paragraphes(d.sections[k]);
    if (k === 'analyse') bloc += tableCr;
    if (k === 'garanties') bloc += `<p style="margin:8px 0 4px"><strong>Tableau d’évaluation de la garantie</strong></p>${tableGar}`;
    return bloc;
  }).join('');
  const signeAt = opts.signeAt ?? d.signature?.signeAt;
  const signataire = opts.signataire ?? d.signature?.nomSignataire ?? '';
  return `<div style="font-family:inherit;font-size:13px;line-height:1.45;color:#111">
<h2 style="text-align:center;font-size:17px;margin:0 0 14px">Résumé Exécutif de la Demande de crédit AGR ${esc(c.devise)}</h2>
<table style="border-collapse:collapse;width:100%;border-bottom:1px solid #444;margin-bottom:8px">${entete}</table>
${corps}
<p style="margin:12px 0 6px">${esc(c.recommandation)}</p>
<p style="margin:12px 0 6px">${esc(CERTIFICATION_RESUME)}</p>
<p style="text-align:right;margin:14px 0 4px">Fait à Kinshasa, le ${esc(docDate(signeAt ?? null))}</p>
<p style="text-align:right;margin:0;font-weight:600">${esc(signataire)}</p>
</div>`;
}

/** Paragraphes renvoyés par le LLM (JSON, éventuellement dans un bloc ```json) ; null si incomplet. */
export function lireSectionsIa(texte: string): Record<SectionResume, string> | null {
  const debut = texte.indexOf('{');
  const fin = texte.lastIndexOf('}');
  if (debut < 0 || fin <= debut) return null;
  let o: unknown;
  try {
    o = JSON.parse(texte.slice(debut, fin + 1));
  } catch {
    return null;
  }
  if (!o || typeof o !== 'object') return null;
  const r = o as Record<string, unknown>;
  const sections = {} as Record<SectionResume, string>;
  for (const k of SECTIONS_RESUME) {
    const v = r[k];
    if (typeof v !== 'string' || !v.trim()) return null;
    sections[k] = v.trim();
  }
  return sections;
}

/**
 * Texte du résumé destiné à un LLM (contre-vérification de l'analyste) : les seuls
 * paragraphes, sans en-tête (code client, soldes), sans signataire, et sans la
 * phrase d'identité ajoutée en tête de la présentation (nom, naissance, adresse).
 */
export function texteResumePourIa(d: ResumeExecutifData): string {
  const sansIdentite = (t: string) => {
    // La phrase d'identité précède « Le client… » (consigne donnée à l'IA et texte par règles).
    const i = t.indexOf('Le client');
    if (i > 0) return t.slice(i).trim();
    return t.replace(/^[^]*?(né\(e\) le|résidant)[^]*?\.(\s+|$)/, '').trim();
  };
  return SECTIONS_RESUME.map((k) => {
    const corps = k === 'presentation' ? sansIdentite(d.sections[k]) : d.sections[k].trim();
    return `${SECTION_RESUME_TITRES[k]}\n${corps}`;
  }).join('\n\n');
}
