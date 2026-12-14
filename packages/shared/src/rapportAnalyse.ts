import { arr, obj, oneOf, rid, str } from './formUtils';

/** Rapport d'analyse (analyste crédit) — brouillon IA éditable, signé à la validation. */
export const RECOMMANDATIONS_RAPPORT = ['', 'ACCORD', 'ACCORD_CONDITIONNEL', 'REFUS'] as const;
export type RecommandationRapport = (typeof RECOMMANDATIONS_RAPPORT)[number];

export type RapportAnalyseData = {
  synthese: string;
  analyseFinanciere: string;
  coherenceTerrain: string;
  analyseRisques: string;
  recommandation: RecommandationRapport;
  montantPropose: string;
  dureeMois: string;
  /** Une condition par ligne. */
  conditions: string;
  /** Brouillon repris de l'avis IA (traçabilité). */
  avisIaId: string;
};

export function emptyRapportAnalyse(): RapportAnalyseData {
  return {
    synthese: '',
    analyseFinanciere: '',
    coherenceTerrain: '',
    analyseRisques: '',
    recommandation: '',
    montantPropose: '',
    dureeMois: '',
    conditions: '',
    avisIaId: '',
  };
}

export function normalizeRapportAnalyse(raw: unknown): RapportAnalyseData {
  const o = obj(raw);
  return {
    synthese: str(o.synthese, 6000),
    analyseFinanciere: str(o.analyseFinanciere, 6000),
    coherenceTerrain: str(o.coherenceTerrain, 6000),
    analyseRisques: str(o.analyseRisques, 6000),
    recommandation: oneOf(o.recommandation, RECOMMANDATIONS_RAPPORT, ''),
    montantPropose: str(o.montantPropose, 40),
    dureeMois: str(o.dureeMois, 10),
    conditions: str(o.conditions, 4000),
    avisIaId: str(o.avisIaId, 40),
  };
}

/** Champs manquants pour pouvoir transmettre à la conformité. */
export function rapportAnalyseManquants(d: RapportAnalyseData): string[] {
  const manquants: string[] = [];
  if (!d.synthese.trim()) manquants.push('Synthèse');
  if (!d.analyseFinanciere.trim()) manquants.push('Analyse financière');
  if (!d.recommandation) manquants.push('Recommandation');
  if (d.recommandation && d.recommandation !== 'REFUS') {
    if (!(Number(d.montantPropose) > 0)) manquants.push('Montant proposé');
    if (!(Number(d.dureeMois) > 0)) manquants.push('Durée (mois)');
  }
  return manquants;
}

/** Avis de conformité (agent de conformité) — repris de l'évaluation RAG. */
export const STATUTS_CONSTAT = ['CONFORME', 'NON_CONFORME', 'A_VERIFIER'] as const;
export type StatutConstat = (typeof STATUTS_CONSTAT)[number];
export const STATUT_CONSTAT_LABELS: Record<StatutConstat, string> = {
  CONFORME: 'Conforme',
  NON_CONFORME: 'Non conforme',
  A_VERIFIER: 'À vérifier',
};

/** Avis de risque et conformité (modèle papier Bisou Bisou). */
export const AVIS_CONFORMITE = ['', 'FAVORABLE', 'FAVORABLE_SOUS_RESERVE', 'DEFAVORABLE'] as const;
export type AvisConformite = (typeof AVIS_CONFORMITE)[number];
export const AVIS_CONFORMITE_LABELS: Record<Exclude<AvisConformite, ''>, string> = {
  FAVORABLE: 'Favorable',
  FAVORABLE_SOUS_RESERVE: 'Favorable sous réserve',
  DEFAVORABLE: 'Défavorable',
};

/** `regle` : contrôle chiffré calculé ; `manuel` : constat tiré des manuels (RAG). */
export const ORIGINES_CONSTAT = ['manuel', 'regle'] as const;
export type OrigineConstat = (typeof ORIGINES_CONSTAT)[number];

export type ConstatConformite = {
  id: string;
  exigence: string;
  statut: StatutConstat;
  commentaire: string;
  /** Références des manuels citées (« Manuel de crédit §3.2 »). */
  references: string;
  sectionIds: string[];
  origine: OrigineConstat;
};

export type AvisConformiteData = {
  avis: AvisConformite;
  /** Objet de la réserve (« de conformité du taux »), requis si sous réserve. */
  reserve: string;
  constats: ConstatConformite[];
  /** Rubrique « Commentaires » du rapport. */
  commentaires: string;
  /** A. Avis — faiblesses relevées. */
  faiblesses: string[];
  /** B. Recommandations. */
  recommandations: string[];
  lieu: string;
  dateAvis: string;
  signataire: string;
  avisIaId: string;
};

export function emptyAvisConformite(): AvisConformiteData {
  return {
    avis: '',
    reserve: '',
    constats: [],
    commentaires: '',
    faiblesses: [],
    recommandations: [],
    lieu: 'Kinshasa',
    dateAvis: '',
    signataire: '',
    avisIaId: '',
  };
}

/** Ancien format : `decision` CONFORME / NON_CONFORME. */
const AVIS_ANCIEN_FORMAT: Record<string, AvisConformite> = {
  CONFORME: 'FAVORABLE',
  NON_CONFORME: 'DEFAVORABLE',
};

const lignes = (v: unknown) =>
  arr(v, (x) => str(x, 1000).trim(), 40)
    .filter(Boolean)
    .slice(0, 20);

export function normalizeAvisConformite(raw: unknown): AvisConformiteData {
  const o = obj(raw);
  const avis =
    o.avis !== undefined
      ? oneOf(o.avis, AVIS_CONFORMITE, '')
      : (AVIS_ANCIEN_FORMAT[String(o.decision ?? '')] ?? '');
  return {
    avis,
    reserve: str(o.reserve, 300),
    commentaires: str(o.commentaires ?? o.commentaire, 6000),
    faiblesses: lignes(o.faiblesses),
    recommandations: lignes(o.recommandations),
    lieu: str(o.lieu, 120) || 'Kinshasa',
    dateAvis: str(o.dateAvis, 40),
    signataire: str(o.signataire, 200),
    constats: arr(
      o.constats,
      (c) => {
        const x = obj(c);
        return {
          id: str(x.id, 40) || rid('ct'),
          exigence: str(x.exigence, 600),
          statut: oneOf(x.statut, STATUTS_CONSTAT, 'A_VERIFIER'),
          commentaire: str(x.commentaire, 2000),
          references: str(x.references, 600),
          sectionIds: arr(x.sectionIds, (s) => str(s, 40), 10).filter(Boolean),
          origine: oneOf(x.origine, ORIGINES_CONSTAT, 'manuel'),
        };
      },
      40,
    ),
    avisIaId: str(o.avisIaId, 40),
  };
}
