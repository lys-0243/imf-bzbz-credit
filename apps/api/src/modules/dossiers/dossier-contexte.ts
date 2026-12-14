import type { Prisma } from '@prisma/client';
import {
  normalizeCf2Analyse,
  normalizeFormulaires,
  type DossierContexte,
  type ParametresImf,
} from '@imf/shared';

/** Relations nécessaires pour construire un DossierContexte (sans utilisateur). */
export const INCLUDE_CONTEXTE = {
  produit: true,
  client: true,
  agent: { select: { displayName: true } },
  analyste: { select: { displayName: true } },
  conformite: { select: { displayName: true } },
  visite: { select: { analyseCf2Json: true } },
  formulaires: true,
} satisfies Prisma.DossierInclude;

export type DossierAvecContexte = Prisma.DossierGetPayload<{ include: typeof INCLUDE_CONTEXTE }>;

/**
 * Contexte calculé du dossier (rapport de conformité), pour les traitements
 * hors requête utilisateur (worker IA, préconditions de transition).
 * `nouveauClient` est inconnu ici : le cycle se déduit de l'historique saisi.
 */
export function versDossierContexte(d: DossierAvecContexte, parametres: ParametresImf): DossierContexte {
  return {
    id: d.id,
    reference: d.reference,
    etat: d.etat,
    createdAt: d.createdAt.toISOString(),
    produit: { code: d.produit.code, label: d.produit.label, famille: d.produit.famille },
    payload: (d.payload ?? {}) as Record<string, any>,
    client: { fullName: d.client.fullName },
    agent: d.agent,
    analyste: d.analyste,
    conformite: d.conformite,
    analyse: d.visite?.analyseCf2Json ? normalizeCf2Analyse(d.visite.analyseCf2Json) : null,
    formulaires: normalizeFormulaires(Object.fromEntries(d.formulaires.map((f) => [f.code, f.data]))),
    parametres,
    nouveauClient: null,
  };
}
