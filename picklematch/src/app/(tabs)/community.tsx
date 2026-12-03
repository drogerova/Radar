import { router } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';

import { LevelStepper } from '@/components/Pickers';
import { Avatar, Badge, Button, Card, DemoBadge, Empty, ErrorBox, Field, Header, Loading, Row, Screen, Segmented, Txt } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { level, whenLabel } from '@/lib/format';
import { colors, space } from '@/lib/theme';
import { useApi } from '@/lib/useApi';

const ROLE = { owner: 'Zakladatel', organizer: 'Organizátor', member: 'Člen' } as Record<string, string>;

export default function Community() {
  const [tab, setTab] = useState<'clubs' | 'players'>('clubs');
  return (
    <Screen testID="screen-community">
      <Header title="Komunita" right={tab === 'clubs' ? <Button title="Klub" icon="plus" small onPress={() => router.push('/club/new')} testID="new-club" /> : undefined} />
      <Segmented testID="community-tab" value={tab} onChange={setTab} options={[{ value: 'clubs', label: 'Kluby' }, { value: 'players', label: 'Hráči' }]} />
      <View style={{ height: space(4) }} />
      {tab === 'clubs' ? <Clubs /> : <Players />}
    </Screen>
  );
}

function Clubs() {
  const { data, error, loading, reload } = useApi(() => api.clubs(), []);
  if (!data && loading) return <Loading />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data?.length) return <Empty title="Zatím žádné kluby" text="Založte první komunitu ve svém městě." />;
  return (
    <>
      {data.map((c) => (
        <Card key={c.id} onPress={() => router.push(`/club/${c.id}`)} style={{ marginBottom: space(3) }} accent={c.accent_color} testID={`club-${c.name}`}>
          <Row gap={6} style={{ flexWrap: 'wrap' }}>
            <Txt v="h3" style={{ flexShrink: 1 }}>{c.name}</Txt>
            {c.is_demo && <DemoBadge />}
            {c.my_role && <Badge label={ROLE[c.my_role]} tone="primary" />}
          </Row>
          <Txt v="small" numberOfLines={2} style={{ marginTop: 4 }}>{c.description}</Txt>
          <Txt v="small" style={{ marginTop: 6, color: colors.ink }}>{c.members} členů{c.venue ? ` · ${c.venue}` : ''}</Txt>
          {c.next_event && <Txt v="small" style={{ color: colors.primary, marginTop: 2 }}>Další akce: {c.next_event.title}, {whenLabel(c.next_event.starts_at)}</Txt>}
        </Card>
      ))}
    </>
  );
}

function Players() {
  const { profile } = useAuth();
  const [q, setQ] = useState('');
  const [onlyCity, setOnlyCity] = useState(true);
  const [min, setMin] = useState<number | null>(null);
  const [max, setMax] = useState<number | null>(null);
  const { data, error, loading } = useApi(
    () => api.searchPlayers({ query: q, city: onlyCity ? profile?.city : undefined, min: min ?? undefined, max: max ?? undefined }),
    [q, onlyCity, min, max, profile?.city],
  );
  return (
    <>
      <Field label="Jméno" value={q} onChangeText={setQ} placeholder="Hledat hráče…" testID="players-search" />
      <Segmented value={onlyCity ? 'city' : 'all'} onChange={(v) => setOnlyCity(v === 'city')}
        options={[{ value: 'city', label: profile?.city ?? 'Moje město' }, { value: 'all', label: 'Všude' }]} />
      <Txt v="label" style={{ marginTop: space(3), marginBottom: 6 }}>Rating čtyřhry od / do</Txt>
      <Row>
        <View style={{ flex: 1 }}><LevelStepper value={min} onChange={setMin} allowEmpty emptyLabel="–" /></View>
        <View style={{ flex: 1 }}><LevelStepper value={max} onChange={setMax} allowEmpty emptyLabel="–" /></View>
      </Row>
      <View style={{ height: space(3) }} />
      {error ? <ErrorBox message={error} /> : null}
      {!data && loading ? <Loading /> : null}
      {data?.map((p) => (
        <Card key={p.id} onPress={() => router.push(`/player/${p.id}`)} style={{ marginBottom: 8 }} testID={`player-row-${p.display_name}`}>
          <Row gap={space(3)}>
            <Avatar name={p.display_name} color={p.avatar_color} />
            <View style={{ flex: 1 }}>
              <Row gap={6}><Txt v="bodyBold">{p.display_name}</Txt>{p.is_demo && <DemoBadge />}</Row>
              <Txt v="small">{p.city} · {p.doubles.matches_played + p.singles.matches_played} zápasů</Txt>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Txt v="number">{level(p.doubles.rating)}</Txt>
              <Txt v="small" style={{ fontSize: 11 }}>čtyřhra · {p.doubles.confidence} %</Txt>
            </View>
          </Row>
        </Card>
      ))}
      {data && !data.length ? <Empty title="Nikdo neodpovídá" icon="search" /> : null}
    </>
  );
}
