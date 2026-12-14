// Tokens from design/README.md. Colours only; sizes live with the components.
export const color = {
  bg: '#000000',
  surface1: '#1C1C1E',
  surface2: '#2C2C2E',
  surfaceDeep: '#111112',
  surfaceDeep2: '#141416',
  nav: '#0A0A0B',
  text: '#F5F5F7',
  muted: '#8E8E93',
  muted2: '#AEAEB2',
  lime: '#D7FF3F',
  limeTrack: '#2A3310',
  blue: '#4FC3FF',
  blueTrack: '#0F2D3D',
  pink: '#FF5C8A',
  pinkTrack: '#3D1520',
  danger: '#FF6961',
} as const;

export const font = {
  regular: 'PlusJakartaSans_400Regular',
  medium: 'PlusJakartaSans_500Medium',
  semibold: 'PlusJakartaSans_600SemiBold',
  bold: 'PlusJakartaSans_700Bold',
  extrabold: 'PlusJakartaSans_800ExtraBold',
} as const;

export const radius = { card: 24, pill: 999 } as const;
