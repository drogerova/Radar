import { router } from 'expo-router';
import React from 'react';
import { View } from 'react-native';

import type { Venue } from '@/lib/api';
import { colors, space } from '@/lib/theme';
import { Icon } from './Icon';
import { Badge, Card, DemoBadge, Row, Txt } from './ui';

export function VenueRow({ v }: { v: Venue }) {
  return (
    <Card onPress={() => router.push(`/venue/${v.id}`)} style={{ marginBottom: space(3) }} testID={`venue-row-${v.id}`}>
      <Row style={{ alignItems: 'flex-start' }}>
        <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: v.indoor ? colors.primary : colors.ink, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="pin" color={colors.lime} />
        </View>
        <View style={{ flex: 1, marginLeft: 4 }}>
          <Row gap={6}><Txt v="h3" style={{ flexShrink: 1 }} numberOfLines={1}>{v.name}</Txt>{v.is_demo && <DemoBadge />}</Row>
          <Txt v="small">{v.district} · {v.courts_count} kurty · {v.indoor ? 'krytá hala' : 'venku'}{v.distance_km != null ? ` · ${String(v.distance_km).replace('.', ',')} km` : ''}</Txt>
          <Row gap={6} style={{ marginTop: 6, flexWrap: 'wrap' }}>
            {v.price_hint && <Badge label={v.price_hint} />}
            {v.booking_url ? <Badge label="Online rezervace" tone="primary" /> : <Badge label="Bez rezervace" />}
            {!!v.open_matches && <Badge label={`${v.open_matches} otevřené zápasy`} tone="lime" />}
          </Row>
        </View>
      </Row>
    </Card>
  );
}

