import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/Icon';
import { Button, Card, ErrorBox, Header, Loading, Row, Screen, Txt } from '@/components/ui';
import { api, type MatchDetail } from '@/lib/api';
import { formatName, whenLabel } from '@/lib/format';
import { validateGames, type Game } from '@/lib/score';
import { colors, fonts, radius, space } from '@/lib/theme';
import { useApi } from '@/lib/useApi';

export default function EnterResult() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: m, error } = useApi(() => api.match(id), [id]);
  if (!m) return <Screen><Header back title="Výsledek" />{error ? <ErrorBox message={error} /> : <Loading />}</Screen>;
  return <ResultForm m={m} />;
}

function ResultForm({ m }: { m: MatchDetail }) {
  // pre-fill with the score being edited / corrected
  const [games, setGames] = useState<Game[]>(() => {
    const prev = m.active_result?.games ?? m.confirmed_result?.games;
    return prev?.length ? prev.map((g) => [g[0], g[1]] as Game) : [[0, 0]];
  });
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const rules = { bestOf: m.best_of, target: m.target_points, winBy: m.win_by } as const;
  const check = validateGames(games, rules);
  const names = (t: 1 | 2) => m.players.filter((p) => p.team === t).map((p) => p.display_name.split(' ')[0]).join(' & ');
  const correction = !!m.confirmed_result;

  const setScore = (gi: number, side: 0 | 1, v: number) =>
    setGames((gs) => gs.map((g, i) => (i === gi ? (side === 0 ? [Math.max(0, v), g[1]] : [g[0], Math.max(0, v)]) : g)));

  const submit = async () => {
    setBusy(true); setSubmitError(null);
    try {
      await api.submitResult(m.id, games);
      router.back();
    } catch (e: any) { setSubmitError(e.message); } finally { setBusy(false); }
  };

  return (
    <Screen testID="screen-result">
      <Header back title={correction ? 'Oprava výsledku' : 'Zapsat výsledek'}
        subtitle={`${formatName(m.format)} · ${whenLabel(m.starts_at)} · ${m.best_of === 3 ? 'na 2 vítězné' : '1 hra'} do ${m.target_points}${m.win_by === 2 ? ', o 2 body' : ''}`} />
      {correction && (
        <Card style={{ backgroundColor: colors.warningSoft, borderColor: colors.warningSoft, marginBottom: space(3) }}>
          <Txt v="small" style={{ color: colors.ink }}>Výsledek už byl potvrzen. Oprava se projeví až po potvrzení soupeřem; rating se pak přepočítá a změna zůstane v historii.</Txt>
        </Card>
      )}
      <Row style={{ marginBottom: space(2) }}>
        <View style={{ width: 54 }} />
        <Txt v="label" style={{ flex: 1, textAlign: 'center', color: colors.team1 }} numberOfLines={2}>A · {names(1)}</Txt>
        <Txt v="label" style={{ flex: 1, textAlign: 'center', color: colors.team2 }} numberOfLines={2}>B · {names(2)}</Txt>
      </Row>
      {games.map((g, i) => (
        <Card key={i} style={{ marginBottom: space(3), paddingVertical: space(3) }}>
          <Row>
            <Txt v="label" style={{ width: 54 }}>Hra {i + 1}</Txt>
            <ScoreInput value={g[0]} onChange={(v) => setScore(i, 0, v)} color={colors.team1} testID={`g${i + 1}-a`} />
            <Text style={styles.colon}>:</Text>
            <ScoreInput value={g[1]} onChange={(v) => setScore(i, 1, v)} color={colors.team2} testID={`g${i + 1}-b`} />
          </Row>
          {i > 0 && (
            <Pressable onPress={() => setGames((gs) => gs.filter((_, j) => j !== i))} style={{ alignSelf: 'flex-end', marginTop: 6 }}>
              <Txt v="small" style={{ color: colors.danger }}>Odebrat hru</Txt>
            </Pressable>
          )}
        </Card>
      ))}
      {m.best_of === 3 && games.length < 3 && (
        <Button title="Přidat hru" icon="plus" kind="secondary" small testID="add-game" onPress={() => setGames((gs) => [...gs, [0, 0]])} />
      )}
      <View style={{ marginVertical: space(4) }}>
        {check.error ? (
          <Txt v="small" style={{ color: colors.warning }} testID="score-hint">{check.error}</Txt>
        ) : (
          <Txt v="bodyBold" style={{ color: check.winner === 1 ? colors.team1 : colors.team2 }} testID="score-winner">
            Vítěz: tým {check.winner === 1 ? 'A' : 'B'} ({names(check.winner!)})
          </Txt>
        )}
      </View>
      {submitError ? <ErrorBox message={submitError} /> : null}
      <Button title={correction ? 'Odeslat opravu k potvrzení' : 'Odeslat k potvrzení soupeři'} disabled={!!check.error}
        loading={busy} onPress={submit} testID="submit-result" />
      <Txt v="small" style={{ marginTop: space(3), textAlign: 'center' }}>Výsledek musí potvrdit někdo z druhého týmu.</Txt>
    </Screen>
  );
}

function ScoreInput({ value, onChange, color, testID }: { value: number; onChange: (v: number) => void; color: string; testID: string }) {
  return (
    <View style={styles.scoreBox}>
      <Pressable onPress={() => onChange(value - 1)} style={styles.scoreBtn} accessibilityLabel="Méně" testID={`${testID}-dec`}>
        <Text style={styles.scoreSign}>−</Text>
      </Pressable>
      <TextInput value={String(value)} keyboardType="number-pad" selectTextOnFocus testID={testID}
        onChangeText={(t) => onChange(Number(t.replace(/\D/g, '')) || 0)} style={[styles.scoreInput, { color }]} maxLength={2} />
      <Pressable onPress={() => onChange(value + 1)} style={styles.scoreBtn} accessibilityLabel="Více" testID={`${testID}-inc`}>
        <Icon name="plus" size={16} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  scoreBox: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2 },
  scoreBtn: { width: 30, height: 30, borderRadius: 15, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  scoreSign: { fontFamily: fonts.display, fontSize: 18, color: colors.ink, marginTop: -2 },
  scoreInput: { width: 46, height: 52, textAlign: 'center', fontFamily: fonts.display, fontSize: 30, borderRadius: radius.sm, backgroundColor: colors.bg },
  colon: { fontFamily: fonts.display, fontSize: 24, color: colors.faint },
});
