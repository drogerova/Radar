import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';

import { DateTimePicker, LevelStepper } from '@/components/Pickers';
import { PlayerPicker } from '@/components/PlayerPicker';
import { Button, Card, Chip, ErrorBox, Field, Header, Row, Screen, Section, Segmented, Txt } from '@/components/ui';
import { api, type Format } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { whenLabel } from '@/lib/format';
import { colors, space } from '@/lib/theme';
import { useApi } from '@/lib/useApi';

function defaultStart() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(18, 0, 0, 0);
  return d;
}

export default function NewMatch() {
  const { venueId: presetVenue } = useLocalSearchParams<{ venueId?: string }>();
  const { profile } = useAuth();
  const venues = useApi(() => api.venues({ city: profile?.city }), [profile?.city]);
  const [format, setFormat] = useState<Format>('doubles');
  const [visibility, setVisibility] = useState<'public' | 'private'>('public');
  const [venueId, setVenueId] = useState<string | null>(presetVenue ?? null);
  const [court, setCourt] = useState('');
  const [start, setStart] = useState<Date>(defaultStart());
  const [duration, setDuration] = useState(90);
  const myLevel = Number(profile?.ratings?.[format]?.rating ?? 3);
  const [minL, setMinL] = useState<number | null>(null);
  const [maxL, setMaxL] = useState<number | null>(null);
  const [rated, setRated] = useState(true);
  const [bestOf, setBestOf] = useState<1 | 3>(1);
  const [target, setTarget] = useState<11 | 15 | 21>(11);
  const [winBy, setWinBy] = useState<1 | 2>(2);
  const [notes, setNotes] = useState('');
  const [invite, setInvite] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const suggestLevel = () => {
    setMinL(Math.max(2, Math.round((myLevel - 0.5) * 4) / 4));
    setMaxL(Math.min(6, Math.round((myLevel + 0.5) * 4) / 4));
  };

  const submit = async () => {
    if (!venueId) return setError('Vyberte kurt.');
    setBusy(true); setError(null);
    try {
      const r = await api.createMatch({
        format, visibility, venueId, startsAt: start.toISOString(), courtLabel: court, durationMin: duration,
        min: minL, max: maxL, rated, bestOf, target, winBy, notes, inviteIds: invite,
      });
      router.replace(`/match/${r.id}`);
    } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };

  return (
    <Screen testID="screen-new-match">
      <Header back title="Nový zápas" />
      <Segmented testID="new-format" value={format} onChange={(f) => { setFormat(f); setInvite([]); }}
        options={[{ value: 'doubles', label: 'Čtyřhra (4)' }, { value: 'singles', label: 'Dvouhra (2)' }]} />
      <View style={{ height: space(3) }} />
      <Segmented testID="new-visibility" value={visibility} onChange={setVisibility}
        options={[{ value: 'public', label: 'Veřejný' }, { value: 'private', label: 'Soukromý' }]} />
      <Txt v="small" style={{ marginTop: 6 }}>
        {visibility === 'public' ? 'Zápas uvidí ostatní hráči a mohou se přidat na volná místa.' : 'Přidat se půjde jen na pozvánku nebo přes sdílený odkaz.'}
      </Txt>

      <Section title={`Kdy · ${whenLabel(start)}`}>
        <DateTimePicker value={start} onChange={setStart} allowPast testID="new-when" />
        <Row style={{ marginTop: space(3) }}>
          {[60, 90, 120].map((d) => <Chip key={d} label={`${d} min`} selected={duration === d} onPress={() => setDuration(d)} />)}
        </Row>
      </Section>

      <Section title="Kde">
        {(venues.data ?? []).map((v) => (
          <Pressable key={v.id} onPress={() => setVenueId(v.id)} testID={`venue-${v.name}`}
            style={{
              padding: space(3), borderRadius: 14, borderWidth: 1.5, marginBottom: 8,
              borderColor: venueId === v.id ? colors.primary : colors.line, backgroundColor: venueId === v.id ? colors.primarySoft : colors.surface,
            }}>
            <Txt v="bodyBold">{v.name}</Txt>
            <Txt v="small">{v.district} · {v.courts_count} kurty · {v.indoor ? 'hala' : 'venku'}</Txt>
          </Pressable>
        ))}
        <Field label="Kurt (nepovinné)" value={court} onChangeText={setCourt} placeholder="např. Kurt 2" />
      </Section>

      <Section title="Požadovaná úroveň" action={<Button title="Podle mě" kind="ghost" small onPress={suggestLevel} testID="suggest-level" />}>
        <Txt v="small" style={{ marginBottom: 6 }}>Od</Txt>
        <LevelStepper value={minL} onChange={setMinL} allowEmpty testID="new-min" />
        <Txt v="small" style={{ marginVertical: 6 }}>Do</Txt>
        <LevelStepper value={maxL} onChange={setMaxL} allowEmpty testID="new-max" />
      </Section>

      <Section title="Pravidla a hodnocení">
        <Card>
          <Row style={{ justifyContent: 'space-between' }}>
            <View style={{ flex: 1 }}>
              <Txt v="bodyBold">Hodnocený zápas</Txt>
              <Txt v="small">Potvrzený výsledek změní rating hráčů.</Txt>
            </View>
            <Chip label={rated ? 'Ano' : 'Ne'} selected={rated} onPress={() => setRated((r) => !r)} testID="new-rated" />
          </Row>
          <Txt v="label" style={{ marginTop: space(4), marginBottom: 6 }}>Počet her</Txt>
          <Segmented testID="new-bestof" value={bestOf} onChange={setBestOf} options={[{ value: 1, label: 'Jedna hra' }, { value: 3, label: 'Na 2 vítězné' }]} />
          <Txt v="label" style={{ marginTop: space(4), marginBottom: 6 }}>Hraje se do</Txt>
          <Segmented testID="new-target" value={target} onChange={setTarget} options={[{ value: 11, label: '11' }, { value: 15, label: '15' }, { value: 21, label: '21' }]} />
          <Txt v="label" style={{ marginTop: space(4), marginBottom: 6 }}>Rozdíl na výhru</Txt>
          <Segmented testID="new-winby" value={winBy} onChange={setWinBy} options={[{ value: 2, label: 'o 2 body' }, { value: 1, label: 'o 1 bod' }]} />
        </Card>
      </Section>

      <Section title={`Pozvat spoluhráče (${invite.length}/${format === 'doubles' ? 3 : 1})`}>
        <PlayerPicker selected={invite} max={format === 'doubles' ? 3 : 1}
          onToggle={(p) => setInvite((s) => (s.includes(p.id) ? s.filter((x) => x !== p.id) : [...s, p.id]))} />
      </Section>

      <Field label="Poznámka" value={notes} onChangeText={setNotes} multiline style={{ marginTop: space(6) }} placeholder="Míče, parkování, půjčení pálek…" />
      {error ? <ErrorBox message={error} /> : null}
      <Button title="Založit zápas" onPress={submit} loading={busy} testID="submit-match" />
    </Screen>
  );
}
