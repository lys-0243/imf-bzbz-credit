import React, { useCallback, useEffect, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  montantSouhaiteFromPayload,
  type DossierEtat,
  type ProduitCreditDto,
} from '@imf/shared';
import { api } from '../api';
import { TAB_BAR_BASE_HEIGHT } from '../components/BottomTabBar';
import { Chargement, ErreurAvecReessai } from '../components/Feedback';
import { CircuitTicks, StatusBadge } from '../components/Status';
import { c, radius, space, type } from '../theme';

type DossierRow = {
  id: string;
  reference: string;
  type?: string;
  produit?: ProduitCreditDto | null;
  etat: DossierEtat;
  editable: boolean;
  updatedAt: string;
  payload?: Record<string, unknown> | null;
  client: { fullName: string; phone: string };
};

type Props = {
  onOpen: (id: string) => void;
  q: string;
  searchKey: number;
  bottomInset?: number;
  /** Remonte le nombre de dossiers listés (titre de l'accueil). */
  onCount?: (n: number) => void;
};

const TYPE_LABELS: Record<string, string> = {
  DARE_DARE: 'Crédit Dare-Dare',
  INDIVIDUEL: 'Crédit Individuel',
  SALAIRE: 'Crédit Salaire',
  AGR: 'Crédit AGR',
};

function formatUpdatedAt(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const jours = Math.floor((Date.now() - d.getTime()) / 86_400_000);
  if (jours <= 0) return "aujourd'hui";
  if (jours === 1) return 'hier';
  if (jours < 7) return `il y a ${jours} j`;
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}

function formatMontant(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return '—';
  return n.toLocaleString('fr-FR', { maximumFractionDigits: 0 });
}

export function SearchScreen({
  onOpen,
  q,
  searchKey,
  bottomInset = 0,
  onCount,
}: Props) {
  const [rows, setRows] = useState<DossierRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (term: string, mode: 'initial' | 'refresh') => {
    if (mode === 'refresh') setRefreshing(true);
    else setBusy(true);
    setError(null);
    try {
      const data = await api<DossierRow[]>(
        `/dossiers${term.trim() ? `?q=${encodeURIComponent(term.trim())}` : ''}`,
      );
      setRows(data);
      onCount?.(data.length);
    } catch (e: any) {
      setError(e.message || 'Recherche impossible. Réessayez.');
    } finally {
      if (mode === 'refresh') setRefreshing(false);
      else setBusy(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onCount est un setter stable
  }, []);

  useEffect(() => {
    load(q, 'initial');
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional: reload on searchKey / initial
  }, [searchKey]);

  return (
    <View style={styles.root}>
      <View style={styles.sectionHead}>
        <Text style={styles.sectionTitle}>Dossiers récents</Text>
        <Text style={styles.count}>
          {busy ? '…' : `${rows.length} résultat${rows.length === 1 ? '' : 's'}`}
        </Text>
      </View>
      {error ? (
        <ErreurAvecReessai
          message={error}
          retrying={busy || refreshing}
          onRetry={() => load(q, 'initial')}
        />
      ) : null}
      <Chargement busy={busy && rows.length === 0} />
      <View style={styles.listWrap}>
        <FlatList
          data={rows}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{
            paddingBottom: TAB_BAR_BASE_HEIGHT + bottomInset + 24,
            paddingHorizontal: space[4],
            flexGrow: 1,
          }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => load(q, 'refresh')}
              tintColor={c.brandBlue}
              colors={[c.brandBlue]}
            />
          }
          renderItem={({ item }) => {
            const { montantSouhaite, devise } = montantSouhaiteFromPayload(
              item.payload as Record<string, any> | null | undefined,
            );
            const produitLabel =
              item.produit?.label ||
              TYPE_LABELS[item.type || ''] ||
              item.type ||
              '—';
            return (
              <Pressable
                style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
                onPress={() => onOpen(item.id)}
                accessibilityRole="button"
                accessibilityLabel={`Dossier ${item.reference}, ${item.client.fullName}`}
              >
                <View style={styles.cardTop}>
                  <Text style={styles.ref} numberOfLines={1}>
                    {item.reference}
                  </Text>
                  <StatusBadge etat={item.etat} />
                </View>

                <Text style={styles.amount} numberOfLines={1}>
                  {formatMontant(montantSouhaite)}
                  {devise ? <Text style={styles.devise}> {devise}</Text> : null}
                </Text>
                <Text style={styles.clientName} numberOfLines={2}>
                  {item.client.fullName}
                </Text>
                <Text style={styles.meta} numberOfLines={1}>
                  {produitLabel}
                </Text>

                <View style={styles.cardFoot}>
                  <View style={styles.ticksWrap}>
                    <CircuitTicks etat={item.etat} />
                  </View>
                  <Text style={styles.since}>{formatUpdatedAt(item.updatedAt)}</Text>
                </View>
              </Pressable>
            );
          }}
          ListEmptyComponent={
            !busy && !error ? (
              <Text style={styles.empty}>
                {q.trim()
                  ? 'Aucun dossier ne correspond à cette recherche.'
                  : 'Aucun dossier pour le moment. Touchez « + » pour enregistrer une demande.'}
              </Text>
            ) : null
          }
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: c.surfacePage, paddingTop: space[5] },
  listWrap: { flex: 1 },
  sectionHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    paddingHorizontal: space[4],
    marginBottom: space[3],
  },
  sectionTitle: { ...type.overline, color: c.inkMuted },
  count: { ...type.small, color: c.inkSubtle, fontVariant: ['tabular-nums'] },
  card: {
    backgroundColor: c.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: c.borderSubtle,
    padding: space[4],
    marginBottom: space[3],
  },
  cardPressed: { backgroundColor: c.surfaceSelected },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space[3],
    marginBottom: space[3],
  },
  ref: { ...type.ref, color: c.inkMuted, flexShrink: 1 },
  amount: { ...type.numLg, color: c.ink },
  devise: { ...type.smallStrong, color: c.inkMuted, letterSpacing: 0 },
  clientName: { ...type.bodyStrong, color: c.ink, marginTop: space[1] },
  meta: { ...type.small, color: c.inkMuted },
  cardFoot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    marginTop: space[4],
  },
  ticksWrap: { flex: 1 },
  since: { ...type.caption, color: c.inkSubtle },
  empty: {
    ...type.body,
    textAlign: 'center',
    color: c.inkMuted,
    marginTop: space[8],
    paddingHorizontal: space[6],
  },
  error: {
    ...type.small,
    color: c.dangerFg,
    marginBottom: space[2],
    marginHorizontal: space[4],
  },
});
