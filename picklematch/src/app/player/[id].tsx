import { useLocalSearchParams } from 'expo-router';
import React from 'react';

import { PlayerProfileView } from '@/components/PlayerProfile';
import { ErrorBox, Header, Loading, Screen } from '@/components/ui';
import { api } from '@/lib/api';
import { useApi } from '@/lib/useApi';

export default function Player() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error, loading, reload } = useApi(() => api.player(id), [id]);
  return (
    <Screen refreshing={loading} onRefresh={reload} testID="screen-player">
      <Header back title="Hráč" />
      {error ? <ErrorBox message={error} onRetry={reload} /> : null}
      {data ? <PlayerProfileView p={data} /> : <Loading />}
    </Screen>
  );
}
