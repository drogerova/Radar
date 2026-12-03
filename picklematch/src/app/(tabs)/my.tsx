import { router } from 'expo-router';
import React from 'react';

import { MatchCardView } from '@/components/MatchCard';
import { Button, Empty, ErrorBox, Header, Loading, Screen, Section } from '@/components/ui';
import { api } from '@/lib/api';
import { useApi } from '@/lib/useApi';

export default function MyMatches() {
  const { data, error, loading, reload } = useApi(() => api.myMatches(), []);
  const empty = data && !data.upcoming.length && !data.needs_result.length && !data.invitations.length && !data.past.length;
  return (
    <Screen refreshing={loading} onRefresh={reload} testID="screen-my">
      <Header title="Moje zápasy" right={<Button title="Nový" icon="plus" small onPress={() => router.push('/match/new')} />} />
      {error ? <ErrorBox message={error} onRetry={reload} /> : null}
      {!data && loading ? <Loading /> : null}
      {empty ? <Empty title="Zatím žádné zápasy" text="Přidejte se do otevřeného zápasu nebo založte vlastní."
        action={<Button title="Najít zápas" small onPress={() => router.push('/')} />} /> : null}
      {!!data?.invitations.length && (
        <Section title="Pozvánky">
          {data.invitations.map((m) => <MatchCardView key={m.id} match={m} testID={`invite-${m.id}`} />)}
        </Section>
      )}
      {!!data?.needs_result.length && (
        <Section title="Čeká na výsledek">
          {data.needs_result.map((m) => <MatchCardView key={m.id} match={m} showResult testID={`needs-${m.id}`} />)}
        </Section>
      )}
      {!!data?.upcoming.length && (
        <Section title="Nadcházející">
          {data.upcoming.filter((m) => !data.needs_result.some((n) => n.id === m.id)).map((m) => <MatchCardView key={m.id} match={m} testID={`upcoming-${m.id}`} />)}
        </Section>
      )}
      {!!data?.past.length && (
        <Section title="Odehrané a zrušené">
          {data.past.map((m) => <MatchCardView key={m.id} match={m} showResult />)}
        </Section>
      )}
    </Screen>
  );
}
