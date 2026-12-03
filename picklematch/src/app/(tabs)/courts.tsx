import { router } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';

import { CourtMap } from '@/components/CourtMap';
import { VenueRow } from '@/components/VenueRow';
import { Button, ErrorBox, Field, Header, Loading, Screen, Segmented, Txt } from '@/components/ui';
import { api, type Venue } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { space } from '@/lib/theme';
import { useApi } from '@/lib/useApi';

export default function Courts() {
  const { profile } = useAuth();
  const [mode, setMode] = useState<'map' | 'list'>('map');
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<Venue | null>(null);
  const { data, error, loading, reload } = useApi(
    () => api.venues({ city: profile?.city, query: q || undefined, lat: profile?.home_lat ?? 50.0875, lng: profile?.home_lng ?? 14.4213 }),
    [profile?.city, q],
  );
  return (
    <Screen refreshing={loading} onRefresh={reload} testID="screen-courts">
      <Header title="Kurty" subtitle={`Pickleball v ${profile?.city === 'Praha' ? 'Praze' : profile?.city ?? 'okolí'}`} />
      <Field label="Hledat" value={q} onChangeText={setQ} placeholder="Název, čtvrť, ulice…" testID="venue-search" />
      <Segmented testID="courts-mode" value={mode} onChange={setMode} options={[{ value: 'map', label: 'Mapa' }, { value: 'list', label: 'Seznam' }]} />
      <View style={{ height: space(3) }} />
      {error ? <ErrorBox message={error} onRetry={reload} /> : null}
      {!data && loading ? <Loading /> : null}
      {data && mode === 'map' && (
        <>
          <CourtMap venues={data} selectedId={sel?.id} onSelect={setSel} />
          {sel ? (
            <View style={{ marginTop: space(3) }}>
              <VenueRow v={data.find((v) => v.id === sel.id) ?? sel} />
              <Button title="Detail kurtu" kind="secondary" small onPress={() => router.push(`/venue/${sel.id}`)} />
            </View>
          ) : <Txt v="small" style={{ marginTop: space(2) }}>Klepněte na špendlík pro detail.</Txt>}
        </>
      )}
      {data && mode === 'list' && data.map((v) => <VenueRow key={v.id} v={v} />)}
    </Screen>
  );
}
