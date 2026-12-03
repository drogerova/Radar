import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';

import { DateTimePicker } from '@/components/Pickers';
import { Button, Card, Chip, ErrorBox, Field, Header, Row, Screen, Section, Segmented, Txt } from '@/components/ui';
import { api, type EventKind, type TournamentFormat } from '@/lib/api';
import { whenLabel } from '@/lib/format';
import { space } from '@/lib/theme';

function Stepper({ label, value, set, min, max, step = 1 }: { label: string; value: number; set: (n: number) => void; min: number; max: number; step?: number }) {
  return (
    <Row style={{ marginBottom: 8 }}>
      <Txt v="bodyBold" style={{ flex: 1 }}>{label}</Txt>
      <Button title="−" kind="secondary" small onPress={() => set(Math.max(min, value - step))} />
      <Txt v="number" style={{ width: 40, textAlign: 'center' }}>{value}</Txt>
      <Button title="+" kind="secondary" small onPress={() => set(Math.min(max, value + step))} />
    </Row>
  );
}

export default function NewEvent() {
  const { clubId } = useLocalSearchParams<{ clubId: string }>();
  const [kind, setKind] = useState<EventKind>('tournament');
  const [format, setFormat] = useState<TournamentFormat>('rotating_partners');
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [start, setStart] = useState(() => { const d = new Date(); d.setDate(d.getDate() + 7); d.setHours(10, 0, 0, 0); return d; });
  const [capacity, setCapacity] = useState(12);
  const [courts, setCourts] = useState(2);
  const [rounds, setRounds] = useState(5);
  const [rated, setRated] = useState(true);
  const [target, setTarget] = useState(11);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    setBusy(true); setError(null);
    try {
      const r = await api.createEvent({ clubId, kind, format, title, description: desc, startsAt: start.toISOString(), capacity,
        courts, roundMinutes: 20, rated: kind === 'tournament' && rated, target, rounds: format === 'rotating_partners' ? rounds : null });
      router.replace(`/event/${r.id}`);
    } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };
  return (
    <Screen testID="screen-new-event">
      <Header back title="Nová akce" />
      <Segmented testID="event-kind" value={kind} onChange={setKind} options={[{ value: 'open_play', label: 'Otevřené hraní' }, { value: 'tournament', label: 'Turnaj' }]} />
      {kind === 'tournament' && (
        <View style={{ marginTop: space(3) }}>
          <Segmented testID="event-format" value={format} onChange={(f) => { setFormat(f); if (f === 'fixed_pairs' && capacity % 2) setCapacity(capacity + 1); }}
            options={[{ value: 'rotating_partners', label: 'Rotace spoluhráčů' }, { value: 'fixed_pairs', label: 'Stálé dvojice' }]} />
          <Txt v="small" style={{ marginTop: 6 }}>
            {format === 'rotating_partners' ? 'Každé kolo nový spoluhráč, body se počítají jednotlivcům.' : 'Hráči se hlásí ve dvojicích, hraje se každý s každým.'}
          </Txt>
        </View>
      )}
      <View style={{ height: space(4) }} />
      <Field label="Název" value={title} onChangeText={setTitle} testID="event-title" />
      <Field label="Popis" value={desc} onChangeText={setDesc} multiline />
      <Section title={`Začátek · ${whenLabel(start)}`}><DateTimePicker value={start} onChange={setStart} /></Section>
      <Section title="Kapacita a formát">
        <Card>
          <Stepper label="Kapacita hráčů" value={capacity} set={setCapacity} min={kind === 'tournament' ? 4 : 2} max={64} step={format === 'fixed_pairs' && kind === 'tournament' ? 2 : 1} />
          <Stepper label="Počet kurtů" value={courts} set={setCourts} min={1} max={12} />
          {kind === 'tournament' && format === 'rotating_partners' && <Stepper label="Počet kol" value={rounds} set={setRounds} min={1} max={12} />}
          {kind === 'tournament' && (
            <>
              <Row style={{ marginTop: 8 }}><Txt v="bodyBold" style={{ flex: 1 }}>Hraje se do</Txt>
                {[11, 15, 21].map((t) => <Chip key={t} label={String(t)} selected={target === t} onPress={() => setTarget(t)} />)}</Row>
              <Row style={{ marginTop: 8 }}><Txt v="bodyBold" style={{ flex: 1 }}>Hodnocené zápasy</Txt>
                <Chip label={rated ? 'Ano' : 'Ne'} selected={rated} onPress={() => setRated(!rated)} /></Row>
            </>
          )}
        </Card>
      </Section>
      {error ? <ErrorBox message={error} /> : null}
      <Button title="Vytvořit akci" onPress={save} loading={busy} disabled={title.trim().length < 3} style={{ marginTop: space(6) }} testID="event-save" />
    </Screen>
  );
}
