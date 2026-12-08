import React from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, fonts } from '@imf/assets';
import { DOSSIER_ETAT_LABELS, type DossierEtat } from '@imf/shared';
import { isNonLue, type Alerte } from '../alertes';
import { TAB_BAR_BASE_HEIGHT } from '../components/BottomTabBar';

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

const RETOURS: DossierEtat[] = ['RETOUR_AGENT', 'RETOUR_ANALYSTE'];

function iconFor(etat: DossierEtat): {
  name: keyof typeof Ionicons.glyphMap;
  color: string;
  bg: string;
} {
  if (etat === 'A_DECAISSER') {
    return {
      name: 'checkmark-circle',
      color: colors.secondary.green,
      bg: 'rgba(42, 178, 75, 0.14)',
    };
  }
  if (etat === 'REJETE') {
    return {
      name: 'close-circle',
      color: colors.primary.red,
      bg: 'rgba(154, 28, 32, 0.12)',
    };
  }
  if (RETOURS.includes(etat)) {
    return {
      name: 'return-down-back',
      color: '#b26a00',
      bg: 'rgba(230, 140, 0, 0.14)',
    };
  }
  return {
    name: 'swap-horizontal',
    color: colors.primary.blue,
    bg: 'rgba(40, 64, 128, 0.12)',
  };
}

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
        <ActivityIndicator style={{ marginTop: 32 }} color={colors.primary.blue} />
      </View>
    );
  }

  return (
    <View style={styles.root}>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <FlatList
        data={alertes}
        keyExtractor={(a) => a.id}
        contentContainerStyle={{
          paddingTop: 16,
          paddingHorizontal: 16,
          paddingBottom: TAB_BAR_BASE_HEIGHT + bottomInset + 24,
          flexGrow: 1,
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary.blue}
            colors={[colors.primary.blue]}
          />
        }
        renderItem={({ item }) => {
          const icon = iconFor(item.toEtat);
          const nouvelle = isNonLue(item, nouvellesApres);
          return (
            <Pressable
              style={[styles.card, nouvelle && styles.cardNew]}
              onPress={() => onOpen(item.dossier.id)}
            >
              <View style={[styles.icon, { backgroundColor: icon.bg }]}>
                <Ionicons name={icon.name} size={20} color={icon.color} />
              </View>
              <View style={styles.body}>
                <View style={styles.topRow}>
                  <Text style={styles.client} numberOfLines={1}>
                    {item.dossier.clientName}
                  </Text>
                  {nouvelle ? <View style={styles.newDot} /> : null}
                </View>
                <Text style={styles.etat}>
                  {DOSSIER_ETAT_LABELS[item.toEtat] || item.toEtat}
                </Text>
                {item.comment ? (
                  <Text style={styles.comment} numberOfLines={3}>
                    « {item.comment} »
                  </Text>
                ) : null}
                <Text style={styles.meta} numberOfLines={1}>
                  {item.dossier.reference}
                  {item.actor ? ` · ${item.actor.displayName}` : ''}
                  {' · '}
                  {formatQuand(item.createdAt)}
                </Text>
              </View>
            </Pressable>
          );
        }}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Ionicons
              name="notifications-outline"
              size={48}
              color={colors.neutral.border}
            />
            <Text style={styles.title}>Aucune notification</Text>
            <Text style={styles.sub}>
              Les changements d'étape de vos dossiers des 30 derniers jours
              apparaîtront ici.
            </Text>
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.neutral.background,
  },
  card: {
    flexDirection: 'row',
    gap: 12,
    backgroundColor: colors.neutral.surface,
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  cardNew: {
    borderColor: 'rgba(40, 64, 128, 0.25)',
  },
  icon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { flex: 1, gap: 3 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  client: {
    flex: 1,
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.neutral.text,
  },
  newDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.primary.red,
  },
  etat: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.primary.blue,
  },
  comment: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.neutral.text,
    marginTop: 2,
  },
  meta: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.neutral.textMuted,
    marginTop: 2,
  },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingBottom: 48,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 17,
    color: colors.neutral.text,
    marginTop: 8,
  },
  sub: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.neutral.textMuted,
    textAlign: 'center',
    maxWidth: 260,
  },
  error: {
    color: colors.primary.red,
    marginTop: 12,
    marginHorizontal: 16,
    fontFamily: fonts.regular,
  },
});
