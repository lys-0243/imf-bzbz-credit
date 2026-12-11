import React from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { isNonLue, type Alerte } from '../alertes';
import { TAB_BAR_BASE_HEIGHT } from '../components/BottomTabBar';
import { Chargement, ErreurAvecReessai } from '../components/Feedback';
import { StatusBadge } from '../components/Status';
import { c, radius, space, type } from '../theme';

type Props = {
  alertes: Alerte[];
  /** Alertes plus récentes que cette date : surlignées comme nouvelles. */
  nouvellesApres: string | null;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  onRefresh: () => void;
  onOpen: (dossierId: string) => void;
  bottomInset?: number;
};

function formatQuand(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const minutes = Math.round((Date.now() - d.getTime()) / 60000);
  if (minutes < 1) return "À l'instant";
  if (minutes < 60) return `Il y a ${minutes} min`;
  const heures = Math.round(minutes / 60);
  if (heures < 24) return `Il y a ${heures} h`;
  return d.toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function AlertsTab({
  alertes,
  nouvellesApres,
  loading,
  refreshing,
  error,
  onRefresh,
  onOpen,
  bottomInset = 0,
}: Props) {
  if (loading && alertes.length === 0) {
    return (
      <View style={styles.root}>
        <Chargement busy />
      </View>
    );
  }

  return (
    <View style={styles.root}>
      {error ? (
        <View style={{ paddingTop: space[4] }}>
          <ErreurAvecReessai message={error} onRetry={onRefresh} retrying={refreshing} />
        </View>
      ) : null}
      <FlatList
        data={alertes}
        keyExtractor={(a) => a.id}
        contentContainerStyle={{
          paddingTop: space[4],
          paddingHorizontal: space[4],
          paddingBottom: TAB_BAR_BASE_HEIGHT + bottomInset + space[6],
          flexGrow: 1,
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={c.brandBlue}
            colors={[c.brandBlue]}
          />
        }
        renderItem={({ item }) => {
          const nouvelle = isNonLue(item, nouvellesApres);
          return (
            <Pressable
              style={({ pressed }) => [
                styles.card,
                nouvelle && styles.cardNew,
                pressed && styles.cardPressed,
              ]}
              onPress={() => onOpen(item.dossier.id)}
              accessibilityRole="button"
              accessibilityLabel={`${nouvelle ? 'Nouvelle alerte. ' : ''}Dossier ${item.dossier.reference}, ${item.dossier.clientName}${item.comment ? `, motif : ${item.comment}` : ''}`}
            >
              <View style={styles.body}>
                <View style={styles.topRow}>
                  <Text style={styles.client} numberOfLines={1}>
                    {item.dossier.clientName}
                  </Text>
                  {nouvelle ? <Text style={styles.newLabel}>Nouveau</Text> : null}
                </View>
                <View style={styles.badgeRow}>
                  <StatusBadge etat={item.toEtat} />
                </View>
                {item.comment ? (
                  <Text style={styles.comment} numberOfLines={3}>
                    « {item.comment} »
                  </Text>
                ) : null}
                <Text style={styles.meta} numberOfLines={1}>
                  <Text style={styles.ref}>{item.dossier.reference}</Text>
                  {item.actor ? ` · ${item.actor.displayName}` : ''}
                  {' · '}
                  {formatQuand(item.createdAt)}
                </Text>
              </View>
            </Pressable>
          );
        }}
        ListEmptyComponent={
          !error ? (
            <View style={styles.empty}>
              <Ionicons name="notifications-outline" size={40} color={c.borderControl} />
              <Text style={styles.title}>Aucune alerte</Text>
              <Text style={styles.sub}>
                Les changements d'étape de vos dossiers des 30 derniers jours
                apparaîtront ici.
              </Text>
            </View>
          ) : null
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: c.surfacePage },
  card: {
    flexDirection: 'row',
    gap: space[3],
    backgroundColor: c.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: c.borderSubtle,
    padding: space[4],
    marginBottom: space[3],
  },
  cardNew: { borderColor: c.brandBlue },
  cardPressed: { backgroundColor: c.surfaceSelected },
  body: { flex: 1, gap: space[1] },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  client: { ...type.bodyStrong, color: c.ink, flex: 1 },
  newLabel: { ...type.caption, color: c.brandBlue, fontFamily: type.bodyStrong.fontFamily },
  badgeRow: { flexDirection: 'row' },
  comment: { ...type.body, color: c.ink },
  meta: { ...type.small, color: c.inkMuted },
  ref: { ...type.ref, color: c.inkMuted },
  empty: { alignItems: 'center', paddingTop: space[12], paddingHorizontal: space[6], gap: space[2] },
  title: { ...type.subtitle, color: c.ink },
  sub: { ...type.body, color: c.inkMuted, textAlign: 'center' },
});
