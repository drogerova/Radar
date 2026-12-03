import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/Icon';
import { DateTimePicker } from '@/components/Pickers';
import {
  Avatar, Badge, Button, Card, DemoBadge, Divider, ErrorBox, Field, Header, IconButton, Loading, Row, Screen, Section, Txt,
} from '@/components/ui';
import { api, type MatchDetail, type Message, type PlayerRef } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { delta, formatName, gamesText, level, levelRange, longDate, relTime, timeLabel, whenLabel } from '@/lib/format';
import { shareUrl } from '@/lib/share';
import { REALTIME_ENABLED, supabase } from '@/lib/supabase';
import { colors, fonts, radius, space } from '@/lib/theme';
import { useApi } from '@/lib/useApi';

const AUDIT_LABEL: Record<string, string> = {
  submitted: 'zadal(a) výsledek', confirmed: 'potvrdil(a) výsledek', disputed: 'rozporoval(a) výsledek',
  correction_proposed: 'navrhl(a) opravu výsledku', corrected: 'potvrdil(a) opravu', rejected: 'zamítl(a) opravu',
  rating_applied: 'Rating aktualizován', rating_recomputed: 'Rating přepočítán po opravě',
};

export default function MatchScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { refreshProfile } = useAuth();
  const { data: m, error, loading, reload } = useApi(() => api.match(id), [id]);
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [disputing, setDisputing] = useState(false);
  const [reason, setReason] = useState('');
  const [editTime, setEditTime] = useState<Date | null>(null);
  const [shared, setShared] = useState<string | null>(null);

  const act = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key); setActionError(null);
    try { await fn(); await reload(); refreshProfile(); } catch (e: any) { setActionError(e.message); await reload(); } finally { setBusy(null); }
  };

  if (!m) {
    return <Screen><Header back title="Zápas" />{error ? <ErrorBox message={error} onRetry={reload} /> : <Loading />}</Screen>;
  }

  const share = async () => {
    if (!m.share_code) return;
    const url = shareUrl(m.share_code);
    const message = `${formatName(m.format)} ${whenLabel(m.starts_at)}, ${m.venue?.name}. Přidej se v PickleMatch: ${url}`;
    if (Platform.OS === 'web') {
      try { await (navigator as any).clipboard?.writeText(url); } catch { /* ignore */ }
      setShared(url);
    } else {
      await Share.share({ message, url });
    }
  };

  const me = m.me;
  const ar = m.active_result;
  const cr = m.confirmed_result;
  const myTeamWon = cr && me.team ? cr.winner_team === me.team : null;

  return (
    <Screen refreshing={loading} onRefresh={reload} testID="screen-match">
      <Header back title={formatName(m.format)} subtitle={`${longDate(m.starts_at)} · ${timeLabel(m.starts_at)}`}
        right={m.share_code ? <IconButton name="share" label="Sdílet" onPress={share} testID="share-match" /> : undefined} />

      {shared && (
        <Card style={{ marginBottom: space(3), backgroundColor: colors.limeSoft }} testID="share-link">
          <Txt v="bodyBold">Odkaz zkopírován</Txt>
          <Txt v="small" selectable>{shared}</Txt>
        </Card>
      )}

      <Card>
        <Row gap={6} style={{ flexWrap: 'wrap' }}>
          <StatusBadge m={m} />
          <Badge label={levelRange(m.min_level, m.max_level)} />
          <Badge label={m.rated ? 'Hodnocený' : 'Nehodnocený'} tone={m.rated ? 'lime' : 'neutral'} />
          {m.visibility === 'private' && <Badge label="Soukromý" />}
          {m.is_demo && <DemoBadge />}
        </Row>
        <Pressable onPress={() => m.venue && router.push(`/venue/${m.venue.id}`)} style={{ marginTop: space(3) }}>
          <Row><Icon name="pin" size={18} color={colors.primary} /><Txt v="h3" style={{ flex: 1 }}>{m.venue?.name}</Txt><Icon name="chevron" size={16} color={colors.faint} /></Row>
          <Txt v="small" style={{ marginLeft: 26 }}>{[m.venue_full?.address, m.court_label].filter(Boolean).join(' · ')}</Txt>
        </Pressable>
        <Row style={{ marginTop: space(2) }}><Icon name="clock" size={18} color={colors.primary} />
          <Txt v="body">{whenLabel(m.starts_at)} · {m.duration_min} min</Txt></Row>
        <Row style={{ marginTop: space(2) }}><Icon name="trophy" size={18} color={colors.primary} />
          <Txt v="body">{m.best_of === 3 ? 'Na 2 vítězné hry' : 'Jedna hra'} do {m.target_points}, {m.win_by === 2 ? 'výhra o 2 body' : 'výhra o 1 bod'}</Txt></Row>
        {m.event && <Pressable onPress={() => router.push(`/event/${m.event!.id}`)}><Txt v="bodyBold" style={{ marginTop: space(2), color: colors.primary }}>Turnaj: {m.event.title} · kolo {m.round_no}</Txt></Pressable>}
        {m.notes ? <Txt v="small" style={{ marginTop: space(3) }}>„{m.notes}“</Txt> : null}
      </Card>

      {editTime && (
        <Card style={{ marginTop: space(3) }}>
          <Txt v="h3">Změnit termín</Txt>
          <Txt v="small" style={{ marginBottom: space(2) }}>Hráči a pozvaní dostanou upozornění.</Txt>
          <DateTimePicker value={editTime} onChange={setEditTime} allowPast />
          <Row style={{ marginTop: space(3) }}>
            <Button title="Zrušit" kind="secondary" small onPress={() => setEditTime(null)} />
            <Button title={`Uložit ${whenLabel(editTime)}`} small testID="save-time" loading={busy === 'time'}
              onPress={() => act('time', async () => { await api.updateMatch(m.id, { startsAt: editTime.toISOString() }); setEditTime(null); })} />
          </Row>
        </Card>
      )}

      <Section title={`Hráči · ${m.capacity - m.free_slots}/${m.capacity}`}>
        <Teams m={m} busy={busy} onJoin={(team) => act(`join${team}`, () => api.joinMatch(m.id, team))} />
      </Section>

      {actionError ? <ErrorBox message={actionError} /> : null}

      <View style={{ gap: 8, marginTop: space(3) }}>
        {me.invitation_id && me.team == null && (
          <Card style={{ backgroundColor: colors.limeSoft }}>
            <Txt v="bodyBold">Máte pozvánku do tohoto zápasu</Txt>
            <Row style={{ marginTop: space(2) }}>
              <Button title="Přijmout" small testID="accept-invite" loading={busy === 'acc'} onPress={() => act('acc', () => api.respondInvitation(me.invitation_id!, true))} />
              <Button title="Odmítnout" small kind="secondary" loading={busy === 'dec'} onPress={() => act('dec', () => api.respondInvitation(me.invitation_id!, false))} />
            </Row>
          </Card>
        )}
        {me.can_join && !me.invitation_id && (
          <Button title="Přidat se do zápasu" icon="plus" testID="join-match" loading={busy === 'join'} onPress={() => act('join', () => api.joinMatch(m.id))} />
        )}
        {me.team != null && (m.status === 'open' || m.status === 'full') && (
          <Button title="Pozvat hráče" icon="people" kind="secondary" testID="invite-players" onPress={() => router.push(`/match/invite/${m.id}`)} />
        )}
        {me.can_leave && (
          <Button title="Odhlásit se" kind="danger" testID="leave-match" loading={busy === 'leave'} onPress={() => act('leave', () => api.leaveMatch(m.id))} />
        )}
        {me.is_creator && (m.status === 'open' || m.status === 'full') && !cr && (
          <Row>
            <Button title="Změnit termín" kind="secondary" small icon="edit" style={{ flex: 1 }} testID="edit-time" onPress={() => setEditTime(new Date(m.starts_at))} />
            <Button title="Zrušit zápas" kind="danger" small style={{ flex: 1 }} testID="cancel-match" loading={busy === 'cancel'} onPress={() => act('cancel', () => api.cancelMatch(m.id))} />
          </Row>
        )}
      </View>

      {/* ---------------- result ---------------- */}
      {(me.team != null || ar || cr) && (
        <Section title="Výsledek">
          {cr && (
            <Card testID="confirmed-result" accent={colors.success}>
              <Row><Badge label="Potvrzený" tone="success" />{myTeamWon != null && <Badge label={myTeamWon ? 'Výhra' : 'Prohra'} tone={myTeamWon ? 'lime' : 'coral'} />}</Row>
              <ScoreLine games={cr.games} winner={cr.winner_team} />
              <Txt v="small">Zadal(a) {cr.submitted_by}, potvrdil(a) {cr.confirmed_by} · verze {cr.version}</Txt>
            </Card>
          )}
          {ar && (
            <Card testID="active-result" accent={ar.status === 'disputed' ? colors.danger : colors.warning} style={{ marginTop: cr ? space(3) : 0 }}>
              <Row>
                <Badge label={ar.status === 'disputed' ? 'Sporný' : ar.is_correction ? 'Návrh opravy – čeká na potvrzení' : 'Čeká na potvrzení'}
                  tone={ar.status === 'disputed' ? 'danger' : 'warning'} testID="result-status" />
              </Row>
              <ScoreLine games={ar.games} winner={ar.winner_team} />
              <Txt v="small">Zadal(a) {ar.submitted_by} ({ar.submitted_team === 1 ? 'tým A' : 'tým B'}) · {relTime(ar.created_at)}</Txt>
              {ar.status === 'disputed' && ar.dispute_reason ? <Txt v="small" style={{ color: colors.danger, marginTop: 4 }}>Důvod: {ar.dispute_reason}</Txt> : null}
              {ar.status === 'pending' && !me.can_confirm && me.team != null && (
                <Txt v="small" style={{ marginTop: 6 }}>Výsledek musí potvrdit hráč ze soupeřova týmu.</Txt>
              )}
              {me.can_confirm && !disputing && (
                <Row style={{ marginTop: space(3) }}>
                  <Button title="Potvrdit" icon="check" style={{ flex: 1 }} testID="confirm-result" loading={busy === 'confirm'}
                    onPress={() => act('confirm', () => api.confirmResult(ar.id))} />
                  <Button title="Rozporovat" kind="danger" style={{ flex: 1 }} testID="dispute-result" onPress={() => setDisputing(true)} />
                </Row>
              )}
              {disputing && (
                <View style={{ marginTop: space(3) }}>
                  <Field label="Co nesedí?" value={reason} onChangeText={setReason} placeholder="např. druhá hra skončila 11:9" testID="dispute-reason" />
                  <Row>
                    <Button title="Zpět" kind="secondary" small onPress={() => setDisputing(false)} />
                    <Button title="Odeslat spor" kind="danger" small testID="dispute-send" loading={busy === 'dispute'}
                      onPress={() => act('dispute', async () => { await api.disputeResult(ar.id, reason); setDisputing(false); setReason(''); })} />
                  </Row>
                </View>
              )}
            </Card>
          )}
          {me.can_submit && (
            <Button style={{ marginTop: space(3) }} testID="enter-result"
              kind={cr ? 'secondary' : 'primary'} icon={cr ? 'edit' : 'trophy'}
              title={cr ? 'Navrhnout opravu výsledku' : ar?.status === 'disputed' ? 'Zadat výsledek znovu' : ar ? 'Upravit zadaný výsledek' : 'Zapsat výsledek'}
              onPress={() => router.push(`/match/result/${m.id}`)} />
          )}
          {!cr && !ar && !me.can_submit && me.team != null && (
            <Txt v="small">
              {m.free_slots > 0 ? 'Výsledek půjde zapsat, až budou obsazena všechna místa.' : 'Výsledek půjde zapsat po začátku zápasu.'}
            </Txt>
          )}
        </Section>
      )}

      {m.rating_changes.length > 0 && (
        <Section title="Změna ratingu">
          <Card testID="rating-changes">
            {m.rating_changes.map((c, i) => (
              <View key={c.player_id}>
                {i > 0 && <Divider />}
                <Pressable onPress={() => router.push(`/player/${c.player_id}`)}>
                  <Row>
                    <View style={[styles.teamDot, { backgroundColor: c.team === 1 ? colors.team1 : colors.team2 }]} />
                    <Txt v="bodyBold" style={{ flex: 1 }} numberOfLines={1}>{c.display_name}</Txt>
                    <Text testID={`delta-${c.display_name}`} style={[styles.delta, { color: Number(c.delta) >= 0 ? colors.success : colors.danger }]}>{delta(c.delta)}</Text>
                  </Row>
                  <Txt v="small" style={{ marginLeft: 18 }}>
                    <Txt v="small" style={{ color: colors.ink }}>{level(c.rating_before, 3)} → {level(c.rating_after, 3)}</Txt>
                    {` · očekávání ${Math.round(Number(c.expected) * 100)} % · výkon ${Math.round(Number(c.performance) * 100)} % · jistota ${c.confidence_after} %`}
                  </Txt>
                </Pressable>
              </View>
            ))}
            <Txt v="small" style={{ marginTop: space(3) }}>PickleMatch rating (PMR) – vlastní výpočet aplikace, nejde o oficiální DUPR.</Txt>
          </Card>
        </Section>
      )}

      {m.audit && m.audit.length > 0 && (
        <Section title="Historie výsledku">
          <Card testID="audit">
            {m.audit.map((a, i) => (
              <Row key={i} style={{ alignItems: 'flex-start', marginBottom: 6 }}>
                <Txt v="small" style={{ width: 92 }}>{whenLabel(a.at)}</Txt>
                <Txt v="small" style={{ flex: 1, color: colors.ink }}>
                  {a.actor ? `${a.actor} ` : ''}{AUDIT_LABEL[a.action] ?? a.action}
                  {a.details?.games ? ` (${gamesText(a.details.games)})` : ''}
                  {a.action === 'corrected' ? ` (${gamesText(a.details.old_games)} → ${gamesText(a.details.new_games)})` : ''}
                  {a.details?.reason ? ` – „${a.details.reason}“` : ''}
                </Txt>
              </Row>
            ))}
          </Card>
        </Section>
      )}

      {m.invitations && m.invitations.length > 0 && (
        <Section title="Pozvánky">
          <Row style={{ flexWrap: 'wrap' }}>
            {m.invitations.map((i) => <Badge key={i.id} label={`${i.invitee} · ${{ pending: 'čeká', accepted: 'přijal(a)', declined: 'odmítl(a)', cancelled: 'zrušeno' }[i.status] ?? i.status}`} tone={i.status === 'accepted' ? 'success' : 'neutral'} />)}
          </Row>
        </Section>
      )}

      {me.team != null && <Chat matchId={m.id} myId={me.id} />}
    </Screen>
  );
}

function StatusBadge({ m }: { m: MatchDetail }) {
  const map = { open: ['Hledá hráče', 'primary'], full: ['Obsazeno', 'neutral'], completed: ['Odehráno', 'success'], cancelled: ['Zrušeno', 'danger'] } as const;
  const [l, t] = map[m.status];
  return <Badge label={l} tone={t} />;
}

function ScoreLine({ games, winner }: { games: number[][]; winner: number }) {
  return (
    <Row style={{ marginVertical: space(3), flexWrap: 'wrap' }} gap={10}>
      {games.map((g, i) => (
        <View key={i} style={styles.game}>
          <Text style={[styles.gameScore, g[0] > g[1] && { color: colors.team1 }]}>{g[0]}</Text>
          <Text style={styles.gameColon}>:</Text>
          <Text style={[styles.gameScore, g[1] > g[0] && { color: colors.team2 }]}>{g[1]}</Text>
        </View>
      ))}
      <Txt v="bodyBold" style={{ color: winner === 1 ? colors.team1 : colors.team2 }}>Vyhrál tým {winner === 1 ? 'A' : 'B'}</Txt>
    </Row>
  );
}

function Teams({ m, busy, onJoin }: { m: MatchDetail; busy: string | null; onJoin: (team: 1 | 2) => void }) {
  const per = m.capacity / 2;
  const col = (team: 1 | 2) => (
    <View style={{ flex: 1, gap: 8 }} testID={`team-${team}`}>
      <Row gap={6}>
        <View style={[styles.teamDot, { backgroundColor: team === 1 ? colors.team1 : colors.team2 }]} />
        <Txt v="label">Tým {team === 1 ? 'A' : 'B'}</Txt>
      </Row>
      {Array.from({ length: per }, (_, i) => {
        const p = m.players.find((x) => x.team === team && x.slot === i + 1);
        return p ? <Seat key={i} p={p} team={team} me={p.id === m.me.id} />
          : (
            <Pressable key={i} disabled={!m.me.can_join || !!busy} onPress={() => onJoin(team)} testID={`seat-${team}-${i + 1}`}
              style={[styles.seat, styles.seatEmpty]}>
              <Icon name="plus" size={18} color={m.me.can_join ? colors.primary : colors.faint} />
              <Txt v="bodyBold" style={{ color: m.me.can_join ? colors.primary : colors.faint }}>{m.me.can_join ? 'Obsadit' : 'Volné'}</Txt>
            </Pressable>
          );
      })}
    </View>
  );
  return <Row style={{ alignItems: 'flex-start' }} gap={space(3)}>{col(1)}{col(2)}</Row>;
}

function Seat({ p, team, me }: { p: PlayerRef; team: 1 | 2; me: boolean }) {
  return (
    <Pressable onPress={() => router.push(`/player/${p.id}`)} style={[styles.seat, me && { borderColor: colors.lime, borderWidth: 2 }]} testID={`player-${p.display_name}`}>
      <Avatar name={p.display_name} color={p.avatar_color} size={34} ring={team === 1 ? colors.team1 : colors.team2} />
      <View style={{ flex: 1 }}>
        <Txt v="bodyBold" numberOfLines={1} style={{ fontSize: 14 }}>{p.display_name}{me ? ' (vy)' : ''}</Txt>
        <Txt v="small" style={{ fontSize: 12 }}>{level(p.rating)} · jistota {p.confidence} %</Txt>
      </View>
    </Pressable>
  );
}

function Chat({ matchId, myId }: { matchId: string; myId: string }) {
  const [msgs, setMsgs] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const last = useRef(0);

  const pull = useCallback(async () => {
    try {
      const fresh = await api.messages(matchId, last.current);
      if (fresh.length) {
        last.current = fresh[fresh.length - 1].id;
        setMsgs((m) => [...m, ...fresh.filter((f) => !m.some((x) => x.id === f.id))]);
      }
    } catch (e: any) { setErr(e.message); }
  }, [matchId]);

  // polling while visible (works everywhere) + Supabase Realtime when available
  useFocusEffect(useCallback(() => {
    pull();
    const t = setInterval(pull, 4000);
    return () => clearInterval(t);
  }, [pull]));
  useEffect(() => {
    if (!REALTIME_ENABLED) return;
    const ch = supabase.channel(`chat:${matchId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'match_messages', filter: `match_id=eq.${matchId}` }, () => pull())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [matchId, pull]);

  const send = async () => {
    const body = text.trim();
    if (!body) return;
    setText('');
    try { await api.sendMessage(matchId, body); await pull(); } catch (e: any) { setErr(e.message); setText(body); }
  };

  return (
    <Section title="Chat zápasu">
      <Card testID="chat">
        {msgs.length === 0 && <Txt v="small">Zatím žádné zprávy. Domluvte se na míčích nebo parkování.</Txt>}
        {msgs.map((msg) => {
          const mine = msg.author_id === myId;
          return (
            <View key={msg.id} style={{ alignItems: mine ? 'flex-end' : 'flex-start', marginBottom: 8 }}>
              {!mine && <Txt v="small" style={{ fontSize: 11 }}>{msg.author}</Txt>}
              <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleOther]}>
                <Text style={{ fontFamily: fonts.body, fontSize: 15, color: mine ? colors.white : colors.ink }}>{msg.body}</Text>
              </View>
              <Txt v="small" style={{ fontSize: 10 }}>{timeLabel(msg.created_at)}</Txt>
            </View>
          );
        })}
        {err ? <ErrorBox message={err} /> : null}
        <Row style={{ marginTop: space(2) }}>
          <TextInput value={text} onChangeText={setText} placeholder="Napište zprávu…" placeholderTextColor={colors.faint}
            style={styles.chatInput} onSubmitEditing={send} testID="chat-input" returnKeyType="send" />
          <IconButton name="send" label="Odeslat" onPress={send} tone="primary" testID="chat-send" />
        </Row>
      </Card>
    </Section>
  );
}

const styles = StyleSheet.create({
  teamDot: { width: 10, height: 10, borderRadius: 5, marginRight: 8 },
  delta: { fontFamily: fonts.display, fontSize: 15, minWidth: 64, textAlign: 'right' },
  seat: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, minHeight: 58 },
  seatEmpty: { borderStyle: 'dashed', borderColor: colors.faint, justifyContent: 'center', backgroundColor: 'transparent' },
  game: { flexDirection: 'row', alignItems: 'baseline', backgroundColor: colors.surfaceAlt, borderRadius: radius.sm, paddingHorizontal: 10, paddingVertical: 4 },
  gameScore: { fontFamily: fonts.display, fontSize: 24, color: colors.muted },
  gameColon: { fontFamily: fonts.display, fontSize: 20, color: colors.faint, marginHorizontal: 2 },
  bubble: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16, maxWidth: '85%' },
  bubbleMine: { backgroundColor: colors.primary, borderBottomRightRadius: 4 },
  bubbleOther: { backgroundColor: colors.surfaceAlt, borderBottomLeftRadius: 4 },
  chatInput: { flex: 1, height: 44, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 16, fontFamily: fonts.body, fontSize: 15, color: colors.ink, backgroundColor: colors.bg },
});
