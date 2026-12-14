/**
 * Rapport de risques et conformité (modèle papier Bisou Bisou) : bloc
 * d'identification calculé et contrôles chiffrés par règles, sans IA.
 */
import { resolveTauxPeriodique, tauxParTranche } from './cf2Analyse';
import { computeCf5Totaux } from './cf5Garanties';
import { demandeInitiale, identiteDemandeur, type DossierContexte } from './dossierSynthese';
import { num } from './formUtils';
import type { AvisConformite, AvisConformiteData, ConstatConformite } from './rapportAnalyse';

export type IdentificationConformite = {
  client: string;
  agent: string;
  analyste: string;
  secteur: string;
  numeroCompte: string;
  numeroDossier: string;
  devise: string;
  montantSollicite: number | null;
  montantPropose: number | null;
  cautionCash: number | null;
  garantieProposee: string;
  cycle: number | null;
  dureeMois: number | null;
  frequence: string;
  tauxMensuel: number | null;
};

const s = (v: unknown) => (v == null ? '' : String(v).trim());

/**
 * « 53,38 % » (pourcentage à la française). `tronquer` : arrondi par défaut,
 * pour ne jamais surestimer une couverture (comme le rapport papier).
 */
export function pctFr(ratio: number, decimales = 2, tronquer = false): string {
  const f = 10 ** decimales;
  const brut = Math.round(ratio * 100 * f * 1e6) / 1e6;
  const v = (tronquer ? Math.floor(brut) : Math.round(brut)) / f;
  const texte = Number.isInteger(v) ? String(v) : v.toFixed(decimales);
  return `${texte.replace('.', ',')} %`;
}

const montantFr = (n: number) =>
  n.toLocaleString('fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: 2 }).replace(/ | /g, ' ');

function garanties(ctx: DossierContexte, montantPropose: number | null) {
  const cf5 = ctx.formulaires.CF5_1_DEMANDEUR;
  const totaux = computeCf5Totaux(cf5, {
    montantPropose: montantPropose ?? 0,
    cautionPct: ctx.parametres.conditions.cautionPct,
  });
  const cautionCash = totaux.parType.CDTG > 0 ? totaux.parType.CDTG : null;
  const autresBiens = (cf5?.biens ?? []).some((b) => b.type && b.type !== 'CDTG' && num(b.valeurMarchande) > 0);
  return { cautionCash, autresBiens };
}

export function identificationConformite(ctx: DossierContexte): IdentificationConformite {
  const demande = demandeInitiale(ctx);
  const f25 = ctx.analyse?.cf25;
  const montantPropose = f25 && num(f25.montantPropose) > 0 ? num(f25.montantPropose) : null;
  const { cautionCash, autresBiens } = garanties(ctx, montantPropose);
  const devise = demande.devise;
  const garantieProposee = [
    cautionCash != null ? `${montantFr(cautionCash)} ${devise}` : '',
    autresBiens ? 'biens en gage' : '',
  ]
    .filter(Boolean)
    .join(' + ');
  return {
    client: identiteDemandeur(ctx.payload).nomComplet || s(ctx.client.fullName),
    agent: s(ctx.agent?.displayName),
    analyste: s(ctx.analyste?.displayName),
    secteur: demande.business.secteur,
    numeroCompte: demande.numeroCompte,
    numeroDossier: s(ctx.reference),
    devise,
    montantSollicite: demande.montant,
    montantPropose,
    cautionCash,
    garantieProposee,
    cycle: ctx.nouveauClient === true ? 1 : ctx.formulaires.HISTORIQUE.cycles.length + 1,
    dureeMois: (f25 && num(f25.echeanceMois)) || demande.dureeMois,
    frequence: 'Mensuel',
    tauxMensuel: f25 ? resolveTauxPeriodique(f25.tauxPeriodique) : null,
  };
}

const regle = (
  id: string,
  exigence: string,
  statut: ConstatConformite['statut'],
  commentaire: string,
  references: string,
): ConstatConformite => ({ id, exigence, statut, commentaire, references, sectionIds: [], origine: 'regle' });

/** Contrôles chiffrés (taux, caution, montant) : des faits, pas des avis. */
export function controlesConformite(ctx: DossierContexte): ConstatConformite[] {
  const id = identificationConformite(ctx);
  const out: ConstatConformite[] = [];

  const exigenceTaux = 'Taux d’intérêt conforme à la grille';
  const refTaux = 'Paramètres IMF — grille de taux';
  const plafond = id.montantPropose != null ? tauxParTranche(id.montantPropose, ctx.parametres.grilleTaux) : null;
  if (id.tauxMensuel == null || plafond == null) {
    out.push(regle('regle-taux', exigenceTaux, 'A_VERIFIER', 'Taux proposé ou tranche de la grille introuvable : à vérifier.', refTaux));
  } else if (id.tauxMensuel > plafond + 1e-9) {
    out.push(
      regle(
        'regle-taux',
        exigenceTaux,
        'NON_CONFORME',
        `Taux proposé ${pctFr(id.tauxMensuel)} mensuel, grille ${pctFr(plafond)} : ramener au plafond ou joindre une dérogation de la Direction générale / Comité de crédit.`,
        refTaux,
      ),
    );
  } else {
    out.push(regle('regle-taux', exigenceTaux, 'CONFORME', `Taux proposé ${pctFr(id.tauxMensuel)} mensuel, grille ${pctFr(plafond)}.`, refTaux));
  }

  const exigenceCaution = 'Couverture par la caution cash';
  const refCaution = 'Paramètres IMF — conditions (caution)';
  const minimum = ctx.parametres.conditions.cautionPct;
  if (id.cautionCash == null || id.montantPropose == null) {
    out.push(regle('regle-caution', exigenceCaution, 'A_VERIFIER', 'Caution cash ou montant proposé non renseigné : à vérifier.', refCaution));
  } else {
    const couverture = id.cautionCash / id.montantPropose;
    const ok = couverture + 1e-9 >= minimum;
    out.push(
      regle(
        'regle-caution',
        exigenceCaution,
        ok ? 'CONFORME' : 'NON_CONFORME',
        `Caution cash de ${montantFr(id.cautionCash)} ${id.devise} : ${pctFr(couverture, 2, true)} de couverture du montant proposé (minimum ${pctFr(minimum)}).`,
        refCaution,
      ),
    );
  }

  if (id.montantPropose != null && id.montantSollicite != null) {
    const ok = id.montantPropose <= id.montantSollicite;
    out.push(
      regle(
        'regle-montant',
        'Montant proposé dans la limite du montant sollicité',
        ok ? 'CONFORME' : 'A_VERIFIER',
        `Sollicité ${montantFr(id.montantSollicite)} ${id.devise}, proposé ${montantFr(id.montantPropose)} ${id.devise}.`,
        'Demande de crédit',
      ),
    );
  }
  return out;
}

/** null si l'avis peut être transmis au RC, sinon le message d'erreur. */
export function blocageTransmissionConformite(a: AvisConformiteData): string | null {
  if (!a.avis) return 'Choisissez l’avis de risque et conformité avant de transmettre au RC';
  if (a.avis === 'FAVORABLE_SOUS_RESERVE' && !a.reserve.trim()) {
    return 'Précisez la réserve de l’avis « Favorable sous réserve »';
  }
  if (a.avis === 'FAVORABLE') {
    const n = a.constats.filter((c) => c.statut === 'NON_CONFORME').length;
    if (n) return `${n} constat(s) non conforme(s) : choisissez « Favorable sous réserve » ou « Défavorable »`;
  }
  return null;
}

/** Écart entre l'avis humain et le verdict IA ; null sans avis IA. */
export function avisConformiteDiverge(
  verdictIa: 'CONFORME' | 'NON_CONFORME' | 'A_VERIFIER' | null,
  avis: AvisConformite,
): boolean | null {
  if (verdictIa == null) return null;
  if (avis === 'FAVORABLE') return verdictIa !== 'CONFORME';
  if (avis === 'DEFAVORABLE') return verdictIa === 'CONFORME';
  return false;
}

/** Recommandation tracée dans `DecisionHumaine`. */
export const RECOMMANDATION_AVIS_CONFORMITE: Record<Exclude<AvisConformite, ''>, 'ACCORD' | 'ACCORD_CONDITIONNEL' | 'REFUS'> = {
  FAVORABLE: 'ACCORD',
  FAVORABLE_SOUS_RESERVE: 'ACCORD_CONDITIONNEL',
  DEFAVORABLE: 'REFUS',
};

export type PremierJetConformite = {
  commentaires: string;
  faiblesses: string[];
  recommandations: string[];
  avisSuggere: Exclude<AvisConformite, ''>;
};

/** Premier jet sans IA : les non-conformités deviennent faiblesses et recommandations. */
export function premierJetParRegles(constats: ConstatConformite[]): PremierJetConformite {
  const ouverts = constats.filter((c) => c.statut === 'NON_CONFORME');
  return {
    commentaires: '',
    faiblesses: ouverts.map((c) => [c.exigence, c.commentaire].filter(Boolean).join(' : ')),
    recommandations: ouverts.map((c) => `Régulariser : ${c.exigence}`),
    avisSuggere: ouverts.length ? 'FAVORABLE_SOUS_RESERVE' : 'FAVORABLE',
  };
}

/** Remplit seulement les rubriques vides ; l'avis reste celui de la conformité. */
export function fusionnerPremierJet(a: AvisConformiteData, jet: PremierJetConformite): AvisConformiteData {
  return {
    ...a,
    commentaires: a.commentaires.trim() ? a.commentaires : jet.commentaires,
    faiblesses: a.faiblesses.length ? a.faiblesses : jet.faiblesses,
    recommandations: a.recommandations.length ? a.recommandations : jet.recommandations,
  };
}

/**
 * Remplace les contrôles chiffrés stockés par ceux recalculés depuis le dossier :
 * l'API juge toujours l'état réel, pas celui du dernier enregistrement.
 */
export function avecControlesRecalcules(a: AvisConformiteData, controles: ConstatConformite[]): AvisConformiteData {
  return { ...a, constats: [...controles, ...a.constats.filter((c) => c.origine !== 'regle')] };
}

const cleConstat = (c: ConstatConformite) => c.exigence.trim().toLowerCase();

/**
 * Reprise des constats du copilote : un constat déjà présent (même exigence)
 * garde le statut et la justification saisis par la conformité.
 */
export function fusionnerConstatsRepris(
  existants: ConstatConformite[],
  repris: ConstatConformite[],
): ConstatConformite[] {
  const manuels = existants.filter((c) => c.origine !== 'regle');
  const deja = new Map(manuels.map((c) => [cleConstat(c), c]));
  const fusion = repris.map((r) => deja.get(cleConstat(r)) ?? r);
  const vus = new Set(fusion.map(cleConstat));
  return [...fusion, ...manuels.filter((c) => !vus.has(cleConstat(c)))];
}
