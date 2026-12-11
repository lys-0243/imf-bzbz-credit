import React from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { c, radius, size, space, type } from '../theme';
import { SidebarGradient } from './SidebarGradient';
import { UserAvatar } from './UserAvatar';
import { appui } from '../motion';

type Props = {
  displayName?: string;
  /** Full home header with hero + search; compact otherwise; detail = back + title */
  variant?: 'home' | 'compact' | 'detail';
  title?: string;
  /** Show search row (home always; also on compact when true, e.g. Dossiers) */
  showSearch?: boolean;
  searchQuery?: string;
  onChangeSearch?: (q: string) => void;
  onSubmitSearch?: () => void;
  onBellPress?: () => void;
  /** Nombre d'alertes non lues (pastille sur la cloche). */
  unreadCount?: number;
  /** Nombre de dossiers listés : titre-fait de l'accueil. */
  dossierCount?: number | null;
  /** Compact header trailing action (default bell) */
  trailing?: 'bell' | 'close';
  onClose?: () => void;
  onBack?: () => void;
};

export function HomeHeader({
  displayName = '',
  variant = 'home',
  title,
  showSearch = false,
  searchQuery = '',
  onChangeSearch,
  onSubmitSearch,
  onBellPress,
  unreadCount = 0,
  dossierCount = null,
  trailing = 'bell',
  onClose,
  onBack,
}: Props) {
  const insets = useSafeAreaInsets();
  const firstName = displayName.trim().split(/\s+/)[0] || 'Utilisateur';
  const today = new Date().toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  const withSearch = variant === 'home' || showSearch;

  if (variant === 'detail') {
    return (
      <SidebarGradient
        style={[
          styles.wrap,
          styles.wrapCompact,
          { paddingTop: insets.top + 10 },
        ]}
      >
        <View style={styles.detailRow}>
          <Pressable accessibilityRole="button"
            style={({ pressed }) => [styles.bellBtn, pressed && appui.bouton]}
            onPress={onBack}
            accessibilityLabel="Retour"
          >
            <Ionicons name="chevron-back" size={22} color={c.inkOnBrand} />
          </Pressable>
          <Text style={styles.detailTitle} numberOfLines={1}>
            {title || ''}
          </Text>
          <View style={styles.detailSpacer} />
        </View>
      </SidebarGradient>
    );
  }

  return (
    <SidebarGradient
      style={[
        styles.wrap,
        variant === 'home' || withSearch ? styles.wrapHome : styles.wrapCompact,
        {
          paddingTop:
            insets.top + (variant === 'home' || withSearch ? 8 : 10),
        },
      ]}
    >
      <View style={styles.topRow}>
        <View style={styles.identity}>
          {variant === 'home' ? (
            <UserAvatar name={displayName} size={32} />
          ) : null}
          <View style={styles.greetingCol}>
            {variant === 'home' ? (
              <Text style={styles.who} numberOfLines={1}>
                {displayName || firstName}
              </Text>
            ) : (
              <Text style={styles.greeting} numberOfLines={1}>
                {title || firstName}
              </Text>
            )}
          </View>
        </View>
        {trailing === 'close' ? (
          <Pressable accessibilityRole="button"
            style={({ pressed }) => [styles.bellBtn, pressed && appui.bouton]}
            onPress={onClose}
            accessibilityLabel="Annuler"
          >
            <Ionicons name="close" size={22} color={c.inkOnBrand} />
          </Pressable>
        ) : (
          <Pressable accessibilityRole="button"
            style={({ pressed }) => [styles.bellBtn, pressed && appui.bouton]}
            onPress={onBellPress}
            accessibilityLabel={
              unreadCount > 0
                ? `Notifications, ${unreadCount} non lue${unreadCount > 1 ? 's' : ''}`
                : 'Notifications'
            }
          >
            <Ionicons name="notifications-outline" size={22} color={c.inkOnBrand} />
            {unreadCount > 0 ? (
              <View style={styles.badge}>
                <Text style={styles.badgeText} maxFontSizeMultiplier={1.2}>
                  {unreadCount > 9 ? '9+' : unreadCount}
                </Text>
              </View>
            ) : null}
          </Pressable>
        )}
      </View>

      {variant === 'home' ? (
        <View>
          <Text style={styles.hero} numberOfLines={2} accessibilityRole="header">
            {dossierCount == null ? (
              'Vos dossiers'
            ) : (
              <>
                <Text style={styles.heroNum}>{dossierCount}</Text>
                {dossierCount > 1 ? ' dossiers' : ' dossier'}
              </>
            )}
          </Text>
          <Text style={styles.dateLine}>{today.charAt(0).toUpperCase() + today.slice(1)}</Text>
        </View>
      ) : null}

      {withSearch ? (
        <View style={styles.searchRow}>
          <Ionicons
            name="search"
            size={18}
            color={c.inkSubtle}
            style={styles.searchIcon}
          />
          <TextInput
            style={styles.searchInput}
            placeholder="Nom, téléphone, n° de dossier"
            placeholderTextColor={c.inkSubtle}
            value={searchQuery}
            onChangeText={onChangeSearch}
            onSubmitEditing={onSubmitSearch}
            returnKeyType="search"
          />
          <Pressable accessibilityRole="button"
            style={({ pressed }) => [styles.searchBtn, pressed && appui.bouton]}
            onPress={onSubmitSearch}
            accessibilityLabel="Rechercher"
          >
            <Ionicons name="arrow-forward" size={20} color={c.brandBlue} />
          </Pressable>
        </View>
      ) : null}
    </SidebarGradient>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: space[4],
  },
  wrapHome: {
    paddingBottom: space[4],
    gap: space[5],
  },
  wrapCompact: {
    paddingBottom: space[3],
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  detailTitle: {
    ...type.subtitle,
    flex: 1,
    textAlign: 'center',
    color: c.inkOnBrand,
    marginHorizontal: space[2],
  },
  detailSpacer: { width: size.touchMin },
  identity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
    flex: 1,
    marginRight: space[3],
  },
  greetingCol: { flex: 1 },
  who: { ...type.small, color: c.inkOnHeader },
  greeting: { ...type.subtitle, color: c.inkOnBrand },
  dateLine: { ...type.small, color: c.inkOnHeader, marginTop: space[1] },
  hero: { ...type.title, color: c.inkOnBrand },
  heroNum: { color: c.marker, fontVariant: ['tabular-nums'] },
  bellBtn: {
    width: size.touchMin,
    height: size.touchMin,
    marginRight: -space[3],
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: 8,
    right: 8,
    minWidth: 18,
    minHeight: 18,
    paddingHorizontal: 3,
    borderRadius: radius.xs,
    backgroundColor: c.marker,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontFamily: type.title.fontFamily,
    color: c.brandBlueDarkest,
    fontSize: 12,
    lineHeight: 14,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: c.surface,
    borderRadius: radius.sm,
    paddingLeft: space[3],
    height: size.controlMobile,
  },
  searchIcon: { marginRight: space[2] },
  searchInput: {
    ...type.body,
    flex: 1,
    height: '100%',
    color: c.ink,
  },
  searchBtn: {
    width: size.touchMin,
    height: size.touchMin,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
