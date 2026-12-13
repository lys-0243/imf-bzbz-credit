import { estProduitPilote } from './agentChecklist';
import type { AgentActiviteEnrichment, AgentSalaireEnrichment } from './index';

/** Écart toléré avant « maintenant » (saisie lente, horloges décalées). */
const TOLERANCE_PASSE_MS = 15 * 60_000;
/** La visite se fixe au plus 30 jours à l'avance. */
const HORIZON_JOURS = 30;

/**
 * Crédit AGR : après la signature de l'acte d'engagement, l'agent appelle le client
 * et fixe la date de visite avant d'ouvrir le terrain.
 */
export function rendezVousRequis(d: {
  produitCode: string | null | undefined;
  etat: string;
  rendezVousVisiteAt: string | Date | null | undefined;
}): boolean {
  return estProduitPilote(d.produitCode) && d.etat === 'AFFECTE' && !d.rendezVousVisiteAt;
}

/** Contrôle d'une date de visite (ISO) : message d'erreur, ou null si elle convient. */
export function controleRendezVous(iso: string, maintenant: Date = new Date()): string | null {
  const t = /^\d{4}-\d{2}-\d{2}T/.test(String(iso ?? '')) ? Date.parse(iso) : NaN;
  if (!Number.isFinite(t)) return 'Date de visite invalide';
  if (t < maintenant.getTime() - TOLERANCE_PASSE_MS) return 'La date de visite ne peut pas être dans le passé';
  if (t > maintenant.getTime() + HORIZON_JOURS * 86_400_000) {
    return `La visite se fixe au plus ${HORIZON_JOURS} jours à l’avance`;
  }
  return null;
}

/** CF2.1 « Éligibilité (demande) » : réponses attendues d'un dossier recevable (fiche AGR). */
export const ELIGIBILITE_PREREMPLIE: AgentActiviteEnrichment['eligibilite'] = {
  age18OuPlus: true,
  proprietaireActivite: true,
  exerceActiviteActuellement: true,
  activiteListeExclusion: false,
  congolaisOuDomiciile: true,
  activiteZoneOperationnelle: true,
  activite6MoisConsecutifs: true,
  activiteEnregistreeLegalement: true,
  clientListeNoire: false,
  garantListeNoire: false,
  codebiteurListeNoire: false,
};

/**
 * Préremplit l'éligibilité du formulaire tant que la CF2.1 n'a jamais été enregistrée
 * (crédit AGR). Le score ne lit que ce que l'agent enregistre.
 */
export function preremplirEligibilite<T extends AgentSalaireEnrichment | AgentActiviteEnrichment>(
  enrichment: T,
  payload: Record<string, any> | null | undefined,
  produitCode: string | null | undefined,
): T {
  if (!estProduitPilote(produitCode) || !('eligibilite' in enrichment) || payload?.eligibilite) return enrichment;
  return { ...enrichment, eligibilite: { ...ELIGIBILITE_PREREMPLIE } };
}

/** « 15/12/2026 à 10:00 » (fuseau du lecteur). */
export function formatRendezVous(iso: string | Date): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `${d.toLocaleDateString('fr-FR')} à ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
}
