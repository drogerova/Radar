import * as Location from 'expo-location';
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';

import { MatchCardView } from '@/components/MatchCard';
import { Logo } from '@/components/Logo';
import { LevelStepper } from '@/components/Pickers';
import { Button, Card, Chip, Empty, ErrorBox, IconButton, Loading, Row, Screen, Segmented, Txt } from '@/components/ui';
import { api, type Format, type Venue } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { startOfDay } from '@/lib/format';
import { colors, space } from '@/lib/theme';
import { useApi } from '@/lib/useApi';

type When = 'any' | 'today' | 'tomorrow' | 'weekend' | 'week';
const CITY_CENTERS: Record<string, [number, number]> = { praha: [50.0875, 14.4213], brno: [49.1951, 16.6068], ostrava: [49.8209, 18.2625] };

function range(w: When): [string | null, string | null] {
  const t = startOfDay(new Date());
  const add = (d: number) => { const x = new Date(t); x.setDate(t.getDate() + d); return x; };
  switch (w) {
    case 'today': return [null, add(1).toISOString()];
    case 'tomorrow': return [add(1).toISOString(), add(2).toISOString()];
    case 'weekend': {
      const sat = (6 - t.getDay() + 7) % 7;
      const start = t.getDay() === 0 ? add(0) : add(sat);
      const end = t.getDay() === 0 ? add(1) : add(sat + 2);
      return [start < new Date() ? null : start.toISOString(), end.toISOString()];
    }
    case 'week': return [null, add(7).toISOString()];
    default: return [null, null];
  }
}

export default function Discover() {
  const { profile } = useAuth();
  const [format, setFormat] = useState<'all' | Format>('all');
  const [when, setWhen] = useState<When>('any');
  const [fitsMe, setFitsMe] = useState(false);
  const [radius, setRadius] = useState<number | null>(null);
  const [origin, setOrigin] = useState<{ lat: number; lng: number; label: string } | null>(null);
  const [showMore, setShowMore] = useState(false);
  const [minL, setMinL] = useState<number | null>(null);
  const [maxL, setMaxL] = useState<number | null>(null);
  const [venueId, setVenueId] = useState<string | null>(null);
  const [allCities, setAllCities] = useState(false);

  const city = allCities ? null : profile?.city ?? null;
  const home = useMemo(() => {
    if (profile?.home_lat && profile?.home_lng) return { lat: profile.home_lat, lng: profile.home_lng, label: 'domov' };
    const c = CITY_CENTERS[(profile?.city ?? '').toLowerCase()];
    return c ? { lat: c[0], lng: c[1], label: `centrum (${profile?.city})` } : null;
  }, [profile]);
  const point = origin ?? home;

  const [from, to] = range(when);
  const { data, error, loading, reload } = useApi(
    () => api.openMatches({
      city, from, to, format: format === 'all' ? null : format, fitsMe, min: minL, max: maxL, venueId,
      lat: point?.lat ?? null, lng: point?.lng ?? null, radiusKm: radius,
    }),
    [city, from, to, format, fitsMe, minL, maxL, venueId, point?.lat, point?.lng, radius],
  );
  const venues = useApi<Venue[]>(() => api.venues({ city: profile?.city ?? undefined }), [profile?.city]);

  const locate = async () => {
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') return;
      const pos = await Location.getCurrentPositionAsync({});
      setOrigin({ lat: pos.coords.latitude, lng: pos.coords.longitude, label: 'moje poloha' });
      setRadius((r) => r ?? 5);
    } catch { /* location unavailable – keep city centre */ }
  };

  return (
    <Screen refreshing={loading} onRefresh={reload} testID="screen-discover">
      <Row style={{ paddingTop: space(3), marginBottom: space(4) }}>
        <View style={{ flex: 1 }}><Logo size={34} /></View>
        <IconButton name="bell" label="Upozornění" testID="open-notifications" badge={profile?.unread_notifications}
          onPress={() => router.push('/notifications')} />
      </Row>

      <Card style={{ backgroundColor: colors.ink, borderColor: colors.ink }}>
        <Txt v="h2" style={{ color: colors.white }}>Ahoj {profile?.display_name.split(' ')[0]}, jdeme hrát?</Txt>
        <Txt v="small" style={{ color: '#B8C6C4', marginTop: 4 }}>
          Čtyřhra {Number(profile?.ratings?.doubles?.rating ?? 0).toFixed(2).replace('.', ',')} · dvouhra {Number(profile?.ratings?.singles?.rating ?? 0).toFixed(2).replace('.', ',')}
        </Txt>
        <Button kind="lime" title="Založit zápas" icon="plus" style={{ marginTop: space(4) }} testID="create-match" onPress={() => router.push('/match/new')} />
      </Card>

      <View style={{ marginTop: space(6) }}>
        <Row style={{ marginBottom: space(3) }}>
          <Txt v="h2" style={{ flex: 1 }}>Otevřené zápasy</Txt>
          <Chip label={showMore ? 'Méně' : 'Filtry'} icon="filter" onPress={() => setShowMore((s) => !s)} testID="toggle-filters" />
        </Row>
        <Segmented testID="filter-format" value={format} onChange={setFormat}
          options={[{ value: 'all', label: 'Vše' }, { value: 'doubles', label: 'Čtyřhra' }, { value: 'singles', label: 'Dvouhra' }]} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: space(3) }}>
          {([['any', 'Kdykoli'], ['today', 'Dnes'], ['tomorrow', 'Zítra'], ['weekend', 'Víkend'], ['week', '7 dní']] as [When, string][]).map(([k, l]) => (
            <Chip key={k} label={l} selected={when === k} onPress={() => setWhen(k)} testID={`when-${k}`} />
          ))}
          <Chip label="Pro mou úroveň" selected={fitsMe} onPress={() => setFitsMe((v) => !v)} testID="filter-fits" icon="check" />
        </ScrollView>
        {showMore && (
          <Card style={{ marginBottom: space(3) }} testID="filters-panel">
            <Txt v="label">Místo</Txt>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: space(2) }}>
              <Chip label={profile?.city ?? 'Moje město'} selected={!allCities} onPress={() => setAllCities(false)} />
              <Chip label="Všechna města" selected={allCities} onPress={() => setAllCities(true)} />
              <Chip label="Moje poloha" icon="pin" selected={origin?.label === 'moje poloha'} onPress={locate} />
            </ScrollView>
            <Txt v="small">Vzdálenost od: {point?.label ?? '—'}</Txt>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: space(2) }}>
              {[null, 3, 5, 10, 25].map((r) => (
                <Chip key={String(r)} label={r ? `do ${r} km` : 'Bez limitu'} selected={radius === r} onPress={() => setRadius(r)} testID={`radius-${r ?? 'any'}`} />
              ))}
            </ScrollView>
            <Txt v="label" style={{ marginTop: space(2) }}>Kurt</Txt>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: space(2) }}>
              <Chip label="Všechny" selected={!venueId} onPress={() => setVenueId(null)} />
              {(venues.data ?? []).map((v) => (
                <Chip key={v.id} label={v.name.replace(' (demo)', '')} selected={venueId === v.id} onPress={() => setVenueId(v.id)} />
              ))}
            </ScrollView>
            <Txt v="label" style={{ marginTop: space(2), marginBottom: 6 }}>Úroveň od – do</Txt>
            <LevelStepper value={minL} onChange={setMinL} allowEmpty testID="filter-min" />
            <View style={{ height: 8 }} />
            <LevelStepper value={maxL} onChange={setMaxL} allowEmpty testID="filter-max" />
          </Card>
        )}
        {error ? <ErrorBox message={error} onRetry={reload} /> : null}
        {!data && loading ? <Loading /> : null}
        {data && data.length === 0 ? (
          <Empty title="Žádný zápas neodpovídá filtrům" text="Zkuste jiný den, nebo založte vlastní zápas a doplňte sestavu."
            action={<Button title="Založit zápas" small onPress={() => router.push('/match/new')} />} />
        ) : null}
        {data?.map((m) => <MatchCardView key={m.id} match={m} testID={`open-match-${m.id}`} />)}
      </View>
    </Screen>
  );
}
