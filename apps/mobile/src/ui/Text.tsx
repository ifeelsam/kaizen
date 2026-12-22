import { Text as RNText, type TextProps } from 'react-native';
import { color, font } from '../theme';

const variants = {
  title: { fontFamily: font.extrabold, fontSize: 30, letterSpacing: -0.6, color: color.text, lineHeight: 40 },
  h2: { fontFamily: font.extrabold, fontSize: 22, letterSpacing: -0.3, color: color.text },
  body: { fontFamily: font.regular, fontSize: 15, lineHeight: 21, color: color.muted2 },
  muted: { fontFamily: font.regular, fontSize: 13, lineHeight: 18, color: color.muted },
  label: { fontFamily: font.semibold, fontSize: 12, color: color.muted },
  strong: { fontFamily: font.bold, fontSize: 16, color: color.text },
} as const;

export function T({ v = 'body', style, ...rest }: TextProps & { v?: keyof typeof variants }) {
  return <RNText {...rest} style={[variants[v], style]} />;
}
