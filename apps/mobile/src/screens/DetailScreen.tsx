import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  DOSSIER_ETAT_LABELS,
  dureeFromPayload,
  dureePretPrecedentLabel,
  pretPrecedentDuPayload,
  dureeUniteFromPayload,
  ETAT_CIVIL_LABELS,
  formatDureeLabel,
  formatMontantSouhaite,
  getApplicableChecklistItems,
  montantSouhaiteFromPayload,
  TYPE_PIECE_LABELS,
  type DossierEtat,
  type FamilleProduit,
  type ProduitCreditDto,
  etapeDeEtat,
  libelleTelephone,
} from '@imf/shared';
import { api } from '../api';
import { HomeHeader } from '../components/HomeHeader';
import { Chargement, ErreurAvecReessai } from '../components/Feedback';
import { CircuitTrack, StatusBadge } from '../components/Status';
import { c, radius, size, space, type } from '../theme';
import { appui } from '../motion';

/** Hero card — dark charcoal (maquette détail). */

type Transition = {
  id: string;
  fromEtat: DossierEtat | null;
  toEtat: DossierEtat;
  comment: string | null;
  createdAt: string;
};

type Piece = {
  id: string;
  kind: string;
  blobPath: string;
  createdAt: string;
};

type Dossier = {
  id: string;
  reference: string;
  type?: string;
  produit?: ProduitCreditDto;
  etat: DossierEtat;
  editable: boolean;
  payload: Record<string, any>;
  createdAt: string;
  updatedAt: string;
  agentValideAt?: string | null;
  client: {
    fullName: string;
    phone: string;
    zone?: { name: string };
    commune?: { name: string } | null;
  };
  agent?: { displayName: string } | null;
  transitions: Transition[];
};

type Props = { id: string; onBack: () => void; bottomInset?: number };

type TabDef = { key: string; label: string };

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

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

function InfoCard({
  title,
  children,
}: {
  title?: string;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.infoCard}>
      {title ? <Text style={styles.infoCardTitle}>{title}</Text> : null}
      {children}
    </View>
  );
}

export function DetailScreen({ id, onBack, bottomInset = 24 }: Props) {
  const [d, setD] = useState<Dossier | null>(null);
  const [pieces, setPieces] = useState<Piece[]>([]);
  const [busy, setBusy] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState('recap');

  const tabs: TabDef[] = useMemo(() => {
    if (!d) return [{ key: 'recap', label: 'Récapitulatif' }];
    const p = d.payload ?? {};
    const isReception =
      p.prenom &&
      p.montantSollicite != null &&
      !p.demandeur &&
      (p.dateNaissance != null || p.dureeSemaines != null || p.numeroCompte);
    if (isReception) {
      return [
        { key: 'recap', label: 'Récapitulatif' },
        { key: 'identite', label: 'Identité' },
        { key: 'demande', label: 'Demande' },
        { key: 'docs', label: 'Documents' },
      ];
    }
    const famille: FamilleProduit =
      d.produit?.famille ??
      (d.type === 'SALAIRE' ? 'SALAIRE' : 'ACTIVITE');
    if (famille === 'SALAIRE') {
      return [
        { key: 'recap', label: 'Récapitulatif' },
        { key: 'identite', label: 'Identité' },
        { key: 'emploi', label: 'Emploi & prêt' },
        { key: 'docs', label: 'Documents' },
      ];
    }
    return [
      { key: 'recap', label: 'Récapitulatif' },
      { key: 'client', label: 'Client' },
      { key: 'elig', label: 'Éligibilité' },
      { key: 'demandeur', label: 'Demandeur' },
      { key: 'business', label: 'Business' },
      { key: 'pret', label: 'Prêt' },
      { key: 'docs', label: 'Documents' },
    ];
  }, [d]);

  const [essai, setEssai] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setBusy(true);
      setError(null);
      try {
        const [dossier, docs] = await Promise.all([
          api<Dossier>(`/dossiers/${id}`),
          api<Piece[]>(`/documents/dossiers/${id}`).catch(() => [] as Piece[]),
        ]);
        if (cancelled) return;
        setD(dossier);
        setPieces(docs);
        setTab('recap');
      } catch (e: any) {
        if (!cancelled) setError(e.message || 'Chargement impossible');
      } finally {
        if (!cancelled) setBusy(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, essai]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    setError(null);
    try {
      const [dossier, docs] = await Promise.all([
        api<Dossier>(`/dossiers/${id}`),
        api<Piece[]>(`/documents/dossiers/${id}`).catch(() => [] as Piece[]),
      ]);
      setD(dossier);
      setPieces(docs);
    } catch (e: any) {
      setError(e.message || 'Chargement impossible');
    } finally {
      setRefreshing(false);
    }
  }, [id]);

  const attributionDate = useMemo(() => {
    if (!d) return null;
    const affecte = (d.transitions || []).find((t) => t.toEtat === 'ENGAGEMENT') ??
      (d.transitions || []).find((t) => t.toEtat === 'AFFECTE');
    if (affecte) return affecte.createdAt;
    return d.agentValideAt || null;
  }, [d]);

  const docRows = useMemo(() => {
    if (!d) return [];
    const famille: FamilleProduit =
      d.produit?.famille ??
      (d.type === 'SALAIRE' ? 'SALAIRE' : 'ACTIVITE');
    const uploadItems = getApplicableChecklistItems(
      famille,
      d.payload ?? {},
      {},
      'ALL',
    ).filter((item) => item.input === 'upload');
    const byKind = new Map(pieces.map((p) => [p.kind, p]));
    return uploadItems.map((item) => {
      const kind = item.kind ?? item.id;
      const piece = byKind.get(kind);
      return {
        id: item.id,
        label: item.label,
        piece,
        received: Boolean(piece),
      };
    });
  }, [d, pieces]);

  if (busy) {
    return (
      <View style={styles.root}>
        <HomeHeader variant="detail" title="" onBack={onBack} />
        <View style={styles.center}>
          <Chargement busy />
        </View>
      </View>
    );
  }

  if (!d) {
    return (
      <View style={styles.root}>
        <HomeHeader variant="detail" title="" onBack={onBack} />
        <View style={styles.center}>
          <ErreurAvecReessai
            message={error || 'Ce dossier est introuvable.'}
            onRetry={error ? () => setEssai((n) => n + 1) : undefined}
          />
          <Pressable
            onPress={onBack}
            accessibilityRole="button"
            style={({ pressed }) => [{ minHeight: 48, justifyContent: 'center', paddingHorizontal: 16 }, pressed && appui.bouton]}
          >
            <Text style={styles.link}>Retour à la liste</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const { montantSouhaite, devise } = montantSouhaiteFromPayload(d.payload);
  const montantLabel = formatMontantSouhaite(montantSouhaite, devise);
  const p = d.payload ?? {};
  const produitLabel = d.produit?.label || d.type || '—';
  const dureeLabel = formatDureeLabel(
    dureeFromPayload(p),
    dureeUniteFromPayload(p, d.produit?.dureeUnite),
  );
  const salaireNet =
    (d.produit?.famille === 'SALAIRE' || d.type === 'SALAIRE') &&
    p.salaireNet != null &&
    String(p.salaireNet).trim()
      ? String(p.salaireNet).trim()
      : null;

  const renderRecap = () => (
    <>
      <InfoCard>
        <InfoRow
          label="Statut"
          value={DOSSIER_ETAT_LABELS[d.etat] || d.etat}
        />
        <InfoRow label="Date de demande" value={formatDate(d.createdAt)} />
        <InfoRow
          label="Agent attribué"
          value={d.agent?.displayName || '—'}
        />
        <InfoRow
          label="Date d’attribution"
          value={formatDate(attributionDate)}
        />
        <InfoRow
          label="Dernière mise à jour"
          value={formatDateTime(d.updatedAt)}
        />
        <InfoRow label="Montant accordé" value="—" />
      </InfoCard>

      <InfoCard title="Historique validations">
        {(d.transitions || []).length === 0 ? (
          <Text style={styles.muted}>Aucune transition</Text>
        ) : (
          (d.transitions || []).map((t) => (
            <View key={t.id} style={styles.historyItem}>
              <Text style={styles.historyTitle}>
                {DOSSIER_ETAT_LABELS[t.toEtat] || t.toEtat}
              </Text>
              {t.comment ? (
                <Text style={styles.historyComment}>{t.comment}</Text>
              ) : null}
              <Text style={styles.historyDate}>
                {formatDateTime(t.createdAt)}
              </Text>
            </View>
          ))
        )}
      </InfoCard>
    </>
  );

  const renderSalaireIdentite = () => (
    <InfoCard>
      <InfoRow label="Commune" value={d.client.commune?.name || '—'} />
      <InfoRow label="N° de compte" value={displayVal(p.numeroCompte)} />
      <InfoRow label="Prénom" value={displayVal(p.prenom)} />
      <InfoRow label="Nom" value={displayVal(p.nom)} />
      <InfoRow label="Postnom" value={displayVal(p.postNom)} />
      <InfoRow label="Date de naissance" value={displayVal(p.dateNaissance)} />
      <InfoRow
        label="Type de pièce"
        value={
          p.typePiece && TYPE_PIECE_LABELS[p.typePiece as keyof typeof TYPE_PIECE_LABELS]
            ? TYPE_PIECE_LABELS[p.typePiece as keyof typeof TYPE_PIECE_LABELS]
            : displayVal(p.typePiece)
        }
      />
      <InfoRow label="N° de pièce" value={displayVal(p.numeroPiece)} />
      <InfoRow label="Genre" value={displayVal(p.sexe)} />
      <InfoRow label="Téléphone" value={libelleTelephone(p)} />
      <InfoRow label="E-mail" value={displayVal(p.email)} />
      <InfoRow
        label="État civil"
        value={
          p.etatCivil && ETAT_CIVIL_LABELS[p.etatCivil as keyof typeof ETAT_CIVIL_LABELS]
            ? ETAT_CIVIL_LABELS[p.etatCivil as keyof typeof ETAT_CIVIL_LABELS]
            : displayVal(p.etatCivil)
        }
      />
      <InfoRow label="Adresse domicile" value={displayVal(p.adresseDomicile)} />
    </InfoCard>
  );

  const renderSalaireEmploi = () => (
    <InfoCard>
      <InfoRow label="Société" value={displayVal(p.societe)} />
      <InfoRow label="Adresse société" value={displayVal(p.adresseSociete)} />
      <InfoRow
        label="Fonction / Service"
        value={displayVal(p.fonctionService)}
      />
      <InfoRow
        label="Montant sollicité"
        value={formatMontantSouhaite(
          typeof p.montantSollicite === 'number' ? p.montantSollicite : null,
          p.devise,
        )}
      />
      <InfoRow label="Devise" value={displayVal(p.devise)} />
      <InfoRow label="Durée (mois)" value={displayVal(p.dureeMois)} />
      <InfoRow label="Salaire net" value={displayVal(p.salaireNet)} />
      <InfoRow
        label="Capacité mensuelle"
        value={displayVal(p.capaciteMensuelle)}
      />
      <InfoRow label="Motif crédit" value={displayVal(p.motifCredit)} />
      <InfoRow
        label="Caution / garantie"
        value={displayVal(p.cautionGarantie)}
      />
      <InfoRow label="Dépôt BC" value={displayVal(p.depotBc)} />
    </InfoCard>
  );

  const renderReceptionDemande = () => (
    <InfoCard>
      <InfoRow
        label="Montant sollicité"
        value={formatMontantSouhaite(
          typeof p.montantSollicite === 'number' ? p.montantSollicite : null,
          p.devise || 'USD',
        )}
      />
      <InfoRow label="Durée" value={dureeLabel} />
      <InfoRow label="Motif du crédit" value={displayVal(p.motifCredit)} />
      <InfoRow
        label="Capacité de remboursement mensuel"
        value={
          typeof p.capaciteMensuelle === 'number'
            ? formatMontantSouhaite(p.capaciteMensuelle, p.devise || 'USD')
            : displayVal(p.capaciteMensuelle)
        }
      />
      <InfoRow
        label="Prêt autre institution"
        value={displayVal(p.pretAutreInstitution)}
      />
      {p.pretAutreInstitution && p.pretAutreInstitution !== 'Non' ? (
        <InfoRow
          label="Nom de l'institution"
          value={displayVal(p.autreInstitutionNom)}
        />
      ) : null}
    </InfoCard>
  );

  const renderIndClient = () => (
    <InfoCard>
      <InfoRow label="Commune" value={d.client.commune?.name || '—'} />
      <InfoRow label="Statut client" value={displayVal(p.clientStatut)} />
      <InfoRow label="N° de compte" value={displayVal(p.numeroCompte)} />
    </InfoCard>
  );

  const renderIndElig = () => {
    const e = p.eligibilite ?? {};
    const rows: [string, string][] = [
      ['age18OuPlus', '18 ans ou plus'],
      ['proprietaireActivite', 'Propriétaire de l’activité'],
      ['exerceActiviteActuellement', 'Exerce actuellement'],
      ['activiteListeExclusion', 'Liste d’exclusion IMF'],
      ['congolaisOuDomiciile', 'Congolais / domicilié'],
      ['activiteZoneOperationnelle', 'Zone opérationnelle'],
      ['activite6MoisConsecutifs', '6 mois consécutifs'],
      ['activiteEnregistreeLegalement', 'Enregistrée légalement'],
      ['clientListeNoire', 'Client liste noire'],
      ['garantListeNoire', 'Garant liste noire'],
      ['codebiteurListeNoire', 'Codébiteur liste noire'],
    ];
    return (
      <InfoCard>
        {rows.map(([key, label]) => (
          <InfoRow key={key} label={label} value={displayVal(e[key])} />
        ))}
      </InfoCard>
    );
  };

  const renderIndDemandeur = () => {
    const dem = p.demandeur ?? {};
    return (
      <InfoCard>
        <InfoRow label="Prénom" value={displayVal(dem.prenom)} />
        <InfoRow label="Nom" value={displayVal(dem.nom)} />
        <InfoRow label="Post-Nom" value={displayVal(dem.postNom)} />
        <InfoRow label="Sexe" value={displayVal(dem.sexe)} />
        <InfoRow
          label="Date de naissance"
          value={displayVal(dem.dateNaissance)}
        />
        <InfoRow label="État civil" value={displayVal(dem.etatCivil)} />
        <InfoRow label="Type de pièce" value={displayVal(dem.typePiece)} />
        <InfoRow label="N° de pièce" value={displayVal(dem.numeroPiece)} />
        <InfoRow
          label="Adresse domicile"
          value={displayVal(dem.adresseDomicile)}
        />
        <InfoRow label="Téléphone" value={displayVal(dem.telephone)} />
        <InfoRow label="Email" value={displayVal(dem.email)} />
        {dem.etatCivil === 'Marie' ? (
          <>
            <InfoRow
              label="Conjoint (prénom et nom)"
              value={displayVal(dem.conjointNom)}
            />
            <InfoRow
              label="Date naissance conjoint"
              value={displayVal(dem.conjointDateNaissance)}
            />
          </>
        ) : null}
      </InfoCard>
    );
  };

  const renderIndBusiness = () => {
    const b = p.business ?? {};
    return (
      <InfoCard>
        <InfoRow label="Nom du business" value={displayVal(b.nomBusiness)} />
        <InfoRow
          label="Adresse physique"
          value={displayVal(b.adresseBusiness)}
        />
        <InfoRow
          label="Durée à cette adresse"
          value={displayVal(b.dureeAdresse)}
        />
        <InfoRow label="Type de business" value={displayVal(b.typeBusiness)} />
        <InfoRow
          label="Durée de ce type"
          value={displayVal(b.dureeTypeBusiness)}
        />
        <InfoRow label="Secteur" value={displayVal(b.secteurBusiness)} />
        <InfoRow
          label="Forme juridique"
          value={displayVal(b.formeJuridique)}
        />
      </InfoCard>
    );
  };

  const renderIndPret = () => {
    const pret = p.pret ?? {};
    return (
      <InfoCard>
        <InfoRow
          label="Montant désiré"
          value={formatMontantSouhaite(
            typeof pret.montantDesire === 'number' ? pret.montantDesire : null,
            pret.devise,
          )}
        />
        <InfoRow label="Devise" value={displayVal(pret.devise)} />
        <InfoRow label="Durée (mois)" value={displayVal(pret.dureeMois)} />
        <InfoRow
          label="Capacité mensuelle"
          value={displayVal(pret.capaciteMensuelle)}
        />
        <InfoRow
          label="But de l’investissement"
          value={displayVal(pret.butInvestissement)}
        />
        <InfoRow
          label="Commentaire sur le but"
          value={displayVal(pret.commentaireBut)}
        />
        <InfoRow
          label="Autre institution"
          value={displayVal(pret.pretAutreInstitution)}
        />
        {pret.pretAutreInstitution && pret.pretAutreInstitution !== 'Non' ? (
          <InfoRow
            label="Nom institution"
            value={displayVal(pret.autreInstitutionNom)}
          />
        ) : null}
        {(() => {
          // Core banking s'il connaît le client ; rien s'il n'a jamais emprunté.
          const pp = pretPrecedentDuPayload(p);
          if (pp.source === 'AUCUN') return null;
          if (pp.source === 'CBS') {
            return (
              <>
                <InfoRow
                  label="Montant prêt précédent"
                  value={formatMontantSouhaite(pp.pret.montant, pp.pret.devise)}
                />
                <InfoRow
                  label="Durée prêt précédent"
                  value={dureePretPrecedentLabel(pp.pret) || '—'}
                />
              </>
            );
          }
          return (
            <>
              <InfoRow
                label="Montant prêt précédent"
                value={displayVal(pret.montantPretPrecedent)}
              />
              <InfoRow
                label="Durée prêt précédent"
                value={displayVal(pret.dureePretPrecedent)}
              />
            </>
          );
        })()}
      </InfoCard>
    );
  };

  const renderDocs = () => (
    <InfoCard>
      {docRows.length === 0 ? (
        <Text style={styles.muted}>Aucune pièce attendue</Text>
      ) : (
        docRows.map((row) => (
          <Pressable
            key={row.id}
            style={({ pressed }) => [styles.docRow, pressed && appui.ligne]}
            accessibilityLabel={`${row.label} : ${row.received ? 'reçue' : 'manquante'}`}
            disabled={!row.received}
            onPress={() => {
              /* best-effort: auth download not wired on mobile yet */
            }}
          >
            <View
              style={[
                styles.docIcon,
                row.received ? styles.docIconOk : styles.docIconMiss,
              ]}
            >
              <Ionicons
                name={row.received ? 'document-text' : 'document-outline'}
                size={18}
                color={row.received ? c.successFg : c.inkMuted}
              />
            </View>
            <View style={styles.docBody}>
              <Text style={styles.docLabel} numberOfLines={2}>
                {row.label}
              </Text>
              <Text
                style={[
                  styles.docStatus,
                  row.received ? styles.docStatusOk : styles.docStatusMiss,
                ]}
              >
                {row.received ? 'Reçu' : 'Manquant'}
              </Text>
            </View>
            {row.received ? (
              <Ionicons
                name="chevron-forward"
                size={18}
                color={c.inkSubtle}
              />
            ) : null}
          </Pressable>
        ))
      )}
    </InfoCard>
  );

  let tabContent: React.ReactNode = null;
  switch (tab) {
    case 'recap':
      tabContent = renderRecap();
      break;
    case 'identite':
      tabContent = renderSalaireIdentite();
      break;
    case 'emploi':
      tabContent = renderSalaireEmploi();
      break;
    case 'demande':
      tabContent = renderReceptionDemande();
      break;
    case 'client':
      tabContent = renderIndClient();
      break;
    case 'elig':
      tabContent = renderIndElig();
      break;
    case 'demandeur':
      tabContent = renderIndDemandeur();
      break;
    case 'business':
      tabContent = renderIndBusiness();
      break;
    case 'pret':
      tabContent = renderIndPret();
      break;
    case 'docs':
      tabContent = renderDocs();
      break;
    default:
      tabContent = null;
  }

  return (
    <View style={styles.root}>
      <HomeHeader
        variant="detail"
        title="Dossier"
        onBack={onBack}
      />

      

      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          { paddingBottom: bottomInset + 16 },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={c.brandBlue}
            colors={[c.brandBlue]}
          />
        }
      >
        <View style={styles.hero}>
          <View style={styles.heroTop}>
            <Text style={styles.heroRef} numberOfLines={1}>
              {d.reference}
            </Text>
            <StatusBadge etat={d.etat} />
          </View>
          <Text style={styles.heroAmount} numberOfLines={1} adjustsFontSizeToFit>
            {montantSouhaite != null
              ? montantSouhaite.toLocaleString('fr-FR', { maximumFractionDigits: 0 })
              : montantLabel}
            {montantSouhaite != null && devise ? (
              <Text style={styles.heroDevise}> {devise}</Text>
            ) : null}
          </Text>
          <Text style={styles.heroName} numberOfLines={2}>
            {d.client.fullName}
          </Text>
          <Text style={styles.heroType} numberOfLines={1}>
            {produitLabel}
            {dureeLabel !== '—' ? ` · ${dureeLabel}` : ''}
          </Text>
          {salaireNet ? (
            <Text style={styles.heroSub}>Salaire net : {salaireNet}</Text>
          ) : null}
          {d.etat !== 'REJETE' ? (
            <View style={styles.heroCircuit}>
              <CircuitTrack
                etat={d.etat}
                titulaire={etapeDeEtat(d.etat) === 'AGENT' ? d.agent?.displayName : null}
              />
            </View>
          ) : null}
        </View>

        {error ? <Text style={styles.errorText}>{error}</Text> : null}

        <View style={styles.tabsWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabsRow}
          accessibilityRole="tablist"
        >
          {tabs.map((t) => {
            const active = tab === t.key;
            return (
              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                key={t.key}
                style={({ pressed }) => [[styles.tabChip, active && styles.tabChipActive], pressed && appui.bouton]}
                onPress={() => setTab(t.key)}
              >
                <Text
                  style={[
                    styles.tabChipText,
                    active && styles.tabChipTextActive,
                  ]}
                >
                  {t.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
        {tabContent}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: c.surfacePage },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: space[6],
  },
  tabsWrap: {
    marginHorizontal: -space[4],
    marginBottom: space[4],
    borderBottomWidth: 1,
    borderBottomColor: c.borderSubtle,
  },
  tabsRow: {
    paddingHorizontal: space[4],
    gap: space[5],
  },
  tabChip: {
    minHeight: size.touchMin,
    justifyContent: 'center',
    borderBottomWidth: size.markerWeight,
    borderBottomColor: 'transparent',
  },
  tabChipActive: {
    borderBottomColor: c.markerOnLight,
  },
  tabChipText: {
    ...type.body,
    color: c.inkMuted,
  },
  tabChipTextActive: {
    color: c.ink,
    fontFamily: type.bodyStrong.fontFamily,
  },
  scroll: {
    paddingHorizontal: space[4],
  },
  hero: {
    marginHorizontal: -space[4],
    paddingHorizontal: space[4],
    paddingTop: space[5],
    paddingBottom: space[5],
    marginBottom: space[2],
    backgroundColor: c.surface,
    borderBottomWidth: 1,
    borderBottomColor: c.borderSubtle,
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space[3],
    marginBottom: space[3],
  },
  heroRef: { ...type.ref, color: c.inkMuted, flexShrink: 1 },
  heroAmount: { ...type.numDisplay, color: c.ink },
  heroDevise: { ...type.subtitle, color: c.inkMuted, letterSpacing: 0 },
  heroName: { ...type.subtitle, color: c.ink, marginTop: space[2] },
  heroType: { ...type.small, color: c.inkMuted, marginTop: 2 },
  heroSub: { ...type.small, color: c.inkMuted, marginTop: 2 },
  heroCircuit: {
    marginTop: space[5],
    paddingTop: space[4],
    borderTopWidth: 1,
    borderTopColor: c.borderSubtle,
  },
  infoCard: {
    backgroundColor: c.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: c.borderSubtle,
    paddingHorizontal: space[4],
    paddingVertical: space[1],
    marginBottom: space[3],
  },
  infoCardTitle: {
    ...type.overline,
    color: c.inkMuted,
    paddingTop: space[4],
    paddingBottom: space[1],
  },
  infoRow: {
    paddingVertical: space[3],
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.borderSubtle,
  },
  infoLabel: {
    ...type.small,
    color: c.inkMuted,
    marginBottom: 2,
  },
  infoValue: {
    ...type.body,
    color: c.ink,
    fontVariant: ['tabular-nums'],
  },
  muted: {
    ...type.body,
    color: c.inkMuted,
    paddingVertical: space[3],
  },
  historyItem: {
    paddingVertical: space[3],
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.borderSubtle,
  },
  historyTitle: {
    ...type.bodyStrong,
    color: c.ink,
  },
  historyComment: {
    ...type.body,
    color: c.inkMuted,
    marginTop: space[1],
  },
  historyDate: {
    ...type.caption,
    fontFamily: type.small.fontFamily,
    color: c.inkSubtle,
    marginTop: space[1],
    fontVariant: ['tabular-nums'],
  },
  docRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: space[3],
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.borderSubtle,
    gap: space[3],
  },
  docIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  docIconOk: { backgroundColor: c.successBg },
  docIconMiss: { backgroundColor: c.surfaceSunken },
  docBody: { flex: 1 },
  docLabel: {
    ...type.body,
    color: c.ink,
  },
  docStatus: {
    ...type.small,
    marginTop: 2,
  },
  docStatusOk: { color: c.successFg },
  docStatusMiss: { color: c.inkMuted },
  errorText: {
    ...type.body,
    color: c.dangerFg,
    marginVertical: space[2],
  },
  link: {
    ...type.bodyStrong,
    color: c.brandBlue,
    marginTop: space[3],
  },
});
