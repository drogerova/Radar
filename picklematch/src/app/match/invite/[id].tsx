import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';

import { PlayerPicker } from '@/components/PlayerPicker';
import { Button, ErrorBox, Header, Loading, Screen, Txt } from '@/components/ui';
import { api } from '@/lib/api';
import { space } from '@/lib/theme';
import { useApi } from '@/lib/useApi';

export default function Invite() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: m } = useApi(() => api.match(id), [id]);
  const [sel, setSel] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!m) return <Screen><Header back title="Pozvat hráče" /><Loading /></Screen>;
  const exclude = m.players.map((p) => p.id);
  const send = async () => {
    setBusy(true); setError(null);
    try { await api.invite(m.id, sel); router.back(); } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };
  return (
    <Screen testID="screen-invite">
      <Header back title="Pozvat hráče" subtitle={`Volná místa: ${m.free_slots}. Pozvaní dostanou upozornění a mohou se přidat i do soukromého zápasu.`} />
      <PlayerPicker selected={sel} exclude={exclude}
        onToggle={(p) => setSel((s) => (s.includes(p.id) ? s.filter((x) => x !== p.id) : [...s, p.id]))} />
      {error ? <ErrorBox message={error} /> : null}
      <Button title={`Poslat pozvánky (${sel.length})`} disabled={!sel.length} loading={busy} onPress={send} testID="send-invites" style={{ marginTop: space(4) }} />
      <Txt v="small" style={{ marginTop: space(2), textAlign: 'center' }}>Tip: zápas můžete sdílet i odkazem (ikona v detailu zápasu).</Txt>
    </Screen>
  );
}
