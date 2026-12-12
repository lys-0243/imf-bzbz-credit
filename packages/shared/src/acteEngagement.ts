import { docDate, docMontant, esc } from './documentsHtml';
import type { ParametresImf } from './parametresImf';

/** Données du dossier reprises dans l'acte d'engagement. */
export type ActeEngagementContexte = {
  reference: string;
  clientNom: string;
  produitLabel: string;
  montant: number | null;
  devise: string;
  agentNom: string;
  /** Responsable crédit qui a attribué le dossier. */
  rcNom: string | null;
  attribueLe: string | null;
  /** Null : projet d'acte, pas encore signé. */
  signeLe: string | null;
};

function dateHeure(iso: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return iso;
  const d = new Date(t);
  return `${d.toLocaleDateString('fr-FR')} à ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
}

/** HTML de l'acte (projet si `signeLe` est null). Toute valeur dynamique est échappée. */
export function genererActeEngagementHtml(ctx: ActeEngagementContexte, params: ParametresImf): string {
  const i = params.institution;
  const a = params.acteEngagement;
  const ligne = (label: string, v: string) => `<p><strong>${esc(label)} :</strong> ${esc(v)}</p>`;
  return [
    `<p style="text-align: center"><strong>${esc(i.raisonSociale)}</strong></p>`,
    `<h1 style="text-align: center">${esc('ACTE D’ENGAGEMENT DE L’AGENT DE CRÉDIT')}</h1>`,
    `<p style="text-align: center">${esc(`Dossier n° ${ctx.reference}`)}</p>`,
    ligne('Client', ctx.clientNom),
    ligne('Produit', ctx.produitLabel),
    ligne('Montant sollicité', docMontant(ctx.montant, ctx.devise)),
    ligne('Attribué par', `${ctx.rcNom ?? '…'}, le ${docDate(ctx.attribueLe)}`),
    `<p>${esc(`Je soussigné(e) ${ctx.agentNom}, agent de crédit, m’engage pour ce dossier à :`)}</p>`,
    `<ol>${a.engagements.map((e) => `<li><strong>${esc(e.titre)}</strong> : ${esc(e.texte)}</li>`).join('')}</ol>`,
    `<p>${esc(a.sanction)}</p>`,
    ctx.signeLe
      ? `<p style="text-align: right">${esc(`Fait à ${i.villeSignature}, le ${dateHeure(ctx.signeLe)}`)}</p>` +
        `<p style="text-align: right"><strong>${esc(ctx.agentNom)}</strong> — <em>« Lu et approuvé »</em></p>`
      : `<p style="text-align: right">${esc(`Fait à ${i.villeSignature}, le …`)}</p>`,
  ].join('\n');
}

/** Empreinte stable du texte de l'acte (djb2), pour savoir quelle version a été signée. */
export function versionTexteActe(params: ParametresImf): string {
  const s = JSON.stringify(params.acteEngagement);
  let h = 5381;
  for (let k = 0; k < s.length; k++) h = ((h << 5) + h + s.charCodeAt(k)) >>> 0;
  return h.toString(16).padStart(8, '0');
}

/** Nom ramené à une forme comparable : sans accents, en minuscules, espaces réduits. */
export function normaliserNomSignature(nom: string): string {
  return nom
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Signature de l'acte : le nom complet tapé par l'agent doit correspondre au
 * nom de son compte (majuscules, accents et espaces ignorés).
 */
export function nomSignatureCorrespond(saisi: string, attendu: string): boolean {
  const cible = normaliserNomSignature(attendu);
  return cible.length > 0 && normaliserNomSignature(saisi) === cible;
}
