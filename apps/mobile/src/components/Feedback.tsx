import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { c, radius, size, space, type } from '../theme';

/** Vrai quand `busy` dure plus de `ms` : le serveur de production démarre lentement. */
export function useLent(busy: boolean, ms = 3000) {
  const [lent, setLent] = useState(false);
  useEffect(() => {
    if (!busy) {
      setLent(false);
      return;
    }
    const t = setTimeout(() => setLent(true), ms);
    return () => clearTimeout(t);
  }, [busy, ms]);
  return lent;
}

export const MESSAGE_LENT =
  'Le serveur démarre, cela peut prendre jusqu’à 20 secondes…';

/** Chargement avec explication si l'attente se prolonge. */
export function Chargement({ busy }: { busy: boolean }) {
  const lent = useLent(busy);
  if (!busy) return null;
  return (
    <View style={styles.loading} accessibilityLiveRegion="polite">
      <ActivityIndicator color={c.brandBlue} />
      {lent ? <Text style={styles.loadingText}>{MESSAGE_LENT}</Text> : null}
    </View>
  );
}

/** Erreur en français avec l'action pour s'en sortir. */
export function ErreurAvecReessai({
  message,
  onRetry,
  retrying,
}: {
  message: string;
  onRetry?: () => void;
  retrying?: boolean;
}) {
  return (
    <View style={styles.error} accessibilityRole="alert" accessibilityLiveRegion="assertive">
      <Ionicons name="cloud-offline-outline" size={20} color={c.dangerFg} />
      <Text style={styles.errorText}>{message}</Text>
      {onRetry ? (
        <Pressable
          onPress={onRetry}
          disabled={retrying}
          accessibilityRole="button"
          accessibilityLabel="Réessayer"
          style={({ pressed }) => [styles.retry, pressed && styles.retryPressed]}
        >
          {retrying ? (
            <ActivityIndicator color={c.brandBlue} size="small" />
          ) : (
            <Text style={styles.retryText}>Réessayer</Text>
          )}
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  loading: { alignItems: 'center', gap: space[3], paddingVertical: space[6], paddingHorizontal: space[6] },
  loadingText: { ...type.small, color: c.inkMuted, textAlign: 'center' },
  error: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    marginHorizontal: space[4],
    marginBottom: space[3],
    paddingLeft: space[3],
    borderWidth: 1,
    borderColor: c.dangerFg,
    borderRadius: radius.sm,
    backgroundColor: c.dangerBg,
  },
  errorText: { ...type.small, color: c.dangerFg, flex: 1, paddingVertical: space[3] },
  retry: {
    minHeight: size.touchMin,
    minWidth: size.touchMin,
    paddingHorizontal: space[3],
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryPressed: { backgroundColor: c.surface },
  retryText: { ...type.smallStrong, color: c.brandBlue },
});
