import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { c, radius, size, space, type } from '../theme';
import type { DossierEtat } from '@imf/shared';
import { api } from '../api';
import { useAuth } from '../auth';
import { confirmAction, showInfo } from '../dialog';
import { TAB_BAR_BASE_HEIGHT } from '../components/BottomTabBar';
import { UserAvatar } from '../components/UserAvatar';
import { webSheet } from '../webLayout';

const APP_VERSION = '1.0.0';

const ROLE_LABELS: Record<string, string> = {
  RECEPTION: 'Réception',
  AGENT: 'Agent',
  ANALYSTE: 'Analyste',
  ADMIN: 'Admin',
};

const TERMINAL_ETATS: DossierEtat[] = ['A_DECAISSER', 'REJETE'];

type DossierRow = { id: string; etat: DossierEtat };

type Props = {
  onNavigate?: (tab: 'dossiers' | 'alertes') => void;
};

type MenuItem = {
  key: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  destructive?: boolean;
  onPress: () => void;
};

export function ProfileTab({ onNavigate }: Props) {
  const { user, logout } = useAuth();
  const insets = useSafeAreaInsets();
  const [infoOpen, setInfoOpen] = useState(false);
  const [total, setTotal] = useState<number | null>(null);
  const [enCours, setEnCours] = useState<number | null>(null);
  const [statsBusy, setStatsBusy] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setStatsBusy(true);
      try {
        const rows = await api<DossierRow[]>('/dossiers');
        if (cancelled) return;
        setTotal(rows.length);
        setEnCours(
          rows.filter((r) => !TERMINAL_ETATS.includes(r.etat)).length,
        );
      } catch {
        if (!cancelled) {
          setTotal(null);
          setEnCours(null);
        }
      } finally {
        if (!cancelled) setStatsBusy(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!user) return null;

  const roleLabel = ROLE_LABELS[user.role] || user.role;
  const bottomPad = TAB_BAR_BASE_HEIGHT + Math.max(insets.bottom, 12) + 24;

  const openInfo = () => setInfoOpen(true);

  const generalItems: MenuItem[] = [
    {
      key: 'info',
      label: 'Mes informations',
      icon: 'person-outline',
      onPress: openInfo,
    },
    {
      key: 'dossiers',
      label: 'Mes dossiers',
      icon: 'folder-outline',
      onPress: () => onNavigate?.('dossiers'),
    },
    {
      key: 'alertes',
      label: 'Alertes',
      icon: 'notifications-outline',
      onPress: () => onNavigate?.('alertes'),
    },
  ];

  const supportItems: MenuItem[] = [
    {
      key: 'aide',
      label: 'Aide',
      icon: 'help-circle-outline',
      onPress: () =>
        showInfo(
          'Aide',
          'Pour toute assistance, contactez le support IMF via votre responsable d’agence.',
        ),
    },
    {
      key: 'about',
      label: 'À propos',
      icon: 'information-circle-outline',
      onPress: () =>
        showInfo('À propos', `Application mobile IMF\nVersion ${APP_VERSION}`),
    },
    {
      key: 'logout',
      label: 'Déconnexion',
      icon: 'log-out-outline',
      destructive: true,
      onPress: () => {
        confirmAction(
          'Déconnexion',
          'Voulez-vous vous déconnecter ?',
          'Déconnexion',
          () => logout(),
        );
      },
    },
  ];

  return (
    <View style={styles.root}>
      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: bottomPad }]}
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${user.displayName}, ${roleLabel}. Voir mes informations`}
          style={({ pressed }) => [styles.identity, pressed && styles.pressed]}
          onPress={openInfo}
        >
          <UserAvatar name={user.displayName} size={56} />
          <View style={styles.identityText}>
            <Text style={styles.name} numberOfLines={2}>
              {user.displayName}
            </Text>
            <Text style={styles.roleLine} numberOfLines={1}>
              {roleLabel}
              {user.zone?.name ? ` · ${user.zone.name}` : ''}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={c.inkSubtle} />
        </Pressable>

        <View style={styles.stats} accessibilityRole="summary">
          <Stat value={statsBusy ? null : total} label="dossiers enregistrés" />
          <View style={styles.statDivider} />
          <Stat value={statsBusy ? null : enCours} label="en cours de traitement" />
        </View>

        <MenuSection title="Général" items={generalItems} />
        <MenuSection title="Assistance" items={supportItems} />
      </ScrollView>

      <Modal
        visible={infoOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setInfoOpen(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setInfoOpen(false)}
          accessibilityRole="button"
          accessibilityLabel="Fermer"
        >
          <Pressable style={[styles.modalSheet, webSheet]} onPress={(e) => e.stopPropagation()}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle} accessibilityRole="header">
              Mes informations
            </Text>
            <InfoRow label="Nom" value={user.displayName} />
            <InfoRow label="E-mail" value={user.email} />
            <InfoRow label="Rôle" value={roleLabel} />
            <InfoRow
              label="Zone"
              value={user.zone?.name || (user.zoneId ? user.zoneId : '—')}
            />
            <Pressable
              accessibilityRole="button"
              style={({ pressed }) => [styles.modalClose, pressed && styles.pressed]}
              onPress={() => setInfoOpen(false)}
            >
              <Text style={styles.modalCloseText}>Fermer</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

/** Chiffre de registre : grand, tabulaire, sans carte. */
function Stat({ value, label }: { value: number | null | undefined; label: string }) {
  return (
    <View style={styles.stat}>
      {value === null ? (
        <ActivityIndicator size="small" color={c.brandBlue} style={styles.statSpinner} />
      ) : (
        <Text style={styles.statValue}>{value ?? '—'}</Text>
      )}
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function MenuSection({ title, items }: { title: string; items: MenuItem[] }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle} accessibilityRole="header">
        {title}
      </Text>
      <View style={styles.list}>
        {items.map((item, i) => (
          <Pressable
            accessibilityRole="button"
            key={item.key}
            style={({ pressed }) => [
              styles.row,
              i < items.length - 1 && styles.rowBorder,
              pressed && styles.pressed,
            ]}
            onPress={item.onPress}
          >
            <Ionicons
              name={item.icon}
              size={22}
              color={item.destructive ? c.dangerFg : c.brandBlue}
            />
            <Text style={[styles.rowLabel, item.destructive && styles.rowLabelDanger]}>
              {item.label}
            </Text>
            {!item.destructive ? (
              <Ionicons name="chevron-forward" size={18} color={c.inkSubtle} />
            ) : null}
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: c.surfacePage },
  scroll: { paddingTop: space[4] },
  pressed: { backgroundColor: c.surfaceSelected },
  identity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[4],
    minHeight: 88,
    paddingHorizontal: space[4],
    paddingVertical: space[4],
    backgroundColor: c.surface,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: c.borderSubtle,
  },
  identityText: { flex: 1, gap: 2 },
  name: { ...type.subtitle, color: c.ink },
  roleLine: { ...type.small, color: c.inkMuted },
  stats: {
    flexDirection: 'row',
    marginTop: space[4],
    paddingHorizontal: space[4],
    paddingVertical: space[4],
    backgroundColor: c.surface,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: c.borderSubtle,
  },
  stat: { flex: 1, gap: space[1] },
  statSpinner: { alignSelf: 'flex-start', height: 28 },
  statValue: { ...type.numLg, color: c.ink },
  statLabel: { ...type.small, color: c.inkMuted },
  statDivider: { width: 1, backgroundColor: c.borderSubtle, marginHorizontal: space[4] },
  section: { marginTop: space[6] },
  sectionTitle: {
    ...type.overline,
    color: c.inkMuted,
    paddingHorizontal: space[4],
    marginBottom: space[2],
  },
  list: {
    backgroundColor: c.surface,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: c.borderSubtle,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[4],
    minHeight: size.touchMin + 8,
    paddingHorizontal: space[4],
  },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: c.borderSubtle },
  rowLabel: { ...type.body, color: c.ink, flex: 1 },
  rowLabelDanger: { color: c.dangerFg },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(17, 24, 48, 0.55)',
  },
  modalSheet: {
    backgroundColor: c.surface,
    borderTopLeftRadius: radius.md,
    borderTopRightRadius: radius.md,
    paddingHorizontal: space[6],
    paddingTop: space[3],
    paddingBottom: space[8],
  },
  modalHandle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: radius.xs,
    backgroundColor: c.borderControl,
    marginBottom: space[4],
  },
  modalTitle: { ...type.section, color: c.ink, marginBottom: space[4] },
  infoRow: {
    paddingVertical: space[3],
    borderBottomWidth: 1,
    borderBottomColor: c.borderSubtle,
    gap: 2,
  },
  infoLabel: { ...type.overline, color: c.inkMuted },
  infoValue: { ...type.body, color: c.ink },
  modalClose: {
    marginTop: space[6],
    minHeight: size.touchMin,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: c.borderControl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCloseText: { ...type.bodyStrong, color: c.brandBlue },
});
