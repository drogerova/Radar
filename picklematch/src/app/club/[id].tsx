import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';

import {
  Avatar, Badge, Button, Card, DemoBadge, Divider, ErrorBox, Field, Header, Loading, Row, Screen, Section, Segmented, Txt,
} from '@/components/ui';
import { api } from '@/lib/api';
import { level, relTime, whenLabel } from '@/lib/format';
import { colors, space } from '@/lib/theme';
import { useApi } from '@/lib/useApi';

const ROLE: Record<string, string> = { owner: 'Zakladatel', organizer: 'Organizátor', member: 'Člen' };
const KIND = (e: { kind: string; tournament_format: string | null }) =>
  e.kind === 'open_play' ? 'Otevřené hraní' : e.tournament_format === 'fixed_pairs' ? 'Turnaj dvojic' : 'Turnaj s rotací';

export default function ClubScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: c, error, loading, reload } = useApi(() => api.club(id), [id]);
  const [tab, setTab] = useState<'feed' | 'events' | 'ladder' | 'members'>('feed');
  const [post, setPost] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  if (!c) return <Screen><Header back title="Klub" />{error ? <ErrorBox message={error} onRetry={reload} /> : <Loading />}</Screen>;
  const act = async (k: string, fn: () => Promise<unknown>) => {
    setBusy(k); setErr(null);
    try { await fn(); await reload(); } catch (e: any) { setErr(e.message); } finally { setBusy(null); }
  };
  const isOrg = c.my_role === 'owner' || c.my_role === 'organizer';
  return (
    <Screen refreshing={loading} onRefresh={reload} testID="screen-club">
      <Header back title={c.name} subtitle={`${c.city} · ${c.member_count} členů${c.venue ? ` · ${c.venue.name}` : ''}`} />
      <Row gap={6} style={{ marginBottom: space(3), flexWrap: 'wrap' }}>
        {c.is_demo && <DemoBadge />}
        <Badge label={c.is_open ? 'Otevřený klub' : 'Na pozvání'} />
        {c.my_role && <Badge label={ROLE[c.my_role]} tone="primary" />}
      </Row>
      {c.description ? <Txt>{c.description}</Txt> : null}
      <Row style={{ marginTop: space(4) }}>
        {!c.my_role && c.is_open && <Button title="Stát se členem" icon="plus" style={{ flex: 1 }} testID="join-club" loading={busy === 'join'} onPress={() => act('join', () => api.joinClub(c.id))} />}
        {c.my_role && c.my_role !== 'owner' && <Button title="Opustit klub" kind="danger" small loading={busy === 'leave'} onPress={() => act('leave', () => api.leaveClub(c.id))} />}
        {isOrg && <Button title="Nová akce" icon="calendar" small style={{ flex: 1 }} testID="new-event" onPress={() => router.push({ pathname: '/event/new', params: { clubId: c.id } })} />}
      </Row>
      {err ? <ErrorBox message={err} /> : null}
      <View style={{ height: space(4) }} />
      <Segmented testID="club-tab" value={tab} onChange={setTab} options={[
        { value: 'feed', label: 'Příspěvky' }, { value: 'events', label: 'Akce' }, { value: 'ladder', label: 'Žebříček' }, { value: 'members', label: 'Členové' },
      ]} />

      {tab === 'feed' && (
        <Section title="Nástěnka">
          {c.my_role && (
            <Card style={{ marginBottom: space(3) }}>
              <Field label="Nový příspěvek" value={post} onChangeText={setPost} multiline placeholder="Napište klubu…" testID="post-body" />
              <Button title="Publikovat" small disabled={!post.trim()} loading={busy === 'post'} testID="post-send"
                onPress={() => act('post', async () => { await api.post(c.id, post); setPost(''); })} />
            </Card>
          )}
          {c.posts.map((p) => (
            <Card key={p.id} style={{ marginBottom: 8 }} accent={p.pinned ? colors.lime : undefined}>
              <Row>
                <Avatar name={p.author} color={p.avatar_color} size={32} />
                <View style={{ flex: 1 }}><Txt v="bodyBold">{p.author}</Txt><Txt v="small" style={{ fontSize: 11 }}>{relTime(p.created_at)}{p.pinned ? ' · připnuto' : ''}</Txt></View>
              </Row>
              <Txt style={{ marginTop: 8 }}>{p.body}</Txt>
            </Card>
          ))}
          {!c.posts.length && <Txt v="small">Zatím tu nic není.</Txt>}
        </Section>
      )}

      {tab === 'events' && (
        <Section title="Akce klubu">
          {c.events.map((e) => (
            <Card key={e.id} onPress={() => router.push(`/event/${e.id}`)} style={{ marginBottom: 8 }} accent={e.kind === 'tournament' ? colors.coral : colors.primary} testID={`event-${e.title}`}>
              <Row gap={6}><Badge label={KIND(e)} tone={e.kind === 'tournament' ? 'coral' : 'primary'} />{e.status !== 'registration' && <Badge label={{ in_progress: 'Probíhá', completed: 'Skončeno', cancelled: 'Zrušeno' }[e.status] ?? e.status} />}</Row>
              <Txt v="h3" style={{ marginTop: 6 }}>{e.title}</Txt>
              <Txt v="small">{whenLabel(e.starts_at)}{e.venue ? ` · ${e.venue}` : ''} · {e.registered}/{e.capacity} hráčů</Txt>
            </Card>
          ))}
          {!c.events.length && <Txt v="small">Žádné nadcházející akce.</Txt>}
        </Section>
      )}

      {tab === 'ladder' && (
        <Section title="Žebříček – čtyřhra (PMR)">
          <Card testID="leaderboard">
            {c.leaderboard.map((p, i) => (
              <Pressable key={p.player_id} onPress={() => router.push(`/player/${p.player_id}`)}>
                {i > 0 && <Divider />}
                <Row>
                  <Txt v="number" style={{ width: 28, color: i < 3 ? colors.primary : colors.muted }}>{i + 1}.</Txt>
                  <Avatar name={p.display_name} color={p.avatar_color} size={32} />
                  <View style={{ flex: 1 }}>
                    <Txt v="bodyBold">{p.display_name}</Txt>
                    <Txt v="small" style={{ fontSize: 11 }}>{p.wins}–{p.losses} · jistota {p.confidence} %{p.confidence < 30 ? ' · předběžný' : ''}</Txt>
                  </View>
                  <Txt v="number">{level(p.rating)}</Txt>
                </Row>
              </Pressable>
            ))}
          </Card>
        </Section>
      )}

      {tab === 'members' && (
        <Section title={`Členové (${c.member_count})`}>
          {c.members.map((m) => (
            <Card key={m.id} style={{ marginBottom: 8 }} onPress={() => router.push(`/player/${m.id}`)}>
              <Row>
                <Avatar name={m.display_name} color={m.avatar_color} size={34} />
                <View style={{ flex: 1 }}><Txt v="bodyBold">{m.display_name}</Txt><Txt v="small">{ROLE[m.role ?? 'member']}</Txt></View>
                {c.my_role === 'owner' && m.role !== 'owner' && (
                  <Button small kind="secondary" title={m.role === 'organizer' ? 'Odebrat roli' : 'Organizátor'}
                    onPress={() => act(`role${m.id}`, () => api.setRole(c.id, m.id, m.role === 'organizer' ? 'member' : 'organizer'))} />
                )}
              </Row>
            </Card>
          ))}
        </Section>
      )}
    </Screen>
  );
}
