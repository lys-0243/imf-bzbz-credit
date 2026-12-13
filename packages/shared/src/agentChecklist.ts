/** Aligné sur FamilleProduit (évite import circulaire avec index). */
export type FamilleProduitRef = 'SALAIRE' | 'ACTIVITE';

export type ChecklistStage = 'AGENT' | 'LATER';
export type ChecklistCategory =
  | 'DOSSIER'
  | 'CLIENT'
  | 'GARANT';
export type ChecklistInput = 'upload' | 'check' | 'boolean' | 'text';

export type ChecklistWhen = {
  familles?: FamilleProduitRef[];
  etatCivilMarie?: boolean;
  societe?: boolean;
  dat?: boolean;
  hypotheque?: boolean;
  hasGarant?: boolean;
};

export type ChecklistItemDef = {
  id: string;
  label: string;
  category: ChecklistCategory;
  stage: ChecklistStage;
  input: ChecklistInput;
  /** Piece.kind when input is upload */
  kind?: string;
  required?: boolean;
  /** Pièce sans laquelle l'agent ne peut pas envoyer le dossier. */
  bloquant?: boolean;
  when?: ChecklistWhen;
};

/** Flags saisis par l’agent qui pilotent les items conditionnels. */
export type ChecklistFlags = {
  dat?: boolean;
  hypotheque?: boolean;
  hasGarant?: boolean;
};

/** Tampons de validation liste de contrôle (Excel AC / SC / BO). */
export type ChecklistRoleColumn = 'ac' | 'sc' | 'bo';

export type ChecklistItemValue = {
  checked?: boolean;
  /** Agent Crédit */
  ac?: boolean;
  /** Superviseur / Responsable crédit */
  sc?: boolean;
  /** Back Office (Analyste, Conformité) */
  bo?: boolean;
  booleanValue?: boolean | null;
  note?: string;
  text?: string;
};

export type ChecklistAnswers = {
  flags?: ChecklistFlags;
  /** itemId → check done / boolean answer / text note / tampons AC·SC·BO */
  values?: Record<string, ChecklistItemValue>;
};

/** Colonne éditable selon le rôle applicatif. */
export function canEditChecklistRoleColumn(
  role: string,
  column: ChecklistRoleColumn,
): boolean {
  if (column === 'ac') return role === 'AGENT';
  if (column === 'sc') return role === 'RESPONSABLE_CREDIT';
  if (column === 'bo') return role === 'ANALYSTE' || role === 'CONFORMITE';
  return false;
}

/** Lit le tampon AC (legacy `checked` = AC). */
export function getChecklistAc(value?: ChecklistItemValue | null): boolean {
  if (!value) return false;
  if (value.ac === true) return true;
  if (value.ac === false) return false;
  return Boolean(value.checked);
}

/**
 * Fusionne les réponses agent : conserve sc/bo existants,
 * n’accepte que ac (et checked→ac) côté agent.
 */
export function mergeAgentChecklistAnswers(
  existing: ChecklistAnswers | null | undefined,
  incoming: ChecklistAnswers,
): ChecklistAnswers {
  const prevValues = existing?.values ?? {};
  const nextValues: Record<string, ChecklistItemValue> = { ...prevValues };

  for (const [itemId, raw] of Object.entries(incoming.values ?? {})) {
    const prev = prevValues[itemId] ?? {};
    const ac =
      raw.ac !== undefined
        ? raw.ac
        : raw.checked !== undefined
          ? raw.checked
          : prev.ac;

    nextValues[itemId] = {
      ...prev,
      ...raw,
      ac,
      // Agent ne peut pas écrire SC / BO
      sc: prev.sc,
      bo: prev.bo,
      // Sync legacy checked avec AC quand fourni
      checked: ac !== undefined ? ac : raw.checked ?? prev.checked,
    };
    // Strip accidental sc/bo from spread if incoming had them
    if ('sc' in raw || 'bo' in raw) {
      nextValues[itemId].sc = prev.sc;
      nextValues[itemId].bo = prev.bo;
    }
  }

  return {
    flags: incoming.flags ?? existing?.flags,
    values: nextValues,
  };
}

const SOCIETE_KEYWORDS = [
  'sarl',
  'sa',
  'sas',
  'sprl',
  'societe',
  'société',
  'ets',
  'etablissement',
  'établissement',
];

export function isSocieteForme(formeJuridique?: string | null): boolean {
  if (!formeJuridique) return false;
  const n = formeJuridique.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
  return SOCIETE_KEYWORDS.some((k) => n.includes(k.normalize('NFD').replace(/\p{M}/gu, '')));
}

export function extractChecklistContext(
  famille: FamilleProduitRef,
  payload: Record<string, any>,
  flags: ChecklistFlags = {},
): {
  famille: FamilleProduitRef;
  etatCivilMarie: boolean;
  societe: boolean;
  dat: boolean;
  hypotheque: boolean;
  hasGarant: boolean;
} {
  const etatCivil =
    (payload?.etatCivil as string | undefined) ??
    (payload?.demandeur?.etatCivil as string | undefined);
  const forme =
    (payload?.business?.formeJuridique as string | undefined) ??
    (payload?.formeJuridique as string | undefined);

  return {
    famille,
    etatCivilMarie: etatCivil === 'Marie',
    societe: isSocieteForme(forme),
    dat: Boolean(flags.dat),
    hypotheque: Boolean(flags.hypotheque),
    hasGarant: flags.hasGarant !== false, // défaut: section garant affichée
  };
}

function matchesWhen(
  when: ChecklistWhen | undefined,
  ctx: ReturnType<typeof extractChecklistContext>,
): boolean {
  if (!when) return true;
  if (when.familles && !when.familles.includes(ctx.famille)) return false;
  if (when.etatCivilMarie === true && !ctx.etatCivilMarie) return false;
  if (when.societe === true && !ctx.societe) return false;
  if (when.dat === true && !ctx.dat) return false;
  if (when.hypotheque === true && !ctx.hypotheque) return false;
  if (when.hasGarant === true && !ctx.hasGarant) return false;
  return true;
}

export const AGENT_CHECKLIST_CATALOG: ChecklistItemDef[] = [
  // —— DOSSIER (AGENT) — aligné feuille Excel CHECKLIST ——
  {
    id: 'piece_identite',
    label:
      "Copie de la carte d'électeur, passeport ou permis de conduire",
    category: 'DOSSIER',
    stage: 'AGENT',
    input: 'upload',
    kind: 'piece_identite',
    required: true,
  },
  {
    id: 'lettre_demande_pret',
    label: 'Lettre de demande de prêt',
    category: 'DOSSIER',
    stage: 'AGENT',
    input: 'upload',
    kind: 'lettre_demande_pret',
    required: true,
    bloquant: true,
  },
  {
    id: 'formulaire_demande_credit',
    label: 'Formulaire de Demande de crédit',
    category: 'DOSSIER',
    stage: 'AGENT',
    input: 'upload',
    kind: 'formulaire_demande_credit',
    required: true,
  },
  {
    id: 'demande_lettre_signees',
    label: 'Demande de crédit signée + Lettre du client signée',
    category: 'DOSSIER',
    stage: 'AGENT',
    input: 'upload',
    kind: 'demande_lettre_signees',
    required: false,
  },
  {
    id: 'acte_engagement_agent',
    label: "Acte d'engagement de l'agent de crédit",
    category: 'DOSSIER',
    stage: 'AGENT',
    input: 'upload',
    kind: 'acte_engagement_agent',
    required: true,
  },
  {
    id: 'resume_executif',
    label: 'Résumé exécutif du crédit',
    category: 'DOSSIER',
    stage: 'AGENT',
    input: 'text',
    required: true,
  },
  {
    id: 'resume_executif_pdf',
    label: 'Résumé exécutif du crédit (PDF / scan)',
    category: 'DOSSIER',
    stage: 'AGENT',
    input: 'upload',
    kind: 'resume_executif_pdf',
    required: false,
  },
  {
    id: 'fiche_analyse',
    label: "Fiches d'analyse",
    category: 'DOSSIER',
    stage: 'AGENT',
    input: 'upload',
    kind: 'fiche_analyse',
    required: false,
  },
  {
    id: 'fiche_visite_pre_comite',
    label: 'Fiche de visite Pré-comité',
    category: 'DOSSIER',
    stage: 'AGENT',
    input: 'upload',
    kind: 'fiche_visite_pre_comite',
    required: false,
  },
  {
    id: 'plan_de_route',
    label: 'Plan de route Business et Domicile',
    category: 'DOSSIER',
    stage: 'AGENT',
    input: 'upload',
    kind: 'plan_de_route',
    required: false,
  },

  // —— CLIENT ——
  {
    id: 'releve_compte_3mois',
    label: 'Relevé de compte du client',
    category: 'CLIENT',
    stage: 'AGENT',
    input: 'upload',
    kind: 'releve_compte_3mois',
    required: true,
  },
  {
    id: 'releve_concurrents',
    label: 'Relevé de compte auprès des concurrents',
    category: 'CLIENT',
    stage: 'AGENT',
    input: 'upload',
    kind: 'releve_concurrents',
    required: false,
  },
  {
    id: 'contrat_travail',
    label: 'Contrat de travail',
    category: 'CLIENT',
    stage: 'AGENT',
    input: 'upload',
    kind: 'contrat_travail',
    required: true,
    when: { familles: ['SALAIRE'] },
  },
  {
    id: 'fiches_salaire_3',
    label: '3 dernières fiches de salaire',
    category: 'CLIENT',
    stage: 'AGENT',
    input: 'upload',
    kind: 'fiches_salaire_3',
    required: true,
    when: { familles: ['SALAIRE'] },
  },
  {
    id: 'contrat_dat',
    label: 'Contrat du DAT',
    category: 'CLIENT',
    stage: 'AGENT',
    input: 'upload',
    kind: 'contrat_dat',
    required: true,
    when: { dat: true },
  },
  {
    id: 'dat_reconduction',
    label: 'Signature de reconduction DAT (si fin avant fin du crédit)',
    category: 'CLIENT',
    stage: 'AGENT',
    input: 'upload',
    kind: 'dat_reconduction',
    required: false,
    when: { dat: true },
  },
  {
    id: 'acte_hypotheque',
    label: "Acte de consentement d'hypothèque",
    category: 'CLIENT',
    stage: 'AGENT',
    input: 'upload',
    kind: 'acte_hypotheque',
    required: true,
    when: { hypotheque: true },
  },
  {
    id: 'pv_expertise_hypotheque',
    label: "PV d'expertise d'hypothèque",
    category: 'CLIENT',
    stage: 'AGENT',
    input: 'upload',
    kind: 'pv_expertise_hypotheque',
    required: true,
    when: { hypotheque: true },
  },
  {
    id: 'acte_mariage',
    label: 'Acte de mariage civil',
    category: 'CLIENT',
    stage: 'AGENT',
    input: 'upload',
    kind: 'acte_mariage',
    required: true,
    when: { etatCivilMarie: true },
  },
  {
    id: 'lettre_demande_societe',
    label: 'Lettre de demande de prêt par la société',
    category: 'CLIENT',
    stage: 'AGENT',
    input: 'upload',
    kind: 'lettre_demande_societe',
    required: true,
    when: { societe: true },
  },
  {
    id: 'statut_notarie',
    label: 'Statut notarié à jour',
    category: 'CLIENT',
    stage: 'AGENT',
    input: 'upload',
    kind: 'statut_notarie',
    required: true,
    when: { societe: true },
  },
  {
    id: 'rccm_societe',
    label: 'RCCM (société)',
    category: 'CLIENT',
    stage: 'AGENT',
    input: 'upload',
    kind: 'rccm_societe',
    required: true,
    when: { societe: true },
  },
  {
    id: 'id_nat_societe',
    label: 'ID NAT (société)',
    category: 'CLIENT',
    stage: 'AGENT',
    input: 'upload',
    kind: 'id_nat_societe',
    required: true,
    when: { societe: true },
  },
  {
    id: 'nif_societe',
    label: 'N.I.F (société)',
    category: 'CLIENT',
    stage: 'AGENT',
    input: 'upload',
    kind: 'nif_societe',
    required: true,
    when: { societe: true },
  },
  {
    id: 'doc_rccm',
    label: 'Document commercial — RCCM',
    category: 'CLIENT',
    stage: 'AGENT',
    input: 'upload',
    kind: 'doc_rccm',
    required: true,
    when: { familles: ['ACTIVITE'] },
  },
  {
    id: 'doc_patente',
    label: 'Document commercial — Patente',
    category: 'CLIENT',
    stage: 'AGENT',
    input: 'upload',
    kind: 'doc_patente',
    required: true,
    when: { familles: ['ACTIVITE'] },
  },
  {
    id: 'doc_id_nat',
    label: 'Document commercial — ID NAT',
    category: 'CLIENT',
    stage: 'AGENT',
    input: 'upload',
    kind: 'doc_id_nat',
    required: true,
    when: { familles: ['ACTIVITE'] },
  },
  {
    id: 'doc_ao',
    label: 'Document commercial — AO',
    category: 'CLIENT',
    stage: 'AGENT',
    input: 'upload',
    kind: 'doc_ao',
    required: false,
    when: { familles: ['ACTIVITE'] },
  },
  {
    id: 'doc_autorisation_exploitation',
    label: "Autorisation d'exploitation",
    category: 'CLIENT',
    stage: 'AGENT',
    input: 'upload',
    kind: 'doc_autorisation_exploitation',
    required: false,
    when: { familles: ['ACTIVITE'] },
  },
  {
    id: 'contrat_bail_business',
    label: 'Copie du contrat de bail',
    category: 'CLIENT',
    stage: 'AGENT',
    input: 'upload',
    kind: 'contrat_bail_business',
    required: true,
    when: { familles: ['ACTIVITE'] },
  },
  {
    id: 'contrat_bail_domicile',
    label: 'Contrat de bail (domicile)',
    category: 'CLIENT',
    stage: 'AGENT',
    input: 'upload',
    kind: 'contrat_bail_domicile',
    required: false,
  },
  {
    id: 'photo_business',
    label: 'Photo du business',
    category: 'CLIENT',
    stage: 'AGENT',
    input: 'upload',
    kind: 'photo_business',
    required: true,
    when: { familles: ['ACTIVITE'] },
  },
  {
    id: 'photo_garanties',
    label: 'Photos des biens mis en garantie',
    category: 'CLIENT',
    stage: 'AGENT',
    input: 'upload',
    kind: 'photo_garanties',
    required: true,
  },
  {
    id: 'docs_possession_garantie',
    label:
      "Copie des documents de possession du bien donné en garantie (carte rose, certificat d'enregistrement, …)",
    category: 'CLIENT',
    stage: 'AGENT',
    input: 'upload',
    kind: 'docs_possession_garantie',
    required: true,
  },
  {
    id: 'factures_marchandises',
    label: 'Factures achat marchandises',
    category: 'CLIENT',
    stage: 'AGENT',
    input: 'upload',
    kind: 'factures_marchandises',
    required: false,
    when: { familles: ['ACTIVITE'] },
  },

  // —— GARANT ——
  {
    id: 'garant_piece_identite',
    label: "Copie de la carte d'identité du garant/Codébiteur(trice)",
    category: 'GARANT',
    stage: 'AGENT',
    input: 'upload',
    kind: 'garant_piece_identite',
    required: true,
    when: { hasGarant: true },
  },
  {
    id: 'garant_docs_commerciaux',
    label: 'Garant — Documents commerciaux (ID.NAT, RCCM, AO, patente)',
    category: 'GARANT',
    stage: 'AGENT',
    input: 'upload',
    kind: 'garant_docs_commerciaux',
    required: false,
    when: { hasGarant: true },
  },
  {
    id: 'garant_lettre_cautionnement',
    label: 'Garant — Lettre de cautionnement légalisée',
    category: 'GARANT',
    stage: 'AGENT',
    input: 'upload',
    kind: 'garant_lettre_cautionnement',
    required: true,
    when: { hasGarant: true },
  },
  {
    id: 'garant_releve_compte',
    label: 'Relevé de compte du Garant',
    category: 'GARANT',
    stage: 'AGENT',
    input: 'upload',
    kind: 'garant_releve_compte',
    required: true,
    when: { hasGarant: true },
  },

  // —— LATER (catalogue, non exigés à la soumission agent) ——
  {
    id: 'contrat_pret_signe',
    label: 'Contrat de prêt signé',
    category: 'DOSSIER',
    stage: 'LATER',
    input: 'upload',
    kind: 'contrat_pret_signe',
  },
  {
    id: 'contrat_gage_signe',
    label: 'Contrat de gage signé',
    category: 'DOSSIER',
    stage: 'LATER',
    input: 'upload',
    kind: 'contrat_gage_signe',
  },
  {
    id: 'contrat_cautionnement_signe',
    label: 'Contrat de cautionnement signé',
    category: 'DOSSIER',
    stage: 'LATER',
    input: 'upload',
    kind: 'contrat_cautionnement_signe',
  },
  {
    id: 'contrats_a_signer',
    label: 'Contrat de crédit, de cautionnement et de FAFE à signer par le client',
    category: 'DOSSIER',
    stage: 'LATER',
    input: 'upload',
    kind: 'contrats_a_signer',
  },
  {
    id: 'fiche_credit',
    label: 'Fiche de crédit',
    category: 'DOSSIER',
    stage: 'LATER',
    input: 'upload',
    kind: 'fiche_credit',
  },
  {
    id: 'pv_comite_credit',
    label: 'Feuille de signature 1 — PV du comité de crédit',
    category: 'DOSSIER',
    stage: 'LATER',
    input: 'upload',
    kind: 'pv_comite_credit',
  },
  {
    id: 'memo_approbation',
    label: "Feuille de signature 2 — Mémo d'approbation de crédit",
    category: 'DOSSIER',
    stage: 'LATER',
    input: 'upload',
    kind: 'memo_approbation',
  },
];

export function getApplicableChecklistItems(
  famille: FamilleProduitRef,
  payload: Record<string, any>,
  flags: ChecklistFlags = {},
  stage: ChecklistStage | 'ALL' = 'AGENT',
): ChecklistItemDef[] {
  const ctx = extractChecklistContext(famille, payload, flags);
  return AGENT_CHECKLIST_CATALOG.filter((item) => {
    if (stage !== 'ALL' && item.stage !== stage) return false;
    return matchesWhen(item.when, ctx);
  });
}

export type ChecklistValidationIssue = {
  itemId: string;
  label: string;
  reason: string;
};

export function validateAgentChecklist(
  famille: FamilleProduitRef,
  payload: Record<string, any>,
  answers: ChecklistAnswers,
  uploadedKinds: Set<string>,
  rapportTexte?: string | null,
  options: { produitCode?: string | null; resume?: EtatResumeExecutif | null; releve?: boolean } = {},
): ChecklistValidationIssue[] {
  const flags = answers.flags ?? {};
  // Pièces bloquantes et résumé signé : produit pilote (AGR) seulement.
  const pilote = estProduitPilote(options.produitCode);
  const items = getApplicableChecklistItems(famille, payload, flags, 'AGENT');
  const issues: ChecklistValidationIssue[] = [];

  for (const item of items) {
    if (!item.required) continue;
    const val = answers.values?.[item.id];

    // Les pièces ne sont pas obligatoires : leur état (reçue / dispensée / non fournie)
    // est informatif (`etatPieceChecklist`) et ne bloque ni la soumission ni le score,
    // sauf celles marquées `bloquant` (lettre de demande).
    if (item.input === 'upload') {
      // AGR : le relevé de compte vient du core banking (instantané au dossier).
      if (pilote && item.id === 'releve_compte_3mois') {
        if (!options.releve) issues.push({ itemId: item.id, label: item.label, reason: 'Relevé CBS non récupéré' });
        continue;
      }
      if (item.bloquant && pilote && !uploadedKinds.has(item.kind ?? item.id)) {
        issues.push({ itemId: item.id, label: item.label, reason: 'Pièce manquante' });
      }
      continue;
    }
    if (item.input === 'boolean') {
      if (val?.booleanValue === undefined || val?.booleanValue === null) {
        issues.push({
          itemId: item.id,
          label: item.label,
          reason: 'Réponse obligatoire (oui/non)',
        });
      }
    } else if (item.input === 'check') {
      if (!val?.checked) {
        issues.push({
          itemId: item.id,
          label: item.label,
          reason: 'Non coché',
        });
      }
    } else if (item.input === 'text') {
      if (item.id === 'resume_executif' && pilote) {
        if (options.resume !== 'SIGNE') {
          issues.push({ itemId: item.id, label: item.label, reason: 'Résumé exécutif non signé' });
        }
        continue;
      }
      const text =
        item.id === 'resume_executif'
          ? (rapportTexte ?? val?.text ?? '').trim()
          : (val?.text ?? '').trim();
      if (!text) {
        issues.push({
          itemId: item.id,
          label: item.label,
          reason: 'Texte obligatoire',
        });
      }
    }
  }

  return issues;
}

export type EtatPieceChecklist = 'RECUE' | 'DISPENSEE' | 'NON_FOURNIE';

/**
 * État d'une pièce de la checklist, déduit uniquement du fichier téléversé et de
 * l'avis de dispense — c'est aussi la validation AC (agent de crédit), automatique.
 */
export function etatPieceChecklist(
  recue: boolean,
  value?: ChecklistItemValue | null,
): EtatPieceChecklist {
  if (recue) return 'RECUE';
  return (value?.note ?? '').trim() ? 'DISPENSEE' : 'NON_FOURNIE';
}

export const CHECKLIST_CATEGORY_LABELS: Record<ChecklistCategory, string> = {
  DOSSIER: 'Dossier',
  CLIENT: 'Documents client',
  GARANT: 'Éléments du garant / caution',
};

/** Ce que l'application sait déjà du dossier, pour cocher seules certaines lignes. */
export type SourcesChecklist = {
  /** Signature (ISO) de l'acte d'engagement de l'agent actuel, non retiré. */
  acteSigneAt: string | null;
  /** Fiches enregistrées : 'CF1' (enrichissement agent complet), 'CF2', et codes de formulaires. */
  fichesRemplies: string[];
  preComiteComplet: boolean;
  /** Résumé exécutif structuré (AGR) ; null s'il n'existe pas encore. */
  resume?: { etat: EtatResumeExecutif; signeAt: string | null } | null;
  /** Relevé de compte CBS enregistré au dossier (AGR) ; null s'il n'a pas été récupéré. */
  releve?: { extraitLe: string } | null;
};

/** Produit pilote du circuit : seules ses lignes sont automatiques. */
export const PRODUIT_PILOTE = 'AGR';
export function estProduitPilote(code: string | null | undefined): boolean {
  return code === PRODUIT_PILOTE;
}

export type EtatResumeExecutif = 'A_REDIGER' | 'BROUILLON' | 'SIGNE' | 'A_RESIGNER';

/** Libellé affiché d'une ligne (le résumé exécutif AGR n'est plus un PDF / scan). */
export function libelleLigneChecklist(item: ChecklistItemDef, produitCode: string | null): string {
  if (item.id === 'resume_executif_pdf' && estProduitPilote(produitCode)) return 'Résumé exécutif du crédit';
  return item.label;
}

export type EtatLigneChecklist = {
  etat: EtatPieceChecklist | 'FAIT' | 'A_FAIRE';
  libelle: string;
  /** Ligne cochée d'après les données du dossier : pas de téléversement ni de dispense. */
  automatique: boolean;
};

export const LIGNES_CHECKLIST_AUTOMATIQUES: readonly string[] = [
  'piece_identite',
  'formulaire_demande_credit',
  'acte_engagement_agent',
  'fiche_analyse',
  'fiche_visite_pre_comite',
  'plan_de_route',
  'resume_executif_pdf',
  'releve_compte_3mois',
];

/** Fiches d'analyse attendues de l'agent (CF1 à CF6.1) : code → libellé court. */
const FICHES_ANALYSE: { code: string; libelle: string; garant?: boolean }[] = [
  { code: 'CF1', libelle: 'CF1' },
  { code: 'CF2', libelle: 'CF2' },
  { code: 'CF3', libelle: 'CF3' },
  { code: 'CF4', libelle: 'CF4', garant: true },
  { code: 'CF5_1_DEMANDEUR', libelle: 'CF5.1' },
  { code: 'CF5_1_GARANT', libelle: 'CF5.2', garant: true },
  { code: 'CF6_1', libelle: 'CF6.1' },
];

/** Libellés courts des fiches d'analyse encore manquantes. */
export function fichesAnalyseManquantes(remplies: string[], hasGarant: boolean): string[] {
  const faites = new Set(remplies);
  return FICHES_ANALYSE.filter((f) => (hasGarant || !f.garant) && !faites.has(f.code)).map((f) => f.libelle);
}

/** État affiché d'une ligne de la checklist : pièce téléversée, ou déduit des données du dossier. */
export function etatLigneChecklist(
  item: ChecklistItemDef,
  kindsRecus: Set<string>,
  sources: SourcesChecklist | null,
  value: ChecklistItemValue | null | undefined,
  hasGarant: boolean,
  produitCode: string | null,
): EtatLigneChecklist {
  const pilote = estProduitPilote(produitCode);
  const auto = (fait: boolean, oui: string, non: string): EtatLigneChecklist => ({
    etat: fait ? 'FAIT' : 'A_FAIRE',
    libelle: fait ? oui : non,
    automatique: true,
  });
  switch (pilote ? item.id : '') {
    case 'resume_executif_pdf': {
      const r = sources?.resume ?? null;
      const date = r?.signeAt ? new Date(r.signeAt).toLocaleDateString('fr-FR') : '';
      if (r?.etat === 'SIGNE') return auto(true, `Signé le ${date}`, '');
      return auto(false, '', r?.etat === 'BROUILLON' ? 'Brouillon' : r?.etat === 'A_RESIGNER' ? 'À re-signer' : 'À rédiger');
    }
    case 'releve_compte_3mois': {
      const r = sources?.releve ?? null;
      // Ancien dossier : relevé scanné avant le relevé CBS.
      if (!r && kindsRecus.has('releve_compte_3mois')) return auto(true, 'Pièce téléversée', '');
      return auto(Boolean(r), r ? `Relevé CBS du ${new Date(r.extraitLe).toLocaleDateString('fr-FR')}` : '', 'À récupérer');
    }
    case 'formulaire_demande_credit':
      return auto(true, 'Rempli à la réception', '');
    case 'acte_engagement_agent': {
      const signe = sources?.acteSigneAt ?? null;
      return auto(Boolean(signe), signe ? `Signé le ${new Date(signe).toLocaleDateString('fr-FR')}` : '', 'Non signé');
    }
    case 'fiche_analyse': {
      if (!sources) return auto(false, '', 'À remplir');
      const manquantes = fichesAnalyseManquantes(sources.fichesRemplies, hasGarant);
      return auto(manquantes.length === 0, 'Fiches remplies', `Il manque : ${manquantes.join(', ')}`);
    }
    case 'fiche_visite_pre_comite':
      return auto(Boolean(sources?.preComiteComplet), 'Remplie', 'À remplir');
    case 'plan_de_route':
      return auto(
        kindsRecus.has('plan_de_route') && kindsRecus.has('plan_de_route_domicile'),
        'Fourni',
        'À fournir',
      );
  }
  const etat = etatPieceChecklist(kindsRecus.has(item.kind ?? item.id), value);
  return {
    etat,
    libelle: etat === 'RECUE' ? 'Reçu' : etat === 'DISPENSEE' ? 'Dispensé' : 'Non fourni',
    // La pièce d'identité vient de la réception : rien à téléverser une fois reçue ;
    // sinon (dossiers anciens) l'agent peut encore l'ajouter.
    automatique: pilote && item.id === 'piece_identite' && etat === 'RECUE',
  };
}

/**
 * Problèmes de checklist pris en compte par le score et le pronostic : ni le résumé
 * exécutif (rédigé à partir du pronostic), ni les pièces bloquantes (qui bloquent
 * l'envoi du dossier, pas la qualité de l'analyse).
 */
export function issuesChecklistPourScore(issues: ChecklistValidationIssue[]): ChecklistValidationIssue[] {
  return issues.filter((i) => i.itemId !== 'resume_executif' && i.reason !== 'Pièce manquante');
}
