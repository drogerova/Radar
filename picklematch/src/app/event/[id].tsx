import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';

import { MatchCardView } from '@/components/MatchCard';
import { DateTimePicker } from '@/components/Pickers';
import { PlayerPicker } from '@/components/PlayerPicker';
import { Avatar, Badge, Button, Card, DemoBadge, Divider, ErrorBox, Header, Loading, Row, Screen, Section, Txt } from '@/components/ui';
import { api } from '@/lib/api';
import { level, longDate, timeLabel, whenLabel } from '@/lib/format';
import { colors, space } from '@/lib/theme';
import { useApi } from '@/lib/useApi';

const STATUS: Record<string, string> = { registration: 'Registrace otevřená', in_progress: 'Probíhá', completed: 'Skončeno', cancelled: 'Zrušeno' };

export default function EventScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: e, error, loading, reload } = useApi(() => api.event(id), [id]);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [partner, setPartner] = useState<string | null>(null);
  const [pickPartner, setPickPartner] = useState(false);
  const [newTime, setNewTime] = useState<Date | null>(null);
  if (!e) return <Screen><Header back title="Akce" />{error ? <ErrorBox message={error} onRetry={reload} /> : <Loading />}</Screen>;
  const act = async (k: string, fn: () => Promise<unknown>) => {
    setBusy(k); setErr(null);
    try { await fn(); await reload(); } catch (x: any) { setErr(x.message); } finally { setBusy(null); }
  };
  const pairs = e.tournament_format === 'fixed_pairs';
  const kindLabel = e.kind === 'open_play' ? 'Otevřené hraní' : pairs ? 'Turnaj stálých dvojic' : 'Turnaj s rotací spoluhráčů';
  const registered = e.registrations.filter((r) => r.status === 'registered');
  const waitlist = e.registrations.filter((r) => r.status === 'waitlisted');

  return (
    <Screen refreshing={loading} onRefresh={reload} testID="screen-event">
      <Header back title={e.title} subtitle={`${e.club.name} · ${longDate(e.starts_at)} ${timeLabel(e.starts_at)}`} />
      <Row gap={6} style={{ flexWrap: 'wrap' }}>
        <Badge label={kindLabel} tone={e.kind === 'tournament' ? 'coral' : 'primary'} />
        <Badge label={STATUS[e.status]} tone={e.status === 'registration' ? 'lime' : 'neutral'} />
        {e.rated && <Badge label="Hodnocené" tone="lime" />}
        {e.is_demo && <DemoBadge />}
      </Row>
      {e.description ? <Txt style={{ marginTop: space(3) }}>{e.description}</Txt> : null}
      <Card style={{ marginTop: space(3) }}>
        <Txt v="bodyBold">{e.venue?.name ?? 'Místo upřesníme'}</Txt>
        <Txt v="small">{e.courts} kurty · kola po {e.round_minutes} min · hraje se do {e.target_points}</Txt>
        <Txt v="h2" style={{ marginTop: space(2) }} testID="event-capacity">{e.used}/{e.capacity} hráčů</Txt>
        {waitlist.length > 0 && <Txt v="small">{waitlist.length} náhradníků</Txt>}
      </Card>
      {err ? <ErrorBox message={err} /> : null}

      {e.status === 'registration' && (
        <View style={{ marginTop: space(3), gap: 8 }}>
          {e.my_registration ? (
            <Card style={{ backgroundColor: colors.limeSoft }}>
              <Txt v="bodyBold">{e.my_registration.status === 'registered' ? 'Jste přihlášeni ✓' : 'Jste na seznamu náhradníků'}</Txt>
              <Button title="Odhlásit se" kind="danger" small style={{ marginTop: 8, alignSelf: 'flex-start' }} loading={busy === 'w'} onPress={() => act('w', () => api.withdrawEvent(e.id))} testID="event-withdraw" />
            </Card>
          ) : pairs ? (
            pickPartner ? (
              <Card>
                <Txt v="h3">Vyberte spoluhráče</Txt>
                <PlayerPicker single selected={partner ? [partner] : []} onToggle={(p) => setPartner(partner === p.id ? null : p.id)} />
                <Button title="Přihlásit dvojici" disabled={!partner} loading={busy === 'r'} style={{ marginTop: 8 }} testID="event-register-pair"
                  onPress={() => act('r', async () => { await api.registerEvent(e.id, partner); setPickPartner(false); })} />
              </Card>
            ) : <Button title="Přihlásit dvojici" icon="people" onPress={() => setPickPartner(true)} testID="event-register" />
          ) : (
            <Button title={e.used >= e.capacity ? 'Přihlásit se jako náhradník' : 'Přihlásit se'} icon="plus" loading={busy === 'r'}
              onPress={() => act('r', () => api.registerEvent(e.id))} testID="event-register" />
          )}
        </View>
      )}

      {e.is_organizer && e.status !== 'cancelled' && e.status !== 'completed' && (
        <Section title="Správa akce">
          <Card testID="organizer-panel">
            <Row style={{ marginBottom: 8 }}>
              <Txt v="bodyBold" style={{ flex: 1 }}>Kapacita</Txt>
              <Button title="−" kind="secondary" small onPress={() => act('c-', () => api.updateEvent(e.id, { capacity: e.capacity - (pairs ? 2 : 1) }))} />
              <Txt v="number" style={{ width: 40, textAlign: 'center' }}>{e.capacity}</Txt>
              <Button title="+" kind="secondary" small testID="capacity-inc" onPress={() => act('c+', () => api.updateEvent(e.id, { capacity: e.capacity + (pairs ? 2 : 1) }))} />
            </Row>
            {newTime ? (
              <>
                <DateTimePicker value={newTime} onChange={setNewTime} />
                <Row style={{ marginTop: 8 }}>
                  <Button title="Zpět" kind="secondary" small onPress={() => setNewTime(null)} />
                  <Button title={`Přesunout na ${whenLabel(newTime)}`} small loading={busy === 't'}
                    onPress={() => act('t', async () => { await api.updateEvent(e.id, { startsAt: newTime.toISOString() }); setNewTime(null); })} />
                </Row>
              </>
            ) : <Button title="Změnit čas (upozorní hráče)" kind="secondary" small icon="clock" onPress={() => setNewTime(new Date(e.starts_at))} />}
            <Divider />
            {e.kind === 'tournament' && e.status === 'registration' && (
              <Button title="Spustit turnaj a vygenerovat rozpis" icon="trophy" loading={busy === 's'} testID="start-event"
                onPress={() => act('s', () => api.startEvent(e.id))} />
            )}
            {e.status === 'in_progress' && <Button title="Ukončit turnaj" kind="secondary" loading={busy === 'f'} onPress={() => act('f', () => api.finishEvent(e.id))} />}
            <Button title="Zrušit akci" kind="danger" small style={{ marginTop: 8 }} loading={busy === 'x'} onPress={() => act('x', () => api.cancelEvent(e.id))} />
          </Card>
        </Section>
      )}

      {e.standings.length > 0 && e.status !== 'registration' && (
        <Section title="Pořadí">
          <Card testID="standings">
            <Row><Txt v="label" style={{ flex: 1 }}>{pairs ? 'Dvojice' : 'Hráč'}</Txt><Txt v="label" style={{ width: 44, textAlign: 'center' }}>V–P</Txt><Txt v="label" style={{ width: 44, textAlign: 'right' }}>+/−</Txt></Row>
            {e.standings.map((s, i) => (
              <Row key={s.unit_id} style={{ marginTop: 8 }}>
                <Txt v="bodyBold" style={{ flex: 1 }} numberOfLines={1}>{i + 1}. {s.names.join(' & ')}</Txt>
                <Txt style={{ width: 44, textAlign: 'center' }}>{s.wins}–{s.losses}</Txt>
                <Txt v="bodyBold" style={{ width: 44, textAlign: 'right', color: s.diff >= 0 ? colors.success : colors.danger }}>{s.diff > 0 ? '+' : ''}{s.diff}</Txt>
              </Row>
            ))}
          </Card>
        </Section>
      )}

      {e.rounds.length > 0 && e.rounds.map((r) => (
        <Section key={r.round} title={`Kolo ${r.round} · ${timeLabel(r.matches[0]?.starts_at ?? e.starts_at)}`}>
          {r.matches.map((m) => <MatchCardView key={m.id} match={m} showResult />)}
        </Section>
      ))}

      <Section title={`Přihlášení (${registered.length}${pairs ? ' dvojic' : ''})`}>
        {[...registered, ...waitlist].map((r) => (
          <Card key={r.id} style={{ marginBottom: 8 }}>
            <Row>
              <Avatar name={r.player.display_name} color={r.player.avatar_color} size={32} />
              <View style={{ flex: 1 }}>
                <Txt v="bodyBold">{r.player.display_name}{r.partner ? ` & ${r.partner.display_name}` : ''}</Txt>
                <Txt v="small">{level(r.player.rating)}{r.partner ? ` / ${level(r.partner.rating)}` : ''}{r.status === 'waitlisted' ? ' · náhradník' : ''}</Txt>
              </View>
              {e.is_organizer && e.status === 'registration' && (
                <Row gap={4}>
                  {r.status === 'waitlisted' && <Button title="Přijmout" small kind="secondary" onPress={() => act(`p${r.id}`, () => api.manageRegistration(r.id, 'promote'))} />}
                  <Button title="Odebrat" small kind="danger" onPress={() => act(`d${r.id}`, () => api.manageRegistration(r.id, 'remove'))} />
                </Row>
              )}
            </Row>
          </Card>
        ))}
        {!e.registrations.length && <Txt v="small">Zatím nikdo.</Txt>}
      </Section>
      <Button title={`Klub ${e.club.name}`} kind="ghost" onPress={() => router.push(`/club/${e.club.id}`)} />
    </Screen>
  );
}
