import {
  normaliserReleve,
  normalizePreComite,
  preComiteComplet,
  validateAgentEnrichmentComplete,
  type FamilleProduit,
  type SourcesChecklist,
} from '@imf/shared';

/**
 * Ce que le dossier sait déjà, pour cocher seules certaines lignes de la checklist
 * (acte d'engagement, fiches d'analyse, pré-comité). Calcul pur sur un dossier chargé.
 */
export function sourcesChecklist(d: {
  agentId: string | null;
  famille: string;
  payload: unknown;
  analyseCf2Json: unknown;
  releveCbsJson?: unknown;
  formulaires: { code: string; data: unknown }[];
  actes: { agentId: string; signeAt: Date; retireAt: Date | null }[];
}): SourcesChecklist {
  // Acte de l'agent actuel, non retiré (le plus récent).
  const acte = d.actes
    .filter((a) => a.agentId === d.agentId && !a.retireAt)
    .sort((a, b) => b.signeAt.getTime() - a.signeAt.getTime())[0];
  const fiches: string[] = [];
  const payload = (d.payload ?? {}) as Record<string, any>;
  if (validateAgentEnrichmentComplete(d.famille as FamilleProduit, payload).ok) fiches.push('CF1');
  if (d.analyseCf2Json != null) fiches.push('CF2');
  for (const f of d.formulaires) fiches.push(f.code);
  const releve = normaliserReleve(d.releveCbsJson);
  const preComite = d.formulaires.find((f) => f.code === 'PRE_COMITE');
  return {
    acteSigneAt: acte ? acte.signeAt.toISOString() : null,
    fichesRemplies: fiches,
    preComiteComplet: preComite ? preComiteComplet(normalizePreComite(preComite.data)) : false,
    releve: releve ? { extraitLe: releve.extraitLe } : null,
  };
}
