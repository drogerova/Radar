import { router } from 'expo-router';
import React from 'react';

import { PlayerProfileView } from '@/components/PlayerProfile';
import { Button, Card, ErrorBox, Header, IconButton, Loading, Row, Screen, Section, Txt } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { space } from '@/lib/theme';
import { useApi } from '@/lib/useApi';

export default function Profile() {
  const { profile, signOut, refreshProfile } = useAuth();
  const { data, error, loading, reload } = useApi(async () => {
    refreshProfile();
    return api.player(profile!.id);
  }, [profile?.id]);
  return (
    <Screen refreshing={loading} onRefresh={reload} testID="screen-profile">
      <Header title="Profil" right={
        <Row>
          <IconButton name="bell" label="Upozornění" badge={profile?.unread_notifications} onPress={() => router.push('/notifications')} testID="profile-notifications" />
          <IconButton name="edit" label="Upravit profil" onPress={() => router.push('/onboarding')} testID="edit-profile" />
        </Row>
      } />
      {error ? <ErrorBox message={error} onRetry={reload} /> : null}
      {!data ? <Loading /> : <PlayerProfileView p={data} me />}
      <Section title="Jak funguje rating">
        <Card>
          <Txt v="small" style={{ color: '#10292B' }}>
            Po každém potvrzeném hodnoceném zápase porovnáme, kolik bodů jste získali, s tím, kolik se dalo čekat podle síly soupeřů.
            Těsná prohra se silnějšími vám rating nesníží tolik jako vysoká prohra se slabšími. Jistota roste s počtem zápasů a klesá při delší pauze.
            Dvouhra a čtyřhra mají oddělené ratingy.
          </Txt>
        </Card>
      </Section>
      <Button title="Odhlásit se" kind="danger" icon="logout" style={{ marginTop: space(6) }} onPress={signOut} testID="sign-out" />
    </Screen>
  );
}
