/**
 * Design system « Registre » — source unique des valeurs (couleurs, espaces,
 * arrondis, ombres, tailles). Le web en reprend les mêmes valeurs dans
 * `apps/web/app/globals.css` (variables `--imf-*`).
 */
export const ds = {
  color: {
    brandBlue: '#284080',
    brandBlueDeep: '#1c2f66',
    brandBlueDarkest: '#1a274f',
    brandRed: '#9a1c20',
    brandYellow: '#f4df3c',
    /** Décoratif seulement (2,8:1 sur blanc) : utiliser `successFg` pour un statut. */
    brandGreen: '#2ab24b',
    surfacePage: '#f6f4ef',
    surface: '#ffffff',
    surfaceSunken: '#f0f0f0',
    surfaceSelected: '#eef2fb',
    ink: '#111111',
    inkMuted: '#555555',
    inkSubtle: '#6b6b6b',
    inkOnBrand: '#ffffff',
    inkOnHeader: '#c9d3ee',
    borderSubtle: '#e5e5e5',
    borderControl: '#8c8c8c',
    focusRing: '#284080',
    focusRingOnDark: '#f4df3c',
    /** Le trait jaune : uniquement sur `brandBlueDeep` / `brandBlueDarkest`. */
    marker: '#f4df3c',
    markerOnLight: '#284080',
    infoFg: '#284080',
    infoBg: '#eef2fb',
    successFg: '#1a7a33',
    successBg: '#e9f6ec',
    warningFg: '#8a5300',
    warningBg: '#fdf3dc',
    dangerFg: '#9a1c20',
    dangerBg: '#fdecec',
    neutralFg: '#555555',
    neutralBg: '#f0f0f0',
  },
  space: { 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32, 10: 40, 12: 48, 16: 64 },
  radius: { xs: 2, sm: 4, md: 8, full: 9999 },
  size: {
    controlWeb: 40,
    controlMobile: 48,
    touchMin: 48,
    fab: 56,
    rowTable: 40,
    tabbar: 64,
    markerWeight: 3,
  },
} as const;

/** Anciennes clés, conservées et alignées sur le design system. */
export const colors = {
  primary: {
    red: ds.color.brandRed,
    blue: ds.color.brandBlue,
  },
  secondary: {
    yellow: ds.color.brandYellow,
    green: ds.color.brandGreen,
  },
  neutral: {
    background: ds.color.surfacePage,
    surface: ds.color.surface,
    text: ds.color.ink,
    textMuted: ds.color.inkMuted,
    textHint: ds.color.inkSubtle,
    border: ds.color.borderControl,
    placeholder: ds.color.inkSubtle,
  },
  /** Sidebar / header stack — matches web dashboard.module.css */
  gradient: {
    sidebar: {
      deep: '#1c2f66',
      mid: '#284080',
      darkest: '#1a274f',
      yellowGlow: 'rgba(244, 223, 60, 0.18)',
      redGlow: 'rgba(154, 28, 32, 0.22)',
    },
  },
} as const;

/** Font family names registered with expo-font / useFonts */
export const fonts = {
  light: 'NeutrifPro-Light',
  lightItalic: 'NeutrifPro-LightItalic',
  regular: 'NeutrifPro-Regular',
  regularItalic: 'NeutrifPro-RegularItalic',
  medium: 'NeutrifPro-Medium',
  mediumItalic: 'NeutrifPro-MediumItalic',
  semiBold: 'NeutrifPro-SemiBold',
  semiBoldItalic: 'NeutrifPro-SemiBoldItalic',
  bold: 'NeutrifPro-Bold',
  boldItalic: 'NeutrifPro-BoldItalic',
} as const;

/** Map for expo-font `useFonts` */
export const fontSources = {
  [fonts.light]: require('../fonts/NeutrifPro-Light.ttf'),
  [fonts.lightItalic]: require('../fonts/NeutrifPro-LightItalic.ttf'),
  [fonts.regular]: require('../fonts/NeutrifPro-Regular.ttf'),
  [fonts.regularItalic]: require('../fonts/NeutrifPro-RegularItalic.ttf'),
  [fonts.medium]: require('../fonts/NeutrifPro-Medium.ttf'),
  [fonts.mediumItalic]: require('../fonts/NeutrifPro-MediumItalic.ttf'),
  [fonts.semiBold]: require('../fonts/NeutrifPro-SemiBold.ttf'),
  [fonts.semiBoldItalic]: require('../fonts/NeutrifPro-SemiBoldItalic.ttf'),
  [fonts.bold]: require('../fonts/NeutrifPro-Bold.ttf'),
  [fonts.boldItalic]: require('../fonts/NeutrifPro-BoldItalic.ttf'),
};

export const images = {
  logo: require('../images/logo.png'),
  login: require('../images/login.jpg'),
};
