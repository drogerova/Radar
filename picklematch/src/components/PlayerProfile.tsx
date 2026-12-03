import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import type { Format, PlayerDetail } from '@/lib/api';
import { dayLabel, delta, gamesText, level } from '@/lib/format';
import { colors, fonts, space } from '@/lib/theme';
import { levelHint } from './Pickers';
import { RatingChart } from './RatingChart';
import { Avatar, Badge, Card, DemoBadge, Divider, Row, Section, Segmented, Stat, Txt } from './ui';

export function PlayerProfileView({ p, me = false }: { p: PlayerDetail; me?: boolean }) {
  const [format, setFormat] = useState<Format>(
    (p.ratings.singles?.matches_played ?? 0) > (p.ratings.doubles?.matches_played ?? 0) ? 'singles' : 'doubles');
  const r = p.ratings[format];
  const hist = p.history.filter((h) => h.format === format);
  const points = hist.length
    ? [{ t: 'start', v: Number(hist[0].rating_before) }, ...hist.map((h) => ({ t: h.played_at, v: Number(h.rating_after), won: h.won }))]
    : [];
  const pct = r.matches_played ? Math.round((r.wins / r.matches_played) * 100) : 0;
  return (
    <View>
      <Row gap={space(4)} style={{ marginTop: space(2) }}>
        <Avatar name={p.profile.display_name} color={p.profile.avatar_color} size={72} ring={colors.lime} />
        <View style={{ flex: 1 }}>
          <Row gap={6} style={{ flexWrap: 'wrap' }}>
            <Txt v="h2">{p.profile.display_name}</Txt>
            {p.profile.is_demo && <DemoBadge />}
          </Row>
          <Txt v="small">{p.profile.city}{p.clubs.length ? ` · ${p.clubs.map((c) => c.name).join(', ')}` : ''}</Txt>
          {p.profile.bio ? <Txt v="small" style={{ marginTop: 4, color: colors.ink }}>{p.profile.bio}</Txt> : null}
        </View>
      </Row>

      <Segmented testID="profile-format" value={format} onChange={setFormat}
        options={[{ value: 'doubles', label: 'Čtyřhra' }, { value: 'singles', label: 'Dvouhra' }]} />

      <Card style={{ marginTop: space(3), backgroundColor: colors.ink, borderColor: colors.ink }} testID="rating-card">
        <Row style={{ alignItems: 'flex-end' }}>
          <View style={{ flex: 1 }}>
            <Txt v="label" style={{ color: '#9FB3B0' }}>PickleMatch rating · {format === 'doubles' ? 'čtyřhra' : 'dvouhra'}</Txt>
            <Text testID="rating-value" style={{ fontFamily: fonts.display, fontSize: 52, color: colors.lime, lineHeight: 58 }}>{level(r.rating, 3)}</Text>
            <Txt v="small" style={{ color: '#C9D5D3' }}>{levelHint(Number(r.rating))}</Txt>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Txt v="label" style={{ color: '#9FB3B0' }}>Jistota</Txt>
            <Text style={{ fontFamily: fonts.display, fontSize: 26, color: colors.white }}>{r.confidence} %</Text>
            <View style={{ width: 90, height: 6, borderRadius: 3, backgroundColor: '#2A4547', marginTop: 4 }}>
              <View style={{ width: `${r.confidence}%`, height: 6, borderRadius: 3, backgroundColor: colors.lime }} />
            </View>
          </View>
        </Row>
        <Txt v="small" style={{ color: '#9FB3B0', marginTop: space(3), fontSize: 11 }}>
          Vlastní rating PickleMatch, nejde o oficiální DUPR.{r.confidence < 40 ? ' Nízká jistota = rating se po zápasech mění rychleji.' : ''}
        </Txt>
      </Card>

      <Card style={{ marginTop: space(3) }}>
        <Row>
          <Stat label="Zápasy" value={String(r.matches_played)} />
          <Stat label="Bilance" value={`${r.wins}–${r.losses}`} sub={r.matches_played ? `${pct} % výher` : undefined} />
          <Stat label="Start" value={level(r.initial_rating ?? r.rating)} />
        </Row>
      </Card>

      <Section title="Vývoj ratingu">
        <Card><RatingChart points={points} /></Card>
      </Section>

      <Section title={`Historie (${hist.length})`}>
        {hist.length === 0 && <Txt v="small">{me ? 'Zatím žádný hodnocený zápas. Přidejte se do některého!' : 'Zatím žádný hodnocený zápas.'}</Txt>}
        {[...hist].reverse().map((h) => (
          <Pressable key={h.match_id} onPress={() => router.push(`/match/${h.match_id}`)}>
            <Card style={{ marginBottom: 8 }} accent={h.won ? colors.success : colors.coral}>
              <Row>
                <View style={{ flex: 1 }}>
                  <Row gap={6}>
                    <Badge label={h.won ? 'Výhra' : 'Prohra'} tone={h.won ? 'lime' : 'coral'} />
                    <Txt v="bodyBold">{gamesText(h.team === 1 ? h.games : h.games.map((g) => [g[1], g[0]]))}</Txt>
                  </Row>
                  <Txt v="small" style={{ marginTop: 4 }} numberOfLines={2}>
                    {dayLabel(h.played_at)}{h.partners?.length ? ` · s ${h.partners.join(', ')}` : ''} · proti {(h.opponents ?? []).join(', ')}
                  </Txt>
                </View>
                <Text style={{ fontFamily: fonts.display, fontSize: 15, color: Number(h.delta) >= 0 ? colors.success : colors.danger }}>{delta(h.delta)}</Text>
              </Row>
            </Card>
          </Pressable>
        ))}
      </Section>
      <Divider />
    </View>
  );
}
