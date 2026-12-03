import React from 'react';
import MapView, { Marker } from 'react-native-maps';

import type { Venue } from '@/lib/api';
import { colors, radius } from '@/lib/theme';

/** iOS / Android: real map via react-native-maps. */
export function CourtMap({ venues, onSelect, selectedId, height = 300 }: {
  venues: Venue[]; onSelect: (v: Venue) => void; selectedId?: string | null; height?: number;
}) {
  const lat = venues.length ? venues.reduce((s, v) => s + v.lat, 0) / venues.length : 50.08;
  const lng = venues.length ? venues.reduce((s, v) => s + v.lng, 0) / venues.length : 14.43;
  return (
    <MapView
      testID="court-map"
      style={{ height, borderRadius: radius.lg }}
      initialRegion={{ latitude: lat, longitude: lng, latitudeDelta: 0.12, longitudeDelta: 0.14 }}>
      {venues.map((v) => (
        <Marker key={v.id} coordinate={{ latitude: v.lat, longitude: v.lng }} title={v.name}
          description={`${v.courts_count} kurty · ${v.indoor ? 'hala' : 'venku'}`}
          pinColor={v.id === selectedId ? colors.lime : v.indoor ? colors.primary : colors.ink}
          onPress={() => onSelect(v)} />
      ))}
    </MapView>
  );
}
