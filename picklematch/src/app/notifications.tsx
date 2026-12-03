import { router } from 'expo-router';
import React from 'react';
import { View } from 'react-native';

import { Icon, type IconName } from '@/components/Icon';
import { Button, Card, Empty, ErrorBox, Header, Loading, Row, Screen, Txt } from '@/components/ui';
import { api, type Notification } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { relTime } from '@/lib/format';
import { colors, space } from '@/lib/theme';
import { useApi } from '@/lib/useApi';

const ICON: Record<string, IconName> = {
  invite: 'people', time_change: 'clock', result_pending: 'trophy', result_confirmed: 'check', result_disputed: 'shield',
  match_cancelled: 'close', event_update: 'calendar', player_joined: 'plus', player_left: 'user',
};

export default function Notifications() {
  const { refreshProfile } = useAuth();
  const { data, error, loading, reload } = useApi(() => api.notifications(), []);
  const open = async (n: Notification) => {
    if (!n.read_at) { await api.markRead([n.id]).catch(() => {}); refreshProfile(); }
    if (n.match_id) router.push(`/match/${n.match_id}`);
    else if (n.event_id) router.push(`/event/${n.event_id}`);
    else if (n.club_id) router.push(`/club/${n.club_id}`);
  };
  return (
    <Screen refreshing={loading} onRefresh={reload} testID="screen-notifications">
      <Header back title="Upozornění" right={<Button title="Vše přečteno" kind="ghost" small onPress={async () => { await api.markRead(); await reload(); refreshProfile(); }} />} />
      {error ? <ErrorBox message={error} onRetry={reload} /> : null}
      {!data && loading ? <Loading /> : null}
      {data && !data.length ? <Empty icon="bell" title="Žádná upozornění" text="Ozveme se, když vás někdo pozve, změní čas nebo bude čekat na potvrzení výsledku." /> : null}
      {data?.map((n) => (
        <Card key={n.id} onPress={() => open(n)} style={{ marginBottom: 8, opacity: n.read_at ? 0.65 : 1 }} accent={n.read_at ? undefined : colors.coral} testID={`notif-${n.type}`}>
          <Row style={{ alignItems: 'flex-start' }} gap={space(3)}>
            <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={ICON[n.type] ?? 'bell'} size={18} color={colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Txt v="bodyBold">{n.title}</Txt>
              {n.body ? <Txt v="small">{n.body}</Txt> : null}
              <Txt v="small" style={{ fontSize: 11, marginTop: 2 }}>{relTime(n.created_at)}</Txt>
            </View>
          </Row>
        </Card>
      ))}
    </Screen>
  );
}
