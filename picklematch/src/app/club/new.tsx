import { router } from 'expo-router';
import React, { useState } from 'react';

import { Button, Chip, ErrorBox, Field, Header, Row, Screen, Section, Segmented } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useApi } from '@/lib/useApi';

export default function NewClub() {
  const { profile } = useAuth();
  const venues = useApi(() => api.venues({ city: profile?.city }), [profile?.city]);
  const [name, setName] = useState('');
  const [city, setCity] = useState(profile?.city ?? 'Praha');
  const [desc, setDesc] = useState('');
  const [venueId, setVenueId] = useState<string | null>(null);
  const [open, setOpen] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    setBusy(true); setError(null);
    try { const r = await api.createClub({ name, city, description: desc, venueId, isOpen: open }); router.replace(`/club/${r.id}`); }
    catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };
  return (
    <Screen>
      <Header back title="Nový klub" />
      <Field label="Název" value={name} onChangeText={setName} testID="club-name" />
      <Field label="Město" value={city} onChangeText={setCity} />
      <Field label="Popis" value={desc} onChangeText={setDesc} multiline />
      <Segmented value={open ? 'open' : 'closed'} onChange={(v) => setOpen(v === 'open')}
        options={[{ value: 'open', label: 'Kdokoli se přidá' }, { value: 'closed', label: 'Jen na pozvání' }]} />
      <Section title="Domovský kurt">
        <Row style={{ flexWrap: 'wrap' }}>
          {(venues.data ?? []).map((v) => <Chip key={v.id} label={v.name.replace(' (demo)', '')} selected={venueId === v.id} onPress={() => setVenueId(v.id)} />)}
        </Row>
      </Section>
      {error ? <ErrorBox message={error} /> : null}
      <Button title="Založit klub" onPress={save} loading={busy} disabled={name.trim().length < 3} style={{ marginTop: 24 }} testID="club-save" />
    </Screen>
  );
}
