import { router } from 'expo-router';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { MatchCard as M } from '@/lib/api';
import { dayLabel, formatName, gamesText, level, levelRange, plural, timeLabel } from '@/lib/format';
import { colors, fonts, radius, space } from '@/lib/theme';
import { Icon } from './Icon';
import { Avatar, Badge, Card, DemoBadge, Row, Txt } from './ui';

export function SeatDots({ match, size = 30 }: { match: M; size?: number }) {
  const perTeam = match.capacity / 2;
  const team = (t: 1 | 2) =>
    Array.from({ length: perTeam }, (_, i) => match.players.find((p) => p.team === t && p.slot === i + 1) ?? null);
  const seat = (p: M['players'][number] | null, t: 1 | 2, i: number) =>
    p ? <Avatar key={`${t}${i}`} name={p.display_name} color={p.avatar_color} size={size} ring={t === 1 ? colors.team1 : colors.team2} />
      : <View key={`${t}${i}`} style={[styles.emptySeat, { width: size, height: size, borderRadius: size / 2 }]}><Icon name="plus" size={size * 0.45} color={colors.faint} /></View>;
  return (
    <Row gap={4}>
      {team(1).map((p, i) => seat(p, 1, i))}
      <Text style={styles.vs}>vs</Text>
      {team(2).map((p, i) => seat(p, 2, i))}
    </Row>
  );
}

export function resultBadge(m: Pick<M, 'result' | 'status'>, myTeam?: number | null) {
  if (m.status === 'cancelled') return <Badge label="Zrušeno" tone="danger" />;
  if (!m.result) return null;
  const s = m.result.status;
  if (s === 'confirmed') return <Badge label={`Výsledek ${gamesText(m.result.games)}`} tone="success" />;
  if (s === 'disputed') return <Badge label="Sporný výsledek" tone="danger" />;
  if (s === 'pending') {
    const mine = myTeam && myTeam !== m.result.submitted_team;
    return <Badge label={mine ? 'Čeká na vaše potvrzení' : 'Čeká na potvrzení'} tone="warning" />;
  }
  return null;
}

export function MatchCardView({ match, testID, showResult }: { match: M; testID?: string; showResult?: boolean }) {
  const free = match.free_slots;
  return (
    <Card onPress={() => router.push(`/match/${match.id}`)} testID={testID} style={{ marginBottom: space(3) }}
      accent={match.format === 'doubles' ? colors.primary : colors.coral}>
      <Row style={{ alignItems: 'flex-start' }} gap={space(3)}>
        <View style={styles.when}>
          <Text style={styles.whenDay}>{dayLabel(match.starts_at)}</Text>
          <Text style={styles.whenTime}>{timeLabel(match.starts_at)}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Row gap={6} style={{ flexWrap: 'wrap' }}>
            <Badge label={formatName(match.format)} tone={match.format === 'doubles' ? 'primary' : 'coral'} />
            <Badge label={levelRange(match.min_level, match.max_level)} />
            {!match.rated && <Badge label="Nehodnocený" />}
            {match.visibility === 'private' && <Badge label="Soukromý" tone="neutral" />}
            {match.is_demo && <DemoBadge />}
          </Row>
          <Txt v="h3" style={{ marginTop: 6 }} numberOfLines={1}>{match.venue?.name ?? 'Kurt'}</Txt>
          <Txt v="small" numberOfLines={1}>
            {[match.venue?.district, match.court_label, match.distance_km != null ? `${String(match.distance_km).replace('.', ',')} km` : null].filter(Boolean).join(' · ')}
          </Txt>
        </View>
      </Row>
      <Row style={{ marginTop: space(3), justifyContent: 'space-between' }}>
        <SeatDots match={match} />
        <View style={{ alignItems: 'flex-end' }}>
          {free > 0 && match.status === 'open' ? (
            <Text style={styles.free}>{free} {plural(free, 'volné místo', 'volná místa', 'volných míst')}</Text>
          ) : match.status === 'full' ? <Text style={[styles.free, { color: colors.muted }]}>Obsazeno</Text> : null}
          {match.avg_rating != null && <Txt v="small">Ø {level(match.avg_rating)}</Txt>}
        </View>
      </Row>
      {(showResult || match.needs_my_confirmation || match.result) && resultBadge(match) ? (
        <View style={{ marginTop: space(3) }}>{match.needs_my_confirmation ? <Badge label="Čeká na vaše potvrzení" tone="warning" /> : resultBadge(match)}</View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  when: { width: 64, paddingVertical: 8, borderRadius: radius.md, backgroundColor: colors.ink, alignItems: 'center' },
  whenDay: { color: colors.lime, fontFamily: fonts.bodyHeavy, fontSize: 11, textTransform: 'uppercase' },
  whenTime: { color: colors.white, fontFamily: fonts.display, fontSize: 20, marginTop: 1 },
  emptySeat: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.faint, alignItems: 'center', justifyContent: 'center' },
  vs: { fontFamily: fonts.bodyHeavy, fontSize: 11, color: colors.faint, marginHorizontal: 4 },
  free: { fontFamily: fonts.bodyHeavy, fontSize: 13, color: colors.primary },
});
