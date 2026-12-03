import * as WebBrowser from 'expo-web-browser';
import { router, useLocalSearchParams } from 'expo-router';
import React from 'react';
import { Linking, Platform, Pressable } from 'react-native';

import { CourtMap } from '@/components/CourtMap';
import { Badge, Button, Card, DemoBadge, ErrorBox, Header, Loading, Row, Screen, Section, Txt } from '@/components/ui';
import { api } from '@/lib/api';
import { formatName, levelRange, plural, whenLabel } from '@/lib/format';
import { colors, space } from '@/lib/theme';
import { useApi } from '@/lib/useApi';

export default function VenueScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: v, error, reload } = useApi(() => api.venue(id), [id]);
  if (!v) return <Screen><Header back title="Kurt" />{error ? <ErrorBox message={error} onRetry={reload} /> : <Loading />}</Screen>;
  const mapsUrl = Platform.select({
    ios: `maps:0,0?q=${encodeURIComponent(v.name)}@${v.lat},${v.lng}`,
    android: `geo:${v.lat},${v.lng}?q=${v.lat},${v.lng}(${encodeURIComponent(v.name)})`,
    default: `https://www.openstreetmap.org/?mlat=${v.lat}&mlon=${v.lng}#map=16/${v.lat}/${v.lng}`,
  });
  return (
    <Screen testID="screen-venue">
      <Header back title={v.name} subtitle={`${v.district ?? v.city} · ${v.address}`} />
      <Row gap={6} style={{ flexWrap: 'wrap', marginBottom: space(3) }}>
        {v.is_demo && <DemoBadge />}
        <Badge label={v.indoor ? 'Krytá hala' : 'Venkovní'} tone="primary" />
        <Badge label={`${v.courts_count} ${plural(v.courts_count, 'kurt', 'kurty', 'kurtů')}`} />
        {v.surface && <Badge label={v.surface} />}
        {v.price_hint && <Badge label={v.price_hint} tone="lime" />}
      </Row>
      <CourtMap venues={[v]} onSelect={() => {}} selectedId={v.id} height={180} />
      {v.description ? <Txt style={{ marginTop: space(4) }}>{v.description}</Txt> : null}
      {v.amenities.length > 0 && (
        <Row gap={6} style={{ flexWrap: 'wrap', marginTop: space(3) }}>{v.amenities.map((a) => <Badge key={a} label={a} />)}</Row>
      )}
      <View16 />
      {v.booking_url ? (
        <Button title="Rezervovat kurt" icon="link" testID="book-venue" onPress={() => WebBrowser.openBrowserAsync(v.booking_url!)} />
      ) : (
        <Card><Txt v="small">Toto místo nemá online rezervaci{v.phone ? ` – volejte ${v.phone}` : ' – hraje se podle příchodu'}.</Txt></Card>
      )}
      <Row style={{ marginTop: 8 }}>
        <Button title="Navigovat" kind="secondary" small icon="map" style={{ flex: 1 }} onPress={() => Linking.openURL(mapsUrl!)} />
        <Button title="Založit zápas zde" kind="secondary" small icon="plus" style={{ flex: 1 }} onPress={() => router.push({ pathname: '/match/new', params: { venueId: v.id } })} />
      </Row>
      {v.is_demo && <Txt v="small" style={{ marginTop: space(2) }}>Demo místo – název, adresa i rezervační odkaz jsou ilustrační.</Txt>}

      <Section title={`Otevřené zápasy (${v.upcoming_matches?.length ?? 0})`}>
        {(v.upcoming_matches ?? []).map((m) => (
          <Pressable key={m.id} onPress={() => router.push(`/match/${m.id}`)}>
            <Card style={{ marginBottom: 8 }}>
              <Row>
                <Txt v="bodyBold" style={{ flex: 1 }}>{whenLabel(m.starts_at)} · {formatName(m.format)}</Txt>
                <Txt v="small" style={{ color: colors.primary }}>{m.free_slots} volno</Txt>
              </Row>
              <Txt v="small">{levelRange(m.min_level, m.max_level)}</Txt>
            </Card>
          </Pressable>
        ))}
        {!v.upcoming_matches?.length && <Txt v="small">Zatím žádné. Založte první!</Txt>}
      </Section>
      {!!v.clubs?.length && (
        <Section title="Kluby, které tu hrají">
          {v.clubs.map((c) => <Button key={c.id} title={c.name} kind="secondary" small style={{ marginBottom: 8 }} onPress={() => router.push(`/club/${c.id}`)} />)}
        </Section>
      )}
    </Screen>
  );
}

const View16 = () => <Txt style={{ height: space(4) }}>{''}</Txt>;
