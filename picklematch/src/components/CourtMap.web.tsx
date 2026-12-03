import React, { useState } from 'react';
import { Pressable, Text, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Path, Rect, Text as SvgText } from 'react-native-svg';

import type { Venue } from '@/lib/api';
import { colors, fonts, radius } from '@/lib/theme';
import { Txt } from './ui';

// Approximate course of the Vltava through Prague (lat, lng) for orientation.
const VLTAVA: [number, number][] = [
  [50.005, 14.393], [50.03, 14.404], [50.05, 14.41], [50.062, 14.412], [50.072, 14.413], [50.08, 14.412],
  [50.087, 14.411], [50.092, 14.42], [50.095, 14.43], [50.093, 14.445], [50.097, 14.455], [50.105, 14.462],
  [50.112, 14.445], [50.118, 14.425], [50.13, 14.4],
];

/**
 * Web build: schematic map (no tile server needed). Native builds use
 * react-native-maps (see CourtMap.tsx).
 */
export function CourtMap({ venues, onSelect, selectedId, height = 300 }: {
  venues: Venue[]; onSelect: (v: Venue) => void; selectedId?: string | null; height?: number;
}) {
  const [w, setW] = useState(340);
  const lats = venues.map((v) => v.lat), lngs = venues.map((v) => v.lng);
  const minLat = Math.min(...lats, 50.02) - 0.01, maxLat = Math.max(...lats, 50.11) + 0.01;
  const minLng = Math.min(...lngs, 14.37) - 0.012, maxLng = Math.max(...lngs, 14.5) + 0.012;
  const x = (lng: number) => ((lng - minLng) / (maxLng - minLng)) * w;
  const y = (lat: number) => (1 - (lat - minLat) / (maxLat - minLat)) * height;
  const river = VLTAVA.map(([la, ln], i) => `${i ? 'L' : 'M'}${x(ln).toFixed(1)},${y(la).toFixed(1)}`).join(' ');
  return (
    <View onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)} testID="court-map"
      style={{ height, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: '#E7EEE3', borderWidth: 1, borderColor: colors.line }}>
      <Svg width={w} height={height} style={{ position: 'absolute' }}>
        {Array.from({ length: 12 }, (_, i) => (
          <Rect key={`v${i}`} x={(i * w) / 12} y={0} width={1} height={height} fill="#D7E0D2" />
        ))}
        {Array.from({ length: 10 }, (_, i) => (
          <Rect key={`h${i}`} x={0} y={(i * height) / 10} width={w} height={1} fill="#D7E0D2" />
        ))}
        <Path d={river} stroke="#9CC3D9" strokeWidth={9} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <SvgText x={x(14.414) + 8} y={y(50.06)} fontSize={11} fill="#5F8CA6" fontFamily={fonts.bodyBold}>Vltava</SvgText>
      </Svg>
      {venues.map((v) => {
        const on = v.id === selectedId;
        return (
          <Pressable key={v.id} onPress={() => onSelect(v)} testID={`pin-${v.id}`} accessibilityLabel={v.name}
            style={{ position: 'absolute', left: x(v.lng) - 15, top: y(v.lat) - 34, alignItems: 'center' }}>
            <View style={{
              minWidth: 30, height: 30, borderRadius: 15, paddingHorizontal: 6, backgroundColor: on ? colors.lime : v.indoor ? colors.primary : colors.ink,
              alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.white,
            }}>
              <Text style={{ color: on ? colors.ink : colors.white, fontFamily: fonts.bodyHeavy, fontSize: 12 }}>{v.courts_count}</Text>
            </View>
            <View style={{ width: 2, height: 6, backgroundColor: on ? colors.lime : colors.ink }} />
          </Pressable>
        );
      })}
      <View style={{ position: 'absolute', left: 8, bottom: 6 }}>
        <Txt v="small" style={{ fontSize: 10 }}>Schematická mapa · číslo = počet kurtů · zelená = krytá hala</Txt>
      </View>
    </View>
  );
}
