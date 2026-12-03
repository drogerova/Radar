import React, { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { level as fmtLevel, startOfDay } from '@/lib/format';
import { colors, fonts, radius } from '@/lib/theme';
import { Icon } from './Icon';
import { Txt } from './ui';

const DAYS = ['ne', 'po', 'út', 'st', 'čt', 'pá', 'so'];

/** Day strip + time grid. Works the same on iOS, Android and web. */
export function DateTimePicker({ value, onChange, allowPast = false, testID }: {
  value: Date; onChange: (d: Date) => void; allowPast?: boolean; testID?: string;
}) {
  const days = useMemo(() => {
    const t = startOfDay(new Date());
    return Array.from({ length: allowPast ? 16 : 15 }, (_, i) => {
      const d = new Date(t);
      d.setDate(t.getDate() + i - (allowPast ? 1 : 0));
      return d;
    });
  }, [allowPast]);
  const times = useMemo(() => {
    const list: { h: number; m: number }[] = [];
    for (let h = 6; h <= 22; h++) for (const m of [0, 30]) list.push({ h, m });
    return list;
  }, []);
  const sameDay = (a: Date, b: Date) => startOfDay(a).getTime() === startOfDay(b).getTime();
  const now = new Date();
  const setDay = (d: Date) => {
    const n = new Date(d);
    n.setHours(value.getHours(), value.getMinutes(), 0, 0);
    onChange(n);
  };
  const setTime = (h: number, m: number) => {
    const n = new Date(value);
    n.setHours(h, m, 0, 0);
    onChange(n);
  };
  return (
    <View testID={testID}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 10 }}>
        {days.map((d) => {
          const on = sameDay(d, value);
          const today = sameDay(d, now);
          return (
            <Pressable key={d.toISOString()} onPress={() => setDay(d)} style={[styles.day, on && styles.dayOn]}
              testID={`day-${d.getDate()}`} accessibilityRole="button" accessibilityState={{ selected: on }}>
              <Text style={[styles.dayName, on && { color: colors.lime }]}>{today ? 'dnes' : DAYS[d.getDay()]}</Text>
              <Text style={[styles.dayNum, on && { color: colors.white }]}>{d.getDate()}.</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <View style={styles.times}>
        {allowPast && (
          <Pressable onPress={() => { const n = new Date(); n.setSeconds(0, 0); onChange(n); }}
            style={[styles.time, { borderColor: colors.primary }]} testID="time-now">
            <Text style={[styles.timeText, { color: colors.primary }]}>teď</Text>
          </Pressable>
        )}
        {times.map(({ h, m }) => {
          const on = value.getHours() === h && value.getMinutes() === m;
          const candidate = new Date(value); candidate.setHours(h, m, 0, 0);
          const past = !allowPast && candidate.getTime() < now.getTime();
          return (
            <Pressable key={`${h}:${m}`} disabled={past} onPress={() => setTime(h, m)} testID={`time-${h}-${m}`}
              style={[styles.time, on && styles.timeOn, past && { opacity: 0.3 }]}>
              <Text style={[styles.timeText, on && { color: colors.white }]}>{h}:{m ? '30' : '00'}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** −/+ stepper for levels 2.0 – 6.0 in 0.25 steps. */
export function LevelStepper({ value, onChange, min = 2, max = 6, step = 0.25, testID, allowEmpty, emptyLabel = 'bez omezení' }: {
  value: number | null; onChange: (v: number | null) => void; min?: number; max?: number; step?: number; testID?: string;
  allowEmpty?: boolean; emptyLabel?: string;
}) {
  const v = value;
  const dec = () => {
    if (v == null) return onChange(max);
    if (v - step < min) return allowEmpty ? onChange(null) : undefined;
    onChange(Math.round((v - step) * 100) / 100);
  };
  const inc = () => {
    if (v == null) return onChange(min);
    if (v + step > max) return allowEmpty ? onChange(null) : undefined;
    onChange(Math.round((v + step) * 100) / 100);
  };
  return (
    <View style={styles.stepper} testID={testID}>
      <Pressable onPress={dec} style={styles.stepBtn} accessibilityLabel="Snížit" testID={testID ? `${testID}-dec` : undefined}>
        <Text style={styles.stepSign}>−</Text>
      </Pressable>
      <View style={{ flex: 1, alignItems: 'center' }}>
        <Text style={styles.stepValue}>{v == null ? emptyLabel : fmtLevel(v)}</Text>
        {v != null && <Txt v="small">{levelHint(v)}</Txt>}
      </View>
      <Pressable onPress={inc} style={styles.stepBtn} accessibilityLabel="Zvýšit" testID={testID ? `${testID}-inc` : undefined}>
        <Icon name="plus" size={20} />
      </Pressable>
    </View>
  );
}

export function levelHint(v: number) {
  if (v < 2.75) return 'začátečník';
  if (v < 3.25) return 'mírně pokročilý';
  if (v < 3.75) return 'pokročilý';
  if (v < 4.25) return 'zkušený';
  if (v < 5) return 'velmi silný';
  return 'turnajová špička';
}

const styles = StyleSheet.create({
  day: { width: 56, height: 64, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  dayOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  dayName: { fontFamily: fonts.bodyBold, fontSize: 12, color: colors.muted },
  dayNum: { fontFamily: fonts.display, fontSize: 20, color: colors.ink },
  times: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  time: { paddingHorizontal: 10, height: 34, borderRadius: radius.sm, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, justifyContent: 'center' },
  timeOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  timeText: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.ink },
  stepper: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, padding: 6 },
  stepBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  stepSign: { fontFamily: fonts.display, fontSize: 24, color: colors.ink, marginTop: -2 },
  stepValue: { fontFamily: fonts.display, fontSize: 24, color: colors.ink },
});
