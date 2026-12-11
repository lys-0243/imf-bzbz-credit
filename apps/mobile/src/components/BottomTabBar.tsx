import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { c, radius, shadowFab, size, space, type } from '../theme';

export type HomeTab = 'home' | 'dossiers' | 'alertes' | 'profil';

type TabDef = {
  id: HomeTab;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  iconActive: keyof typeof Ionicons.glyphMap;
};

const TABS: TabDef[] = [
  { id: 'home', label: 'Accueil', icon: 'home-outline', iconActive: 'home' },
  { id: 'dossiers', label: 'Dossiers', icon: 'folder-outline', iconActive: 'folder' },
  {
    id: 'alertes',
    label: 'Alertes',
    icon: 'notifications-outline',
    iconActive: 'notifications',
  },
  { id: 'profil', label: 'Profil', icon: 'person-outline', iconActive: 'person' },
];

type Props = {
  active: HomeTab;
  onChange: (tab: HomeTab) => void;
  onNouveau: () => void;
  /** Alertes non lues : compteur jaune sur l'onglet Alertes. */
  unreadCount?: number;
};

/**
 * Hauteur réservée en bas des listes (hors zone sûre) : barre ancrée (64)
 * et marge pour le bouton « + » qui la surplombe.
 */
export const TAB_BAR_BASE_HEIGHT = 80;

/** Barre d'onglets ancrée bleu nuit, trait jaune sur l'onglet actif, bouton « + » bleu. */
export function BottomTabBar({ active, onChange, onNouveau, unreadCount = 0 }: Props) {
  const insets = useSafeAreaInsets();

  return (
    <View style={styles.wrap} pointerEvents="box-none">
      <Pressable
        onPress={onNouveau}
        accessibilityRole="button"
        accessibilityLabel="Nouvelle demande"
        style={({ pressed }) => [
          styles.fab,
          { bottom: size.tabbar + insets.bottom + space[4] },
          pressed && styles.fabPressed,
        ]}
      >
        <Ionicons name="add" size={28} color={c.inkOnBrand} />
      </Pressable>

      <View style={[styles.bar, { paddingBottom: insets.bottom }]} accessibilityRole="tablist">
        {TABS.map((tab) => {
          const isActive = active === tab.id;
          const count = tab.id === 'alertes' ? unreadCount : 0;
          return (
            <Pressable
              key={tab.id}
              style={({ pressed }) => [styles.item, pressed && styles.itemPressed]}
              onPress={() => onChange(tab.id)}
              accessibilityRole="tab"
              accessibilityState={{ selected: isActive }}
              accessibilityLabel={
                count > 0 ? `${tab.label}, ${count} non lue${count > 1 ? 's' : ''}` : tab.label
              }
            >
              {isActive ? <View style={styles.marker} /> : null}
              <View>
                <Ionicons
                  name={isActive ? tab.iconActive : tab.icon}
                  size={22}
                  color={isActive ? c.inkOnBrand : c.inkOnHeader}
                />
                {count > 0 ? (
                  <View style={styles.count}>
                    <Text style={styles.countText} maxFontSizeMultiplier={1.2}>{count > 9 ? '9+' : count}</Text>
                  </View>
                ) : null}
              </View>
              <Text
                style={[styles.label, isActive && styles.labelActive]}
                numberOfLines={1}
                maxFontSizeMultiplier={1.3}
              >
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  bar: {
    flexDirection: 'row',
    backgroundColor: c.brandBlueDeep,
  },
  item: {
    flex: 1,
    minHeight: size.tabbar,
    paddingVertical: space[1],
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  itemPressed: { backgroundColor: c.brandBlueDarkest },
  marker: {
    position: 'absolute',
    top: 0,
    width: 32,
    height: size.markerWeight,
    backgroundColor: c.marker,
  },
  label: { ...type.caption, color: c.inkOnHeader },
  labelActive: { color: c.inkOnBrand, fontFamily: type.bodyStrong.fontFamily },
  count: {
    position: 'absolute',
    top: -4,
    right: -10,
    minWidth: 18,
    minHeight: 18,
    paddingHorizontal: 3,
    borderRadius: radius.xs,
    backgroundColor: c.marker,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countText: { fontFamily: type.title.fontFamily, fontSize: 12, lineHeight: 14, color: c.brandBlueDarkest },
  fab: {
    position: 'absolute',
    right: space[4],
    width: size.fab,
    height: size.fab,
    borderRadius: radius.md,
    backgroundColor: c.brandBlue,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadowFab,
  },
  fabPressed: { backgroundColor: c.brandBlueDeep, transform: [{ scale: 0.97 }] },
});
