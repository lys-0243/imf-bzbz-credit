import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { c } from '../theme';

type Props = {
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
};

/**
 * Fond d'en-tête : aplat `brand-blue-deep` (design system « Registre »,
 * plus de dégradé ni de halos). Nom conservé pour les imports existants.
 */
export function SidebarGradient({ style, children }: Props) {
  return <View style={[styles.root, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  root: { backgroundColor: c.brandBlueDeep, overflow: 'hidden' },
});
