import React, { useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop, Text as SvgText } from 'react-native-svg';

import { level } from '@/lib/format';
import { colors, fonts } from '@/lib/theme';
import { Txt } from './ui';

export type Point = { t: string; v: number; won?: boolean };

/** Rating trajectory: start value + one point per rated match. */
export function RatingChart({ points, height = 170 }: { points: Point[]; height?: number }) {
  const [w, setW] = useState(320);
  const onLayout = (e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width);
  if (points.length < 2) {
    return <Txt v="small">Graf se zobrazí po prvním hodnoceném zápase.</Txt>;
  }
  const pad = { l: 36, r: 12, t: 14, b: 22 };
  const vs = points.map((p) => p.v);
  let min = Math.min(...vs), max = Math.max(...vs);
  if (max - min < 0.2) { const mid = (max + min) / 2; min = mid - 0.1; max = mid + 0.1; }
  const x = (i: number) => pad.l + (i / (points.length - 1)) * (w - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - (v - min) / (max - min)) * (height - pad.t - pad.b);
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
  const area = `${d} L${x(points.length - 1)},${height - pad.b} L${x(0)},${height - pad.b} Z`;
  const ticks = [min, (min + max) / 2, max];
  return (
    <View onLayout={onLayout} testID="rating-chart">
      <Svg width={w} height={height}>
        <Defs>
          <LinearGradient id="g" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={colors.primary} stopOpacity={0.22} />
            <Stop offset="1" stopColor={colors.primary} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        {ticks.map((t, i) => (
          <React.Fragment key={i}>
            <Line x1={pad.l} x2={w - pad.r} y1={y(t)} y2={y(t)} stroke={colors.line} strokeDasharray="3 4" />
            <SvgText x={pad.l - 6} y={y(t) + 4} fontSize={10} fill={colors.muted} textAnchor="end" fontFamily={fonts.body}>{level(t)}</SvgText>
          </React.Fragment>
        ))}
        <Path d={area} fill="url(#g)" />
        <Path d={d} stroke={colors.primary} strokeWidth={2.5} fill="none" strokeLinejoin="round" />
        {points.map((p, i) => (
          <Circle key={i} cx={x(i)} cy={y(p.v)} r={i === points.length - 1 ? 5 : 3.2}
            fill={i === 0 ? colors.surface : p.won ? colors.primary : colors.coral}
            stroke={i === points.length - 1 ? colors.lime : colors.primary} strokeWidth={i === points.length - 1 ? 2.5 : 1.2} />
        ))}
        <SvgText x={pad.l} y={height - 4} fontSize={10} fill={colors.muted} fontFamily={fonts.body}>start</SvgText>
        <SvgText x={w - pad.r} y={height - 4} fontSize={10} fill={colors.muted} textAnchor="end" fontFamily={fonts.body}>nyní</SvgText>
      </Svg>
    </View>
  );
}
