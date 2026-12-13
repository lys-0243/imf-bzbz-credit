'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  DOSSIER_ETAT_LABELS,
  dureeFromPayload,
  dureeUniteFromPayload,
  ETAT_CIVIL_LABELS,
  formatDureeLabel,
  formatMontantSouhaite,
  formatRendezVous,
  getApplicableChecklistItems,
  etatLigneChecklist,
  libelleLigneChecklist,
  type SourcesChecklist,
  montantSouhaiteFromPayload,
  TYPE_PIECE_LABELS,
  usesAnalyseAgrPack,
  type Cf2Analyse,
  type ChecklistAnswers,
  type DossierEtat,
  type FamilleProduit,
  type ProduitCreditDto,
  dureePretPrecedentLabel,
  pretPrecedentDuPayload,
  estProduitPilote,
  libelleTelephone,
  type BankingReleve,
} from '@imf/shared';
import { ResumeExecutifLecture, type ResumeExecutifVue } from './ResumeExecutifEditeur';
import { getApiUrl, getToken } from '../../lib/api';
import { useDialogFocus } from '../../lib/useDialogFocus';
import { PiecePreview, type PreviewPiece } from '../documents/PiecePreview';
import { ReleveCbsApercu } from '../documents/ReleveCbsApercu';
import { Cf2Panel } from './Cf2Panel';
import {
  FICHE_TAB_PREFIX,
  FicheTabLabel,
  FicheView,
  FichesProvider,
  ficheTabs,
} from './fiches/FichesPanel';
import { dashStyles as styles } from './DashboardShell';

export type DetailTransition = {
  id: string;
  fromEtat: string | null;
  toEtat: string;
  comment: string | null;
  createdAt?: string;
};

export type DetailPiece = {
  id: string;
  kind: string;
  blobPath: string;
  url?: string | null;
  originalName?: string | null;
  mimeType?: string | null;
  createdAt?: string;
};

export type DossierDetailData = {
  id: string;
  reference: string;
  type?: string;
  produit?: ProduitCreditDto | null;
  etat: string;
  etatLabel?: string;
  editable?: boolean;
  payload?: Record<string, any> | null;
  createdAt?: string;
  updatedAt?: string;
  agentValideAt?: string | null;
  /** Date de visite convenue avec le client (crédit AGR). */
  rendezVousVisiteAt?: string | null;
  client: {
    fullName: string;
    phone?: string;
    activityAddress?: string;
    commune?: { name: string } | null;
    zone?: { name: string } | null;
  };
  agent?: { displayName: string; email?: string } | null;
  pieces?: DetailPiece[];
  transitions?: DetailTransition[];
  visite?: { rapportTexte?: string | null } | null;
  scoreValue?: number | null;
  checklistAnswers?: ChecklistAnswers | null;
  /** Ce que le dossier sait déjà (acte, fiches, pré-comité) : lignes cochées seules. */
  sourcesChecklist?: SourcesChecklist | null;
  /** Résumé exécutif structuré (crédit AGR) ; null pour les autres produits. */
  resumeExecutif?: ResumeExecutifVue | null;
  /** Relevé de compte CBS enregistré au dossier (crédit AGR). */
  releveCbs?: BankingReleve | null;
  analyseCf2?: Cf2Analyse | null;
  usesAnalyseAgrPack?: boolean;
};

export type PendingAction = {
  id: string;
  label: string;
  reason: string;
  tab?: string;
  /** Ouvre un volet flottant (clé d’un `DetailDrawer`) au lieu d’un onglet. */
  drawer?: string;
};

/** Volet ouvert par un bouton flottant (ex. « Soumettre » côté agent). */
export type DetailDrawer = {
  key: string;
  label: string;
  title?: string;
  badge?: number | null;
  primary?: boolean;
  wide?: boolean;
  content: ReactNode;
};

type TabDef = { key: string; label: string };
type FieldRow = { label: string; value: string };

function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('fr-FR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function displayVal(v: unknown): string {
  if (v == null || v === '') return '—';
  if (typeof v === 'boolean') return v ? 'Oui' : 'Non';
  if (typeof v === 'number') {
    if (Number.isNaN(v)) return '—';
    return v.toLocaleString('fr-FR');
  }
  return String(v);
}

function inferDocExt(blobPath?: string | null): string {
  if (!blobPath) return '';
  const base = blobPath.split(/[/\\]/).pop() || '';
  const dot = base.lastIndexOf('.');
  if (dot < 0) return '';
  return base.slice(dot + 1).toLowerCase();
}

function DocTypeIcon({ ext }: { ext: string }) {
  const kind =
    ext === 'pdf'
      ? 'pdf'
      : ext === 'xls' || ext === 'xlsx' || ext === 'csv'
        ? 'xls'
        : ext === 'doc' || ext === 'docx'
          ? 'doc'
          : ext === 'png' ||
              ext === 'jpg' ||
              ext === 'jpeg' ||
              ext === 'gif' ||
              ext === 'webp'
            ? 'img'
            : 'file';

  const label =
    kind === 'pdf'
      ? 'PDF'
      : kind === 'xls'
        ? 'XLS'
        : kind === 'doc'
          ? 'DOC'
          : kind === 'img'
            ? 'IMG'
            : 'DOC';

  const toneClass =
    kind === 'pdf'
      ? styles.checklistDocIcon_pdf
      : kind === 'xls'
        ? styles.checklistDocIcon_xls
        : kind === 'doc'
          ? styles.checklistDocIcon_doc
          : kind === 'img'
            ? styles.checklistDocIcon_img
            : styles.checklistDocIcon_file;

  return (
    <span
      className={`${styles.checklistDocIcon} ${toneClass}`}
      aria-hidden
    >
      <svg width="18" height="22" viewBox="0 0 18 22" fill="none">
        <path
          d="M2 1.5h9.5L16 6v14.5a1 1 0 0 1-1 1H2a1 1 0 0 1-1-1V2.5a1 1 0 0 1 1-1Z"
          fill="currentColor"
          opacity="0.18"
        />
        <path
          d="M11.5 1.5V5a1 1 0 0 0 1 1h3.5"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
        <path
          d="M2 1.5h9.5L16 6v14.5a1 1 0 0 1-1 1H2a1 1 0 0 1-1-1V2.5a1 1 0 0 1 1-1Z"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
      </svg>
      <span className={styles.checklistDocIconBadge}>{label}</span>
    </span>
  );
}

function ChecklistActionIcon({
  name,
}: {
  name: 'upload' | 'replace' | 'download' | 'avis' | 'voir';
}) {
  if (name === 'voir') {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
        <path
          d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="2" />
      </svg>
    );
  }
  if (name === 'upload') {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
        <path
          d="M12 16V4m0 0l-4 4m4-4l4 4"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M4 16.5V18a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-1.5"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  if (name === 'replace') {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
        <path
          d="M4 12a8 8 0 0 1 13.66-5.66M20 4v5h-5"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M20 12a8 8 0 0 1-13.66 5.66M4 20v-5h5"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (name === 'download') {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
        <path
          d="M12 4v10m0 0l4-4m-4 4l-4-4"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M4 16.5V18a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-1.5"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M5 5.5A2.5 2.5 0 0 1 7.5 3h9A2.5 2.5 0 0 1 19 5.5v8A2.5 2.5 0 0 1 16.5 16H10l-4.2 3.15A.8.8 0 0 1 4.5 18.5V5.5Z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="M8 8h8M8 11.5h5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function typePieceLabel(v: unknown): string {
  if (
    typeof v === 'string' &&
    TYPE_PIECE_LABELS[v as keyof typeof TYPE_PIECE_LABELS]
  ) {
    return TYPE_PIECE_LABELS[v as keyof typeof TYPE_PIECE_LABELS];
  }
  return displayVal(v);
}

function etatCivilLabel(v: unknown): string {
  if (
    typeof v === 'string' &&
    ETAT_CIVIL_LABELS[v as keyof typeof ETAT_CIVIL_LABELS]
  ) {
    return ETAT_CIVIL_LABELS[v as keyof typeof ETAT_CIVIL_LABELS];
  }
  return displayVal(v);
}

function buildCf1Sections(
  p: Record<string, any>,
  client: DossierDetailData['client'],
  opts: { dureeLabel: string },
): {
  eligibilite: FieldRow[];
  demandeur: FieldRow[];
  business: FieldRow[];
  pret: FieldRow[];
} {
  const e = (p.eligibilite ?? {}) as Record<string, unknown>;
  const dem = (p.demandeur ?? {}) as Record<string, unknown>;
  const b = (p.business ?? {}) as Record<string, unknown>;
  const pret = (p.pret ?? {}) as Record<string, unknown>;

  const prenom = dem.prenom ?? p.prenom;
  const nom = dem.nom ?? p.nom;
  const postNom = dem.postNom ?? p.postNom;
  const dateNaissance = dem.dateNaissance ?? p.dateNaissance;
  const typePiece = dem.typePiece ?? p.typePiece;
  const numeroPiece = dem.numeroPiece ?? p.numeroPiece;
  const sexe = dem.sexe ?? p.sexe;
  const etatCivil = dem.etatCivil ?? p.etatCivil;
  const adresseDomicile = dem.adresseDomicile ?? p.adresseDomicile;
  const telephone = dem.telephone ?? p.telephone;
  const email = dem.email ?? p.email;
  const conjointNom = dem.conjointNom ?? p.conjointNom;
  const conjointDateNaissance =
    dem.conjointDateNaissance ?? p.conjointDateNaissance;
  const conjointPrenom = dem.conjointPrenom ?? p.conjointPrenom;
  const conjointPostNom = dem.conjointPostNom ?? p.conjointPostNom;

  const montant =
    typeof pret.montantDesire === 'number'
      ? pret.montantDesire
      : typeof p.montantSollicite === 'number'
        ? p.montantSollicite
        : null;
  const devise = (pret.devise as string | undefined) ?? p.devise ?? 'USD';
  const dureeMois = pret.dureeMois ?? p.dureeMois;
  const capacite = pret.capaciteMensuelle ?? p.capaciteMensuelle;
  const but = pret.butInvestissement ?? p.motifCredit ?? p.butInvestissement;
  const commentaireBut = pret.commentaireBut ?? p.commentaireBut;
  const pretAutre = pret.pretAutreInstitution ?? p.pretAutreInstitution;
  const autreInstNom = pret.autreInstitutionNom ?? p.autreInstitutionNom;

  const demandeurRows: FieldRow[] = [
    { label: 'Commune', value: client.commune?.name || '—' },
    { label: 'N° de compte', value: displayVal(p.numeroCompte) },
    { label: 'Prénom', value: displayVal(prenom) },
    { label: 'Post-nom', value: displayVal(postNom) },
    { label: 'Nom de famille', value: displayVal(nom) },
    { label: 'Date de naissance', value: displayVal(dateNaissance) },
    { label: "Type d'identité", value: typePieceLabel(typePiece) },
    { label: "N° de la pièce d'identité", value: displayVal(numeroPiece) },
    { label: 'Sexe (M / F)', value: displayVal(sexe) },
    { label: 'État-civil', value: etatCivilLabel(etatCivil) },
    ...(etatCivil === 'Marie'
      ? [
          {
            label: 'Prénom (conjoint(e))',
            value: displayVal(conjointPrenom),
          },
          {
            label: 'Nom de famille (conjoint(e))',
            value: displayVal(conjointNom),
          },
          {
            label: 'Post-nom (conjoint(e))',
            value: displayVal(conjointPostNom),
          },
          {
            label: 'Date de naissance (conjoint(e))',
            value: displayVal(conjointDateNaissance),
          },
        ]
      : []),
    { label: 'Adresse du domicile', value: displayVal(adresseDomicile) },
    { label: 'Téléphone(s)', value: displayVal(telephone) },
    { label: 'E-mail', value: displayVal(email) },
  ];

  const pretRows: FieldRow[] = [
    {
      label: 'Montant désiré',
      value: formatMontantSouhaite(montant, devise),
    },
    {
      label: 'Durée de prêt',
      value:
        dureeMois != null && String(dureeMois).trim()
          ? `${displayVal(dureeMois)} mois`
          : opts.dureeLabel,
    },
    {
      label: 'Combien pouvez-vous facilement payer chaque mois?',
      value:
        capacite == null || capacite === ''
          ? '—'
          : formatMontantSouhaite(
              typeof capacite === 'number' ? capacite : Number(capacite) || null,
              devise,
            ),
    },
    { label: "But de l'investissement", value: displayVal(but) },
    {
      label: "Commentaire sur le but de l'investissement",
      value: displayVal(commentaireBut),
    },
    {
      label: 'Prêt auprès d’une autre institution financière',
      value: displayVal(pretAutre),
    },
  ];
  if (pretAutre && pretAutre !== 'Non') {
    pretRows.push({
      label: '…auprès de',
      value: displayVal(autreInstNom),
    });
  }
  // Prêt précédent : core banking s'il connaît le client ; masqué s'il n'a jamais emprunté.
  const pretPrecedent = pretPrecedentDuPayload(p);
  if (pretPrecedent.source === 'CBS') {
    pretRows.push(
      {
        label: 'Montant du prêt précédent',
        value: formatMontantSouhaite(pretPrecedent.pret.montant, pretPrecedent.pret.devise),
      },
      {
        label: 'Durée prêt précédent',
        value: `${dureePretPrecedentLabel(pretPrecedent.pret) || '—'} (core banking, ${pretPrecedent.pret.reference})`,
      },
    );
  } else if (pretPrecedent.source === 'INCONNU') {
    pretRows.push(
      {
        label: 'Montant du prêt précédent',
        value:
          pret.montantPretPrecedent == null || pret.montantPretPrecedent === ''
            ? '—'
            : formatMontantSouhaite(
                typeof pret.montantPretPrecedent === 'number'
                  ? pret.montantPretPrecedent
                  : Number(pret.montantPretPrecedent) || null,
                devise,
              ),
      },
      {
        label: 'Durée prêt précédent',
        value: displayVal(pret.dureePretPrecedent),
      },
    );
  }

  return {
    eligibilite: [
      {
        label: 'Le demandeur a-t-il 18 ans ou plus?',
        value: displayVal(e.age18OuPlus),
      },
      {
        label: 'Est-il Congolais / étranger domicilié dans le pays?',
        value: displayVal(e.congolaisOuDomiciile),
      },
      {
        label:
          'Est-il propriétaire de l’activité commerciale? (Personne Morale ou Physique)',
        value: displayVal(e.proprietaireActivite),
      },
      {
        label: 'L’activité se trouve-t-elle dans une zone opérationnelle?',
        value: displayVal(e.activiteZoneOperationnelle),
      },
      {
        label: 'Exerce-t-il actuellement l’activité?',
        value: displayVal(e.exerceActiviteActuellement),
      },
      {
        label:
          '…et l’a-t-il exercé de manière consécutive au cours des 6 derniers mois?',
        value: displayVal(e.activite6MoisConsecutifs),
      },
      {
        label: "L'activité est-elle dans la liste d'exclusion de l'IMF?",
        value: displayVal(e.activiteListeExclusion),
      },
      {
        label: "L'activité est-elle enregistrée légalement?",
        value: displayVal(e.activiteEnregistreeLegalement),
      },
      {
        label: 'Le client est-il sur la liste noire ?',
        value: displayVal(e.clientListeNoire),
      },
      {
        label: 'Le garant est-il sur la liste noire ?',
        value: displayVal(e.garantListeNoire),
      },
      {
        label: 'Le codebiteur est-il sur la liste noire ?',
        value: displayVal(e.codebiteurListeNoire),
      },
    ],
    demandeur: demandeurRows,
    business: [
      {
        label: 'Nom du business',
        value: displayVal(b.nomBusiness ?? p.nomBusiness),
      },
      {
        label: 'Adresse physique du business',
        value: displayVal(b.adresseBusiness ?? p.adresseBusiness),
      },
      {
        label: "Durée d'existence à cette adresse",
        value: displayVal(b.dureeAdresse ?? p.dureeAdresse),
      },
      {
        label: 'Type de business',
        value: displayVal(b.typeBusiness ?? p.typeBusiness),
      },
      {
        label: "Durée d'existence de ce type de business",
        value: displayVal(b.dureeTypeBusiness ?? p.dureeTypeBusiness),
      },
      {
        label: 'Secteur de business',
        value: displayVal(b.secteurBusiness ?? p.secteurBusiness),
      },
      {
        label: 'Forme juridique',
        value: displayVal(b.formeJuridique ?? p.formeJuridique),
      },
    ],
    pret: pretRows,
  };
}

function FieldsTable({
  title,
  rows,
}: {
  title?: string;
  rows: FieldRow[];
}) {
  return (
    <div className={styles.detailTableBlock}>
      {title ? <h3 className={styles.detailTableTitle}>{title}</h3> : null}
      <div className={styles.tableWrap}>
        <table className={styles.detailDataTable}>
          <thead>
            <tr>
              <th>Champ</th>
              <th>Valeur</th>
            </tr>
          </thead>
          <tbody>
            {/* Libellés non uniques (ex. historique : un état repassé après un retour). */}
            {rows.map((r, i) => (
              <tr key={`${i}-${r.label}`}>
                <td>{r.label}</td>
                <td>
                  <strong>{r.value}</strong>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function extFromName(name?: string | null): string {
  if (!name) return '';
  const base = name.split(/[/\\?#]/).pop() || '';
  const dot = base.lastIndexOf('.');
  if (dot < 0) return '';
  return base.slice(dot + 1).toLowerCase();
}

function pieceDownloadName(piece: DetailPiece, blobMime?: string): string {
  const raw = (piece.originalName || '').trim() || `piece-${piece.id}`;
  if (extFromName(raw)) return raw;
  const mime = (piece.mimeType || blobMime || '').toLowerCase();
  if (mime === 'application/pdf') return `${raw}.pdf`;
  if (mime === 'image/png') return `${raw}.png`;
  if (mime === 'image/webp') return `${raw}.webp`;
  if (mime === 'image/jpeg' || mime === 'image/jpg') return `${raw}.jpg`;
  const fromPath = extFromName(piece.blobPath);
  if (fromPath) return `${raw}.${fromPath}`;
  return raw;
}

async function fetchPieceBlob(piece: DetailPiece): Promise<Blob> {
  const token = getToken();
  const res = await fetch(`${getApiUrl()}/documents/pieces/${piece.id}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });
  if (!res.ok) throw new Error('Téléchargement impossible');
  return res.blob();
}

async function downloadPieceFile(piece: DetailPiece) {
  const blob = await fetchPieceBlob(piece);
  const filename = pieceDownloadName(piece, blob.type);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Volet latéral droit ouvert par un bouton flottant. */
function SideDrawer({
  title,
  wide = false,
  onClose,
  children,
}: {
  title: string;
  wide?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  // Échap est déjà géré par la vue (ferme aussi le menu flottant) : pas de onClose ici.
  const ref = useDialogFocus(true);
  return (
    <div ref={ref} className={styles.actionsDrawerRoot} role="dialog" aria-modal="true" aria-label={title}>
      <button
        type="button"
        className={styles.actionsDrawerBackdrop}
        aria-label="Fermer"
        data-dialog-backdrop
        tabIndex={-1}
        onClick={onClose}
      />
      <aside className={`${styles.detailAside} ${wide ? styles.detailAsideWide : ''}`}>
        <div className={styles.detailAsideHeader}>
          <h2 className={styles.detailAsideTitle}>{title}</h2>
          <button type="button" className={styles.sheetClose} aria-label="Fermer" onClick={onClose}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
              <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        {children}
      </aside>
    </div>
  );
}

export function DossierDetailView({
  data,
  extraTabs,
  extraTabContent,
  pendingActions = [],
  canManageDocs = false,
  onUploadDoc,
  docBusy = false,
  docAvis = {},
  onSaveDocAvis,
  checklistAnswers,
  tabRequest = null,
  onTabRequestHandled,
  drawers = [],
  montantProposeIa,
  onRecupererReleve,
  releveBusy = false,
  header,
  leadingTabs,
  initialTab,
  bottomInset = 0,
  sansBoutonsFlottants = false,
}: {
  /** Bloc affiché au-dessus du bandeau (ex. frise du parcours). */
  header?: ReactNode;
  /** Onglets placés avant les onglets du dossier (contenu via `extraTabContent`). */
  leadingTabs?: TabDef[];
  /** Onglet ouvert à l'affichage du dossier. */
  initialTab?: string;
  /** Hauteur réservée en bas (barre de décision fixe). */
  bottomInset?: number;
  /** Masque les boutons flottants Historique / Actions (poste de décision). */
  sansBoutonsFlottants?: boolean;
  data: DossierDetailData;
  backHref?: string;
  extraTabs?: TabDef[];
  extraTabContent?: Record<string, ReactNode>;
  pendingActions?: PendingAction[];
  canManageDocs?: boolean;
  onUploadDoc?: (kind: string, file: File) => void | Promise<void>;
  docBusy?: boolean;
  /** itemId → avis agent (dispense de pièce) */
  docAvis?: Record<string, string>;
  onSaveDocAvis?: (itemId: string, avis: string) => void | Promise<void>;
  checklistAnswers?: ChecklistAnswers | null;
  tabRequest?: string | null;
  onTabRequestHandled?: () => void;
  drawers?: DetailDrawer[];
  /**
   * Montant proposé par l'IA (dernier pronostic), affiché en haut à droite du
   * bandeau ; `null` = pas de montant (« — ») ; `undefined` = non affiché.
   */
  montantProposeIa?: number | null;
  /** Agent (AGR, avant envoi) : récupère ou actualise le relevé CBS. */
  onRecupererReleve?: () => void | Promise<void>;
  releveBusy?: boolean;
}) {
  const [tab, setTab] = useState('historique');
  const [releveOuvert, setReleveOuvert] = useState(false);
  /** Volet flottant ouvert : 'actions', 'historique' ou la clé d’un `drawers`. */
  const [openDrawer, setOpenDrawer] = useState<string | null>(null);
  /** Menu du bouton flottant unique (Historique, Actions à faire, volets du dossier). */
  const [fabOuvert, setFabOuvert] = useState(false);

  useEffect(() => {
    if (!openDrawer && !fabOuvert) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpenDrawer(null);
      setFabOuvert(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [openDrawer, fabOuvert]);
  const [docError, setDocError] = useState<string | null>(null);
  const [downloadBusy, setDownloadBusy] = useState(false);
  const [apercu, setApercu] = useState<PreviewPiece | null>(null);
  const [avisTarget, setAvisTarget] = useState<{
    id: string;
    label: string;
  } | null>(null);
  const [avisText, setAvisText] = useState('');
  const [avisBusy, setAvisBusy] = useState(false);
  const avisBusyRef = useRef(false);
  avisBusyRef.current = avisBusy;
  const avisDialogRef = useDialogFocus(avisTarget !== null, () => {
    if (!avisBusyRef.current) setAvisTarget(null);
  });
  const replaceInputRef = useRef<HTMLInputElement | null>(null);
  const replaceKindRef = useRef<string | null>(null);
  const tabsScrollRef = useRef<HTMLDivElement | null>(null);
  const tabsDragRef = useRef<{
    pointerId: number;
    startX: number;
    scrollLeft: number;
    moved: boolean;
  } | null>(null);
  const p = data.payload ?? {};
  const famille: FamilleProduit =
    data.produit?.famille ??
    (data.type === 'SALAIRE' ? 'SALAIRE' : 'ACTIVITE');
  const isReception = Boolean(
    p.prenom &&
      p.montantSollicite != null &&
      (p.dateNaissance != null ||
        p.dureeSemaines != null ||
        p.numeroCompte),
  );
  const pieces = data.pieces ?? [];
  const transitions = data.transitions ?? [];

  const baseTabs: TabDef[] = useMemo(() => {
    const checklist: TabDef = { key: 'checklist', label: 'Checklist' };
    const cf1: TabDef = { key: 'cf1', label: 'CF1' };
    const cf2: TabDef = { key: 'cf2', label: 'CF2' };
    const agrPack =
      data.usesAnalyseAgrPack ??
      usesAnalyseAgrPack(data.produit?.code ?? data.type);
    // CF3…CF8, comité et documents (Analyse_AGR.xlsx), un onglet par feuille
    const fiches: TabDef[] = ficheTabs({ agrPack });

    if (famille === 'SALAIRE') {
      const core = agrPack ? [checklist] : [];
      if (
        isReception ||
        (p.prenom && p.montantSollicite != null && !p.demandeur)
      ) {
        return [
          ...core,
          ...(agrPack ? [cf2] : []),
          ...fiches,
          { key: 'identite', label: 'Identité' },
          { key: 'emploi', label: 'Emploi & prêt' },
          { key: 'demande', label: 'Demande' },
        ];
      }
      return [
        ...core,
        ...(agrPack ? [cf2] : []),
        ...fiches,
        { key: 'identite', label: 'Identité' },
        { key: 'emploi', label: 'Emploi & prêt' },
      ];
    }

    // ACTIVITÉ — CF1 remplace Identité / Éligibilité / Business / Prêt / Demande
    if (!agrPack) {
      return [...fiches];
    }
    return [checklist, cf1, cf2, ...fiches];
  }, [
    famille,
    isReception,
    p.prenom,
    p.montantSollicite,
    p.demandeur,
    data.usesAnalyseAgrPack,
    data.produit?.code,
    data.type,
  ]);

  const tabs = useMemo(
    () => [...(leadingTabs ?? []), ...baseTabs, ...(extraTabs ?? [])],
    [leadingTabs, baseTabs, extraTabs],
  );

  // Sans onglet (ex. Dare-Dare en descente), l’historique s’affiche en contenu principal.
  const defaultTab =
    (initialTab && tabs.some((t) => t.key === initialTab) ? initialTab : tabs[0]?.key) ?? 'historique';

  useEffect(() => {
    setTab(defaultTab);
  }, [data.id, defaultTab]);

  useEffect(() => {
    if (!tabs.some((t) => t.key === tab)) {
      setTab(defaultTab);
    }
  }, [tabs, tab, defaultTab]);

  useEffect(() => {
    if (!tabRequest) return;
    setTab(tabRequest);
    setOpenDrawer(null);
    onTabRequestHandled?.();
  }, [tabRequest, onTabRequestHandled]);

  /** Molette verticale → défilement horizontal des onglets. */
  useEffect(() => {
    const el = tabsScrollRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth) return;
      const delta =
        Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (!delta) return;
      e.preventDefault();
      el.scrollLeft += delta;
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const attributionDate = useMemo(() => {
    const affecte = transitions.find((t) => t.toEtat === 'ENGAGEMENT') ??
      transitions.find((t) => t.toEtat === 'AFFECTE');
    if (affecte?.createdAt) return affecte.createdAt;
    return data.agentValideAt || null;
  }, [transitions, data.agentValideAt]);

  const produitCode = data.produit?.code ?? data.type ?? null;
  const docRows = useMemo(() => {
    const uploadItems = getApplicableChecklistItems(
      famille,
      p,
      {},
      'ALL',
    ).filter((item) => item.input === 'upload');
    const byKind = new Map(pieces.map((piece) => [piece.kind, piece]));
    return uploadItems.map((item) => {
      const kind = item.kind ?? item.id;
      const piece = byKind.get(kind);
      return {
        id: item.id,
        item,
        kind,
        label: libelleLigneChecklist(item, produitCode),
        piece,
        received: Boolean(piece),
      };
    });
  }, [famille, p, pieces, produitCode]);
  const kindsRecus = useMemo(() => new Set(pieces.map((piece) => piece.kind)), [pieces]);

  const { montantSouhaite, devise } = montantSouhaiteFromPayload(p);
  const montantLabel = formatMontantSouhaite(montantSouhaite, devise);
  const dureeLabel = formatDureeLabel(
    dureeFromPayload(p),
    dureeUniteFromPayload(p, data.produit?.dureeUnite),
  );
  const produitLabel = data.produit?.label || data.type || '—';
  const etatLabel =
    data.etatLabel ||
    DOSSIER_ETAT_LABELS[data.etat as DossierEtat] ||
    data.etat;
  const salaireNet =
    famille === 'SALAIRE' &&
    p.salaireNet != null &&
    String(p.salaireNet).trim()
      ? String(p.salaireNet).trim()
      : null;

  async function downloadPiece(piece: DetailPiece) {
    setDocError(null);
    setDownloadBusy(true);
    try {
      await downloadPieceFile(piece);
    } catch {
      setDocError('Impossible de télécharger le document.');
    } finally {
      setDownloadBusy(false);
    }
  }

  function triggerReplace(kind: string) {
    replaceKindRef.current = kind;
    replaceInputRef.current?.click();
  }

  const answers = checklistAnswers ?? data.checklistAnswers ?? null;

  const historiqueContent = (
        <>
          <FieldsTable
            rows={[
              { label: 'Statut', value: etatLabel },
              { label: 'Date de demande', value: formatDate(data.createdAt) },
              {
                label: 'Agent attribué',
                value: data.agent?.displayName || '—',
              },
              {
                label: 'Date d’attribution',
                value: formatDate(attributionDate),
              },
              {
                label: 'Dernière mise à jour',
                value: formatDateTime(data.updatedAt),
              },
              {
                label: 'Montant accordé',
                value:
                  data.scoreValue != null ? `Score ${data.scoreValue}` : '—',
              },
            ]}
          />
          <FieldsTable
            title="Historique validations"
            rows={
              transitions.length === 0
                ? [{ label: 'Historique', value: 'Aucune transition' }]
                : transitions.map((t) => ({
                    label:
                      DOSSIER_ETAT_LABELS[t.toEtat as DossierEtat] || t.toEtat,
                    value: [
                      t.comment || '—',
                      formatDateTime(t.createdAt),
                    ].join(' · '),
                  }))
            }
          />
          {data.resumeExecutif ? (
            <ResumeExecutifLecture dossierId={data.id} reference={data.reference} vue={data.resumeExecutif} />
          ) : data.visite?.rapportTexte ? (
            <FieldsTable
              title="Résumé exécutif agent"
              rows={[
                {
                  label: 'Rapport',
                  value: data.visite.rapportTexte,
                },
              ]}
            />
          ) : null}
        </>
  );

  let tabContent: ReactNode = null;
  switch (tab) {
    case 'checklist':
      tabContent = (
        <div className={styles.detailTableBlock}>
          <div className={styles.checklistHeader}>
            <h3 className={styles.detailTableTitle}>
              Liste de contrôle de prêt
            </h3>
            <span className={styles.checklistCount}>
              {docRows.length} document{docRows.length === 1 ? '' : 's'}
            </span>
          </div>
          
          {docError ? <p className={styles.msgErr}>{docError}</p> : null}
          {docRows.length === 0 ? (
            <p className={styles.checklistEmpty}>Aucune pièce attendue</p>
          ) : (
            <ul className={styles.checklistList}>
              {docRows.map((row) => {
                const avis = (docAvis[row.id] || '').trim();
                const itemVal = answers?.values?.[row.id];
                // AC automatique : pièce reçue ou dispensée, ou ligne déduite du dossier
                // (acte signé, fiches remplies…) — voir etatLigneChecklist.
                const ligne = etatLigneChecklist(
                  row.item,
                  kindsRecus,
                  data.sourcesChecklist ?? null,
                  { note: avis },
                  answers?.flags?.hasGarant !== false,
                  produitCode,
                );
                const etat = ligne.etat;
                const fait = etat === 'FAIT' || etat === 'RECUE';
                const acChecked = fait || etat === 'DISPENSEE';
                const acDisabled = true;
                const scChecked = Boolean(itemVal?.sc);
                const boChecked = Boolean(itemVal?.bo);
                const ext = inferDocExt(row.piece?.blobPath);
                // AGR : le relevé de compte vient du core banking (instantané au dossier).
                const ligneReleve = row.id === 'releve_compte_3mois' && estProduitPilote(produitCode);
                const releve = ligneReleve ? (data.releveCbs ?? null) : null;
                const statusLabel = ligne.libelle;
                const statusClass = fait
                  ? styles.checklistStatusOk
                  : etat === 'DISPENSEE'
                    ? styles.checklistStatusAvis
                    : styles.checklistStatusMiss;
                return (
                  <li key={row.id} className={styles.checklistRow}>
                    <DocTypeIcon ext={ext} />
                    <div className={styles.checklistDocMain}>
                      {releve ? (
                        <button
                          type="button"
                          className={`${styles.checklistDocName} ${styles.checklistDocNameBtn}`}
                          title="Voir le relevé"
                          onClick={() => setReleveOuvert(true)}
                        >
                          {row.label}
                        </button>
                      ) : row.piece ? (
                        <button
                          type="button"
                          className={`${styles.checklistDocName} ${styles.checklistDocNameBtn}`}
                          title="Voir le document"
                          onClick={() =>
                            row.piece &&
                            setApercu({
                              id: row.piece.id,
                              label: row.label,
                              originalName: row.piece.originalName,
                            })
                          }
                        >
                          {row.label}
                        </button>
                      ) : (
                        <span className={styles.checklistDocName}>
                          {row.label}
                        </span>
                      )}
                      {avis ? (
                        <span className={styles.checklistDocAvis}>
                          Avis : {avis}
                        </span>
                      ) : null}
                    </div>
                    <span className={`${styles.checklistStatus} ${statusClass}`}>
                      {statusLabel}
                    </span>
                    <div className={styles.checklistActions}>
                      {ligneReleve && onRecupererReleve ? (
                        <button
                          type="button"
                          className={styles.checklistIconBtn}
                          disabled={releveBusy}
                          title={releve ? 'Actualiser le relevé CBS' : 'Récupérer le relevé CBS'}
                          aria-label={releve ? 'Actualiser le relevé CBS' : 'Récupérer le relevé CBS'}
                          onClick={() => void onRecupererReleve()}
                        >
                          <ChecklistActionIcon name={releve ? 'replace' : 'upload'} />
                        </button>
                      ) : null}
                      {canManageDocs && !ligne.automatique ? (
                        <button
                          type="button"
                          className={styles.checklistIconBtn}
                          disabled={docBusy}
                          title={row.received ? 'Remplacer' : 'Ajouter'}
                          aria-label={row.received ? 'Remplacer' : 'Ajouter'}
                          onClick={() => triggerReplace(row.kind)}
                        >
                          <ChecklistActionIcon
                            name={row.received ? 'replace' : 'upload'}
                          />
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className={styles.checklistIconBtn}
                        disabled={!row.piece && !releve}
                        title={releve ? 'Voir le relevé' : 'Voir'}
                        aria-label={releve ? 'Voir le relevé' : 'Voir'}
                        onClick={() =>
                          releve
                            ? setReleveOuvert(true)
                            : row.piece &&
                          setApercu({
                            id: row.piece.id,
                            label: row.label,
                            originalName: row.piece.originalName,
                          })
                        }
                      >
                        <ChecklistActionIcon name="voir" />
                      </button>
                      <button
                        type="button"
                        className={styles.checklistIconBtn}
                        disabled={!row.piece || downloadBusy}
                        title="Télécharger"
                        aria-label="Télécharger"
                        onClick={() =>
                          row.piece && void downloadPiece(row.piece)
                        }
                      >
                        <ChecklistActionIcon name="download" />
                      </button>
                      {canManageDocs && !row.received && !ligne.automatique ? (
                        <button
                          type="button"
                          className={`${styles.checklistIconBtn} ${styles.checklistIconBtnAvis}`}
                          disabled={docBusy || avisBusy}
                          title="Avis"
                          aria-label="Avis"
                          onClick={() => {
                            setAvisTarget({
                              id: row.id,
                              label: row.label,
                            });
                            setAvisText(avis);
                          }}
                        >
                          <ChecklistActionIcon name="avis" />
                        </button>
                      ) : null}
                    </div>
                    <div
                      className={styles.checklistRoles}
                      role="group"
                      aria-label="Validations AC SC BO"
                    >
                      <label
                        className={`${styles.checklistRole} ${
                          acChecked ? styles.checklistRoleOn : ''
                        } ${acDisabled ? styles.checklistRoleDisabled : ''}`}
                        title="Agent Crédit — automatique : pièce reçue ou dispensée, ou élément du dossier fait"
                      >
                        <input
                          type="checkbox"
                          checked={acChecked}
                          disabled={acDisabled}
                          readOnly
                          aria-label={`AC — ${row.label} (automatique)`}
                        />
                        <span>AC</span>
                      </label>
                      <label
                        className={`${styles.checklistRole} ${
                          scChecked ? styles.checklistRoleOn : ''
                        }`}
                        title="Superviseur Crédit"
                      >
                        <input
                          type="checkbox"
                          checked={scChecked}
                          disabled
                          readOnly
                          aria-label={`SC — ${row.label}`}
                        />
                        <span>SC</span>
                      </label>
                      <label
                        className={`${styles.checklistRole} ${
                          boChecked ? styles.checklistRoleOn : ''
                        }`}
                        title="Back Office"
                      >
                        <input
                          type="checkbox"
                          checked={boChecked}
                          disabled
                          readOnly
                          aria-label={`BO — ${row.label}`}
                        />
                        <span>BO</span>
                      </label>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          
          <input
            ref={replaceInputRef}
            type="file"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              const kind = replaceKindRef.current;
              e.target.value = '';
              if (file && kind && onUploadDoc) void onUploadDoc(kind, file);
            }}
          />
        </div>
      );
      break;
    case 'historique':
      tabContent = historiqueContent;
      break;
    case 'identite':
      tabContent = (
        <FieldsTable
          rows={[
            { label: 'Commune', value: data.client.commune?.name || '—' },
            { label: 'N° de compte', value: displayVal(p.numeroCompte) },
            { label: 'Prénom', value: displayVal(p.prenom) },
            { label: 'Nom', value: displayVal(p.nom) },
            { label: 'Postnom', value: displayVal(p.postNom) },
            {
              label: 'Date de naissance',
              value: displayVal(p.dateNaissance),
            },
            {
              label: 'Type de pièce',
              value: typePieceLabel(p.typePiece),
            },
            { label: 'N° de pièce', value: displayVal(p.numeroPiece) },
            { label: 'Genre', value: displayVal(p.sexe) },
            { label: 'Téléphone', value: libelleTelephone(p) },
            { label: 'E-mail', value: displayVal(p.email) },
            {
              label: 'État civil',
              value: etatCivilLabel(p.etatCivil),
            },
            {
              label: 'Adresse domicile',
              value: displayVal(p.adresseDomicile),
            },
          ]}
        />
      );
      break;
    case 'emploi':
      tabContent = (
        <FieldsTable
          rows={[
            { label: 'Société', value: displayVal(p.societe) },
            { label: 'Adresse société', value: displayVal(p.adresseSociete) },
            {
              label: 'Fonction / Service',
              value: displayVal(p.fonctionService),
            },
            {
              label: 'Montant sollicité',
              value: formatMontantSouhaite(
                typeof p.montantSollicite === 'number'
                  ? p.montantSollicite
                  : null,
                p.devise,
              ),
            },
            { label: 'Devise', value: displayVal(p.devise) },
            { label: 'Durée (mois)', value: displayVal(p.dureeMois) },
            { label: 'Salaire net', value: displayVal(p.salaireNet) },
            {
              label: 'Capacité mensuelle',
              value: displayVal(p.capaciteMensuelle),
            },
            { label: 'Motif crédit', value: displayVal(p.motifCredit) },
            {
              label: 'Caution / garantie',
              value: displayVal(p.cautionGarantie),
            },
            { label: 'Dépôt BC', value: displayVal(p.depotBc) },
          ]}
        />
      );
      break;
    case 'demande':
      tabContent = (
        <FieldsTable
          rows={[
            {
              label: 'Montant sollicité',
              value: formatMontantSouhaite(
                typeof p.montantSollicite === 'number'
                  ? p.montantSollicite
                  : null,
                p.devise || 'USD',
              ),
            },
            { label: 'Durée', value: dureeLabel },
            { label: 'Motif du crédit', value: displayVal(p.motifCredit) },
            {
              label: 'Capacité de remboursement mensuel',
              value:
                typeof p.capaciteMensuelle === 'number'
                  ? formatMontantSouhaite(
                      p.capaciteMensuelle,
                      p.devise || 'USD',
                    )
                  : displayVal(p.capaciteMensuelle),
            },
            {
              label: 'Prêt autre institution',
              value: displayVal(p.pretAutreInstitution),
            },
            ...(p.pretAutreInstitution && p.pretAutreInstitution !== 'Non'
              ? [
                  {
                    label: "Nom de l'institution",
                    value: displayVal(p.autreInstitutionNom),
                  },
                ]
              : []),
          ]}
        />
      );
      break;
    case 'cf1': {
      if (extraTabContent?.cf1) {
        tabContent = extraTabContent.cf1;
        break;
      }
      const sections = buildCf1Sections(p, data.client, { dureeLabel });
      tabContent = (
        <>
          <FieldsTable
            title="1. Éligibilité (demande)"
            rows={sections.eligibilite}
          />
          <FieldsTable
            title="2. Information sur le demandeur"
            rows={sections.demandeur}
          />
          <FieldsTable
            title="3. Information sur le business"
            rows={sections.business}
          />
          <FieldsTable title="4. Prêt sollicité" rows={sections.pret} />
        </>
      );
      break;
    }
    case 'cf2': {
      if (extraTabContent?.cf2) {
        tabContent = extraTabContent.cf2;
        break;
      }
      tabContent = (
        <Cf2Panel
          analyse={data.analyseCf2}
          devise={String(p.devise || p.pret?.devise || 'USD')}
          disabled
        />
      );
      break;
    }
    default:
      tabContent = tab.startsWith(FICHE_TAB_PREFIX) ? (
        <FicheView tabKey={tab} />
      ) : (
        extraTabContent?.[tab] ?? null
      );
  }

  return (
    <FichesProvider dossierId={data.id}>
    <div
      className={styles.detailPage}
      style={bottomInset ? { height: `calc(100vh - ${68 + bottomInset}px)` } : undefined}
    >
      <div className={styles.detailFixed}>
        {header}
        <div className={styles.detailHero}>
          <div className={styles.detailHeroTop}>
            <div>
              <p className={styles.detailHeroName}>{data.client.fullName}</p>
              <p className={styles.detailHeroAmount}>{montantLabel}</p>
            </div>
            {montantProposeIa !== undefined ? (
              <div className={styles.detailHeroAside}>
                <p className={styles.detailHeroAsideLabel}>Proposé (IA)</p>
                <p className={styles.detailHeroAsideAmount}>
                  {montantProposeIa == null
                    ? '—'
                    : formatMontantSouhaite(montantProposeIa, devise)}
                </p>
              </div>
            ) : null}
          </div>
          {salaireNet ? (
            <p className={styles.detailHeroSub}>Salaire net : {salaireNet}</p>
          ) : null}
          <div className={styles.detailHeroFooter}>
            <div className={styles.detailHeroMeta}>
              <span className={styles.detailHeroType}>{produitLabel}</span>
              <span className={styles.detailHeroBadge}>{etatLabel}</span>
            </div>
            <p className={styles.detailHeroRef}>
              {data.rendezVousVisiteAt ? `Visite le ${formatRendezVous(data.rendezVousVisiteAt)} · ` : ''}
              Dossier n° {data.reference}
            </p>
          </div>
        </div>

        <div className={styles.detailTabs}>
          <div
            ref={tabsScrollRef}
            className={styles.detailTabsInner}
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              const el = tabsScrollRef.current;
              if (!el || el.scrollWidth <= el.clientWidth) return;
              tabsDragRef.current = {
                pointerId: e.pointerId,
                startX: e.clientX,
                scrollLeft: el.scrollLeft,
                moved: false,
              };
            }}
            onPointerMove={(e) => {
              const drag = tabsDragRef.current;
              const el = tabsScrollRef.current;
              if (!drag || drag.pointerId !== e.pointerId || !el) return;
              if (!(e.buttons & 1)) return;
              const dx = e.clientX - drag.startX;
              if (!drag.moved && Math.abs(dx) > 6) {
                drag.moved = true;
                el.setPointerCapture(e.pointerId);
                el.classList.add(styles.detailTabsInnerDragging);
              }
              if (!drag.moved) return;
              el.scrollLeft = drag.scrollLeft - dx;
            }}
            onPointerUp={(e) => {
              const drag = tabsDragRef.current;
              const el = tabsScrollRef.current;
              if (!drag || drag.pointerId !== e.pointerId) return;
              if (drag.moved && el?.hasPointerCapture(e.pointerId)) {
                el.releasePointerCapture(e.pointerId);
              }
              el?.classList.remove(styles.detailTabsInnerDragging);
              // Conserve `moved` jusqu’au click capture, puis reset.
              window.setTimeout(() => {
                if (tabsDragRef.current === drag) tabsDragRef.current = null;
              }, 0);
            }}
            onPointerCancel={(e) => {
              const el = tabsScrollRef.current;
              if (el?.hasPointerCapture(e.pointerId)) {
                el.releasePointerCapture(e.pointerId);
              }
              el?.classList.remove(styles.detailTabsInnerDragging);
              tabsDragRef.current = null;
            }}
            onClickCapture={(e) => {
              if (tabsDragRef.current?.moved) {
                e.preventDefault();
                e.stopPropagation();
                tabsDragRef.current = null;
              }
            }}
          >
            {tabs.map((t) => {
              const active = tab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  className={`${styles.detailTab} ${
                    active ? styles.detailTabActive : ''
                  }`}
                  onClick={() => setTab(t.key)}
                >
                  {t.key.startsWith(FICHE_TAB_PREFIX) ? (
                    <FicheTabLabel tabKey={t.key} label={t.label} />
                  ) : (
                    t.label
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className={styles.detailSplit}>
        <div className={styles.detailScroll}>{tabContent}</div>
      </div>

      {fabOuvert ? (
        <button
          type="button"
          className={styles.fabBackdrop}
          aria-label="Fermer le menu"
          tabIndex={-1}
          onClick={() => setFabOuvert(false)}
        />
      ) : null}
      <div className={styles.fabStack} style={sansBoutonsFlottants ? { display: 'none' } : undefined}>
        {fabOuvert ? (
          <div className={styles.fabMenu} role="menu" aria-label="Actions du dossier">
            {[
              { key: 'historique', label: 'Historique', badge: null as number | null, warn: false, primary: false },
              {
                key: 'actions',
                label: 'Actions à faire',
                badge: pendingActions.length,
                warn: pendingActions.length > 0,
                primary: false,
              },
              ...drawers.map((d) => ({
                key: d.key,
                label: d.label,
                badge: d.badge ?? null,
                warn: false,
                primary: Boolean(d.primary),
              })),
            ].map((item, i, all) => (
              <button
                key={item.key}
                type="button"
                role="menuitem"
                className={`${styles.actionsFab} ${styles.fabMenuItem} ${item.primary ? styles.actionsFabPrimary : ''}`}
                // Apparition en cascade depuis le bouton (le plus proche d’abord).
                style={{ animationDelay: `${(all.length - 1 - i) * 35}ms` }}
                onClick={() => {
                  setFabOuvert(false);
                  setOpenDrawer(item.key);
                }}
              >
                {item.label}
                {item.badge != null ? (
                  <span className={`${styles.actionsFabBadge} ${item.warn ? styles.actionsFabBadgeWarn : ''}`}>
                    {item.badge}
                  </span>
                ) : null}
              </button>
            ))}
          </div>
        ) : null}
        <button
          type="button"
          className={`${styles.fabMain} ${fabOuvert ? styles.fabMainOuvert : ''}`}
          aria-haspopup="menu"
          aria-expanded={fabOuvert}
          aria-label={fabOuvert ? 'Fermer le menu du dossier' : 'Ouvrir le menu du dossier'}
          title="Historique, actions à faire, pré-contrôle, soumission"
          onClick={() => setFabOuvert((o) => !o)}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden>
            <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
          </svg>
          {!fabOuvert && pendingActions.length ? (
            <span className={`${styles.actionsFabBadge} ${styles.actionsFabBadgeWarn} ${styles.fabMainBadge}`}>
              {pendingActions.length}
            </span>
          ) : null}
        </button>
      </div>

      {openDrawer === 'actions' ? (
        <SideDrawer title="Actions à faire" onClose={() => setOpenDrawer(null)}>
          {pendingActions.length === 0 ? (
            <p className={styles.detailAsideEmpty}>
              Aucune action en attente pour ce dossier.
            </p>
          ) : (
            <ul className={styles.detailAsideList}>
              {pendingActions.map((action) => (
                <li key={action.id}>
                  <button
                    type="button"
                    className={styles.detailAsideItem}
                    onClick={() => {
                      if (action.tab) setTab(action.tab);
                      setOpenDrawer(action.drawer ?? null);
                    }}
                  >
                    <span className={styles.detailAsideItemLabel}>
                      {action.label}
                    </span>
                    <span className={styles.detailAsideItemReason}>
                      {action.reason}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </SideDrawer>
      ) : null}

      {openDrawer === 'historique' ? (
        <SideDrawer title="Historique" wide onClose={() => setOpenDrawer(null)}>
          {historiqueContent}
        </SideDrawer>
      ) : null}

      {drawers
        .filter((d) => d.key === openDrawer)
        .map((d) => (
          <SideDrawer
            key={d.key}
            title={d.title ?? d.label}
            wide={d.wide}
            onClose={() => setOpenDrawer(null)}
          >
            {d.content}
          </SideDrawer>
        ))}

      {avisTarget ? (
        <div className={styles.avisModalRoot} role="presentation">
          <button
            type="button"
            className={styles.avisModalBackdrop}
            aria-label="Fermer"
            tabIndex={-1}
            onClick={() => {
              if (!avisBusy) setAvisTarget(null);
            }}
          />
          <div
            ref={avisDialogRef}
            className={styles.avisModalPanel}
            role="dialog"
            aria-modal="true"
            aria-labelledby="avis-doc-title"
          >
            <h3 id="avis-doc-title" className={styles.avisModalTitle}>
              Quel est votre avis sur le document « {avisTarget.label} » ?
            </h3>
            <p id="avis-doc-hint" className={styles.avisModalHint}>
              Ex. non requis, n’existe pas, non fourni par le client, autre
              motif…
            </p>
            <textarea
              className={styles.avisModalInput}
              value={avisText}
              rows={5}
              disabled={avisBusy}
              aria-labelledby="avis-doc-title"
              aria-describedby="avis-doc-hint"
              placeholder="Saisissez votre avis…"
              onChange={(e) => setAvisText(e.target.value)}
            />
            <div className={styles.avisModalActions}>
              <button
                type="button"
                className={`${styles.btn} ${styles.btnSecondary}`}
                disabled={avisBusy}
                onClick={() => setAvisTarget(null)}
              >
                Annuler
              </button>
              <button
                type="button"
                className={`${styles.btn} ${styles.btnDanger}`}
                disabled={avisBusy || !avisText.trim()}
                onClick={() => {
                  void (async () => {
                    if (!onSaveDocAvis || !avisTarget) return;
                    setAvisBusy(true);
                    try {
                      await onSaveDocAvis(avisTarget.id, avisText.trim());
                      setAvisTarget(null);
                    } finally {
                      setAvisBusy(false);
                    }
                  })();
                }}
              >
                Enregistrer l’avis
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {apercu ? <PiecePreview piece={apercu} onClose={() => setApercu(null)} /> : null}
      {releveOuvert && data.releveCbs ? (
        <ReleveCbsApercu releve={data.releveCbs} reference={data.reference} onClose={() => setReleveOuvert(false)} />
      ) : null}
    </div>
    </FichesProvider>
  );
}
