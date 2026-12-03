import React from 'react';
import { Text, View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { colors, fonts } from '@/lib/theme';

/** PickleMatch mark: a ball on its arc over the net line. */
export function LogoMark({ size = 40 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Rect x={0} y={0} width={64} height={64} rx={18} fill={colors.primary} />
      <Path d="M8 46 C 20 18, 40 14, 56 30" stroke={colors.white} strokeOpacity={0.35} strokeWidth={3} strokeDasharray="2 5" strokeLinecap="round" fill="none" />
      <Path d="M8 50 H56" stroke={colors.white} strokeWidth={3} strokeLinecap="round" />
      <Circle cx={41} cy={27} r={12} fill={colors.lime} />
      <Circle cx={37} cy={23} r={1.9} fill={colors.primary} />
      <Circle cx={44.5} cy={22.5} r={1.9} fill={colors.primary} />
      <Circle cx={41} cy={29} r={1.9} fill={colors.primary} />
      <Circle cx={35.5} cy={30.5} r={1.9} fill={colors.primary} />
      <Circle cx={46.5} cy={30.5} r={1.9} fill={colors.primary} />
    </Svg>
  );
}

export function Logo({ size = 36, light = false }: { size?: number; light?: boolean }) {
  const ink = light ? colors.white : colors.ink;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: size * 0.3 }}>
      <LogoMark size={size} />
      <Text style={{ fontFamily: fonts.displayMedium, fontSize: size * 0.62, color: ink, letterSpacing: -0.5 }}>
        pickle
        <Text style={{ fontFamily: fonts.display, color: light ? colors.lime : colors.primary }}>match</Text>
      </Text>
    </View>
  );
}
