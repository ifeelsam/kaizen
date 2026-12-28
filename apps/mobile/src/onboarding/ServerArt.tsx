import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Mask, Path, Pattern, RadialGradient, Rect, Stop } from 'react-native-svg';
import { MarkPaths } from '../ui/Mark';

/** A small stack of servers with our spiral lying on top; orange with a cross when something went wrong. */
export function ServerArt({ bad, height }: { bad?: boolean; height: number }) {
  const tint = bad ? '#FFAD85' : '#D2FF43';
  return (
    <Svg width="100%" height={height} viewBox="0 0 350 195" accessible={false}>
      <Defs>
        <LinearGradient id="top" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor="#606266" /><Stop offset="0.4" stopColor="#34363A" /><Stop offset="1" stopColor="#151619" /></LinearGradient>
        <LinearGradient id="side" x1="0" y1="0" x2="1" y2="0"><Stop offset="0" stopColor="#303135" /><Stop offset="0.96" stopColor="#131417" /></LinearGradient>
        <RadialGradient id="spot"><Stop offset="0" stopColor={tint} stopOpacity={0.13} /><Stop offset="1" stopColor={tint} stopOpacity={0} /></RadialGradient>
        <RadialGradient id="fade"><Stop offset="0" stopColor="#FFFFFF" /><Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} /></RadialGradient>
        <Pattern id="dot" width={13} height={13} patternUnits="userSpaceOnUse"><Circle cx={2} cy={2} r={0.8} fill="#646669" /></Pattern>
        <Mask id="vignette"><Ellipse cx={175} cy={98} rx={180} ry={110} fill="url(#fade)" /></Mask>
      </Defs>
      <Rect width={350} height={195} fill="url(#dot)" mask="url(#vignette)" />
      <Ellipse cx={175} cy={129} rx={157} ry={64} fill="url(#spot)" />
      <G fill="none" stroke={tint}>
        <Path opacity={0.16} d="M175 81l120 49-120 51-120-51Z" />
        <Path opacity={0.42} d="M175 94l98 37-98 41-98-41Z" />
        <Path strokeDasharray="3 5" opacity={0.55} d="M77 131l-55 22M273 131l55 22M77 131 22 106M273 131l55-25" />
      </G>
      {[62, 31, 0].map((y) => (
        <G key={y} transform={`translate(0, ${y})`}>
          <Path d="M104 48 175 20 246 48 246 68 175 97 104 68Z" fill="#17181B" stroke="#505155" />
          <Path d="M104 48 175 76V97L104 68Z" fill="url(#side)" stroke="#69696C" strokeWidth={0.7} />
          <Path d="M104 48 175 20 246 48 175 77Z" fill="url(#top)" stroke="#87888B" strokeWidth={0.95} />
          <Path d="M113 62l16 6" stroke={tint} strokeWidth={3} strokeLinecap="round" />
          <Path d="M178 79 244 52" stroke={tint} strokeWidth={1.4} opacity={0.85} />
          <Path d={Array.from({ length: 12 }, (_, i) => `M${(184 + i * 4.8).toFixed(1)} ${(83 - i * 1.96).toFixed(1)}v6`).join('')} stroke="#515356" strokeWidth={1.6} />
          <Circle cx={164} cy={83} r={2} fill="#818388" />
        </G>
      ))}
      {/* Laid flat on the top face: the face's two edges are the axes. */}
      <G transform="matrix(0.6 0.24 -0.6 0.24 174 25.6)"><MarkPaths tint={bad ? tint : undefined} /></G>
      {bad ? (
        <>
          <Circle cx={237} cy={138} r={23} fill={tint} stroke="#0B0B0C" strokeWidth={5} />
          <Path d="M230 131l14 14m-14 0 14-14" fill="none" stroke="#141414" strokeWidth={3} strokeLinecap="round" />
        </>
      ) : null}
    </Svg>
  );
}
