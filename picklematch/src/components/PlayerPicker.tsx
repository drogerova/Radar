import React, { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import { api, type PlayerSearchItem } from '@/lib/api';
import { level } from '@/lib/format';
import { colors, space } from '@/lib/theme';
import { Icon } from './Icon';
import { Avatar, DemoBadge, Field, Row, Txt } from './ui';

/** Search players and toggle selection. */
export function PlayerPicker({ selected, onToggle, exclude = [], max, single }: {
  selected: string[]; onToggle: (p: PlayerSearchItem) => void; exclude?: string[]; max?: number; single?: boolean;
}) {
  const [q, setQ] = useState('');
  const [list, setList] = useState<PlayerSearchItem[]>([]);
  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => {
      api.searchPlayers({ query: q }).then((r) => alive && setList(r)).catch(() => {});
    }, 200);
    return () => { alive = false; clearTimeout(t); };
  }, [q]);
  const shown = list.filter((p) => !exclude.includes(p.id));
  return (
    <View>
      <Field label="Hledat hráče" placeholder="Jméno…" value={q} onChangeText={setQ} testID="player-search" autoCapitalize="words" />
      {shown.map((p) => {
        const on = selected.includes(p.id);
        const disabled = !on && !single && max != null && selected.length >= max;
        return (
          <Pressable key={p.id} onPress={() => !disabled && onToggle(p)} testID={`pick-${p.display_name}`}
            style={{ opacity: disabled ? 0.4 : 1, paddingVertical: space(2), borderBottomWidth: 1, borderBottomColor: colors.line }}>
            <Row gap={space(3)}>
              <Avatar name={p.display_name} color={p.avatar_color} size={36} />
              <View style={{ flex: 1 }}>
                <Row gap={6}><Txt v="bodyBold">{p.display_name}</Txt>{p.is_demo && <DemoBadge />}</Row>
                <Txt v="small">{p.city} · čtyřhra {level(p.doubles.rating)} · dvouhra {level(p.singles.rating)}</Txt>
              </View>
              <View style={{
                width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: on ? colors.primary : colors.line,
                backgroundColor: on ? colors.primary : 'transparent', alignItems: 'center', justifyContent: 'center',
              }}>
                {on && <Icon name="check" size={16} color={colors.white} />}
              </View>
            </Row>
          </Pressable>
        );
      })}
      {shown.length === 0 && <Txt v="small">Nikoho jsme nenašli.</Txt>}
    </View>
  );
}
