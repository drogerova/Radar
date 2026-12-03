import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';

import { LevelStepper } from '@/components/Pickers';
import { Button, ErrorBox, Field, Header, Row, Screen, Txt } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { colors, space } from '@/lib/theme';

const PALETTE = ['#0F5C4D', '#E4572E', '#17BEBB', '#7B2D8E', '#2E86AB', '#F18F01', '#3D5A80', '#C73E1D', '#6A994E', '#BC4B51'];

/** Profile setup for new players; also reused as "edit profile". */
export default function Onboarding() {
  const { profile, refreshProfile } = useAuth();
  const [name, setName] = useState(profile?.display_name ?? '');
  const [city, setCity] = useState(profile?.city ?? 'Praha');
  const [lvl, setLvl] = useState<number | null>(profile ? Number(profile.self_level) : 3);
  const [bio, setBio] = useState(profile?.bio ?? '');
  const [color, setColor] = useState(profile?.avatar_color ?? PALETTE[0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const editing = !!profile?.onboarded;
  const rated = (profile?.ratings?.doubles?.matches_played ?? 0) + (profile?.ratings?.singles?.matches_played ?? 0) > 0;

  const save = async () => {
    setBusy(true); setError(null);
    try {
      await api.updateProfile({ display_name: name, city, self_level: lvl ?? 3, bio, avatar_color: color });
      await refreshProfile();
      if (editing) router.back(); else router.replace('/');
    } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };

  return (
    <Screen>
      <Header back={editing} title={editing ? 'Upravit profil' : 'Váš hráčský profil'} subtitle={editing ? undefined : 'Pár údajů, ať vám najdeme vhodné zápasy.'} />
      <Field label="Jméno" value={name} onChangeText={setName} testID="profile-name" />
      <Field label="Město" value={city} onChangeText={setCity} testID="profile-city" />
      <Txt v="label" style={{ marginBottom: 6 }}>Herní úroveň (vlastní odhad)</Txt>
      <LevelStepper value={lvl} onChange={setLvl} testID="profile-level" />
      <Txt v="small" style={{ marginTop: 4, marginBottom: space(4) }}>
        {rated ? 'Už máte hodnocené zápasy – rating se počítá z výsledků, odhad ho nezmění.' : 'Odhad je startovní hodnota ratingu. Po prvních zápasech se upraví podle výsledků.'}
      </Txt>
      <Field label="O mně" value={bio} onChangeText={setBio} multiline maxLength={280} placeholder="Kde a jak rád(a) hrajete…" />
      <Txt v="label" style={{ marginBottom: 8 }}>Barva avataru</Txt>
      <Row style={{ flexWrap: 'wrap', marginBottom: space(6) }}>
        {PALETTE.map((c) => (
          <Pressable key={c} onPress={() => setColor(c)} accessibilityLabel={`Barva ${c}`}
            style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: c, borderWidth: 3, borderColor: c === color ? colors.lime : colors.bg }} />
        ))}
      </Row>
      {error ? <ErrorBox message={error} /> : null}
      <View>
        <Button title={editing ? 'Uložit' : 'Pokračovat'} onPress={save} loading={busy} testID="profile-save" disabled={name.trim().length < 2} />
      </View>
    </Screen>
  );
}
