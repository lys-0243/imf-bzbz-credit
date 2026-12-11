import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts } from '@imf/assets';
import { c } from '../theme';
import { webSheet } from '../webLayout';
import { appui, fermerFeuille, ouvrirFeuille, useReduceMotion } from '../motion';

const SHEET_SLIDE = Math.round(Dimensions.get('window').height * 0.45);

type Props = {
  visible: boolean;
  variant: 'success' | 'error';
  title: string;
  message?: string;
  primaryLabel: string;
  onPrimary: () => void;
  onClose: () => void;
};

export function ResultSheet({
  visible,
  variant,
  title,
  message,
  primaryLabel,
  onPrimary,
  onClose,
}: Props) {
  const insets = useSafeAreaInsets();
  const [mounted, setMounted] = useState(false);
  const reduit = useReduceMotion();
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const sheetTranslate = useRef(new Animated.Value(SHEET_SLIDE)).current;
  const isSuccess = variant === 'success';

  useEffect(() => {
    if (visible) {
      setMounted(true);
      backdropOpacity.setValue(0);
      sheetTranslate.setValue(SHEET_SLIDE);
      requestAnimationFrame(() => {
        ouvrirFeuille(backdropOpacity, sheetTranslate, reduit).start();
      });
    } else if (mounted) {
      fermerFeuille(backdropOpacity, sheetTranslate, SHEET_SLIDE, reduit).start(({ finished }) => {
        if (finished) setMounted(false);
      });
    }
  }, [visible, mounted, backdropOpacity, sheetTranslate, reduit]);

  if (!mounted) return null;

  return (
    <Modal
      visible={mounted}
      transparent
      animationType="none"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.root} pointerEvents="box-none">
        <Animated.View
          style={[styles.backdropWrap, { opacity: backdropOpacity }]}
        >
          <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Fermer la fenêtre"
        >
            <View style={styles.scrim} pointerEvents="none" />
            </Pressable>
        </Animated.View>

        <Animated.View
          style={[
            styles.sheet,
            webSheet,
            {
              paddingBottom: Math.max(insets.bottom, 16) + 8,
              transform: [{ translateY: sheetTranslate }],
            },
          ]}
        >
          <View style={styles.handle} />
          <View style={styles.header}>
            <View style={styles.headerSpacer} />
            <Text style={styles.headerTitle}>
              {isSuccess ? 'Succès' : 'Erreur'}
            </Text>
            <Pressable
              style={({ pressed }) => [styles.closeBtn, pressed && appui.bouton]}
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Fermer"
            >
              <Ionicons name="close" size={20} color={colors.neutral.textMuted} />
            </Pressable>
          </View>

          <View
            style={[
              styles.iconWrap,
              isSuccess ? styles.iconSuccess : styles.iconError,
            ]}
          >
            <Ionicons
              name={isSuccess ? 'checkmark' : 'alert'}
              size={36}
              color="#fff"
            />
          </View>
          <Text style={styles.title}>{title}</Text>
          {message ? <Text style={styles.message}>{message}</Text> : null}

          <Pressable style={({ pressed }) => [styles.cta, pressed && appui.bouton]} onPress={onPrimary} accessibilityRole="button">
            <Text style={styles.ctaText}>{primaryLabel}</Text>
          </Pressable>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  // Voile uni plutôt qu'un flou : le flou natif coûte cher sur Android d'entrée de gamme.
  scrim: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(17, 24, 48, 0.55)' },
  root: { flex: 1, justifyContent: 'flex-end' },
  backdropWrap: { ...StyleSheet.absoluteFill },
  dim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.28)',
  },
  sheet: {
    backgroundColor: colors.neutral.surface,
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
    paddingHorizontal: 20,
    paddingTop: 10,
    alignItems: 'center',
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: c.borderSubtle,
    marginBottom: 8,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'stretch',
    marginBottom: 16,
  },
  headerSpacer: { width: 36 },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.neutral.text,
  },
  closeBtn: {
    width: 44,
    height: 44,
    borderRadius: 8,
    backgroundColor: c.surfaceSunken,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWrap: {
    width: 72,
    height: 72,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  iconSuccess: { backgroundColor: c.successFg },
  iconError: { backgroundColor: colors.primary.red },
  title: {
    fontFamily: fonts.bold,
    fontSize: 22,
    color: colors.neutral.text,
    textAlign: 'center',
    marginBottom: 8,
  },
  message: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.neutral.textMuted,
    textAlign: 'center',
    marginBottom: 24,
    paddingHorizontal: 12,
  },
  cta: {
    alignSelf: 'stretch',
    backgroundColor: colors.primary.blue,
    borderRadius: 4,
    paddingVertical: 16,
    alignItems: 'center',
    marginBottom: 4,
  },
  ctaText: {
    color: c.inkOnBrand,
    fontFamily: fonts.bold,
    fontSize: 16,
  },
});
