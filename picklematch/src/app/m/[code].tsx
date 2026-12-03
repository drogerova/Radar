import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';

import { Button, Card, ErrorBox, Header, Loading, Screen, Txt } from '@/components/ui';
import { MatchCardView } from '@/components/MatchCard';
import { api } from '@/lib/api';
import { space } from '@/lib/theme';
import { useApi } from '@/lib/useApi';

/** Landing for shared links: /m/<share_code>. */
export default function SharedMatch() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const { data: m, error } = useApi(() => api.match(null, code), [code]);
  const [busy, setBusy] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  if (!m) return <Screen><Header back title="Pozvánka do zápasu" />{error ? <ErrorBox message={error} /> : <Loading />}</Screen>;
  const join = async () => {
    setBusy(true); setJoinError(null);
    try { await api.joinMatch(m.id, undefined, code); router.replace(`/match/${m.id}`); }
    catch (e: any) { setJoinError(e.message); } finally { setBusy(false); }
  };
  return (
    <Screen>
      <Header back title="Pozvánka do zápasu" />
      <MatchCardView match={m} />
      {m.me.team != null ? (
        <Button title="Otevřít zápas" onPress={() => router.replace(`/match/${m.id}`)} />
      ) : m.free_slots > 0 ? (
        <Button title="Přidat se" onPress={join} loading={busy} testID="join-shared" />
      ) : (
        <Card><Txt>Zápas je už plný.</Txt></Card>
      )}
      {joinError ? <ErrorBox message={joinError} /> : null}
      <Txt v="small" style={{ marginTop: space(3) }}>Odkaz vám poslal někdo z hráčů zápasu.</Txt>
    </Screen>
  );
}
