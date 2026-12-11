import { Platform, type TextStyle } from 'react-native';
import { ds, fonts } from '@imf/assets';

export const c = ds.color;
export const space = ds.space;
export const radius = ds.radius;
export const size = ds.size;

/** Chasse fixe du système pour les références (IBM Plex Mono sur le web). */
export const monoFamily = Platform.select({
  ios: 'Menlo',
  android: 'monospace',
  default: '"IBM Plex Mono", ui-monospace, Menlo, monospace',
});

const tabular: TextStyle = { fontVariant: ['tabular-nums'] };

/** Styles de texte du design system (groupe « App mobile » et « Registre »). */
export const type = {
  caption: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 16 },
  small: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18 },
  smallStrong: { fontFamily: fonts.semiBold, fontSize: 13, lineHeight: 18 },
  body: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 24 },
  bodyStrong: { fontFamily: fonts.semiBold, fontSize: 16, lineHeight: 22 },
  subtitle: { fontFamily: fonts.semiBold, fontSize: 18, lineHeight: 24 },
  section: { fontFamily: fonts.semiBold, fontSize: 22, lineHeight: 28, letterSpacing: -0.2 },
  title: { fontFamily: fonts.bold, fontSize: 28, lineHeight: 34, letterSpacing: -0.3 },
  overline: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  ref: { fontFamily: monoFamily, fontSize: 13, lineHeight: 18 },
  numDisplay: { fontFamily: fonts.bold, fontSize: 40, lineHeight: 44, letterSpacing: -0.8, ...tabular },
  numLg: { fontFamily: fonts.bold, fontSize: 24, lineHeight: 28, letterSpacing: -0.24, ...tabular },
} satisfies Record<string, TextStyle>;

/** Ombre neutre du bouton « + » (shadow-fab). */
export const shadowFab = {
  shadowColor: '#111111',
  shadowOpacity: 0.16,
  shadowRadius: 10,
  shadowOffset: { width: 0, height: 4 },
  elevation: 5,
} as const;

/** Ombre des éléments qui passent au-dessus (shadow-overlay). */
export const shadowOverlay = {
  shadowColor: '#111111',
  shadowOpacity: 0.12,
  shadowRadius: 16,
  shadowOffset: { width: 0, height: 8 },
  elevation: 8,
} as const;
