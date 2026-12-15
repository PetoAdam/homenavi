import { Platform } from 'react-native';

// Mobile design tokens from the HomeNavi web palette and the approved mobile wireframe.
export const colors = {
  background: '#242e3a',
  surface: '#2f3c49',
  surfaceDeep: '#283540',
  surfaceRaised: '#344451',
  border: 'rgba(165, 185, 196, 0.25)',
  borderSoft: 'rgba(165, 185, 196, 0.16)',
  text: '#f0f3f4',
  muted: '#bdcbd0',
  primary: '#39aa79',
  primaryLight: '#b6f7c1',
  primaryInk: '#071d12',
  primarySurface: '#315a4d',
  warm: '#f2d89e',
  warmSurface: '#504a3a',
  danger: '#ffd1ca',
  dangerSurface: 'rgba(89, 60, 60, 0.72)',
  dangerBorder: 'rgba(230, 141, 131, 0.35)',
  overlay: 'rgba(5, 11, 13, 0.76)',
  switchOff: '#657581',
  mixed: '#928658',
};

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, xxxl: 32 };
export const radii = { sm: 10, md: 12, lg: 14, xl: 18, card: 20, nav: 27, pill: 22 };
export const touchTarget = 44;

export const fonts = {
  body: Platform.select({ ios: 'System', android: 'sans-serif', default: 'Inter, system-ui, sans-serif' }),
  wordmark: Platform.select({ ios: 'System', android: 'sans-serif-medium', default: 'Inter, system-ui, sans-serif' }),
};

export const shadow = Platform.select({
  ios: { shadowColor: '#04090f', shadowOpacity: 0.28, shadowRadius: 18, shadowOffset: { width: 0, height: 8 } },
  android: { elevation: 6 },
  default: { boxShadow: '0 8px 24px rgba(4, 9, 19, 0.24)' },
});
