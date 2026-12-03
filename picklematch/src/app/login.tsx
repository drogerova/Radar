import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Logo } from '@/components/Logo';
import { LevelStepper } from '@/components/Pickers';
import { Button, Card, DemoBadge, ErrorBox, Field, Row, Segmented, Txt } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { colors, space } from '@/lib/theme';

const DEMO = [
  { email: 'anna@demo.picklematch.app', name: 'Anna Nováková', color: '#E4572E' },
  { email: 'tomas@demo.picklematch.app', name: 'Tomáš Dvořák', color: '#17BEBB' },
  { email: 'petra@demo.picklematch.app', name: 'Petra Svobodová', color: '#7B2D8E' },
  { email: 'jakub@demo.picklematch.app', name: 'Jakub Černý', color: '#2E86AB' },
];
const SHOW_DEMO = process.env.EXPO_PUBLIC_SHOW_DEMO_LOGIN !== '0';

export default function Login() {
  const { signIn, signUp } = useAuth();
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [city, setCity] = useState('Praha');
  const [lvl, setLvl] = useState<number | null>(3.0);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key); setError(null);
    try { await fn(); } catch (e: any) { setError(e.message); } finally { setBusy(null); }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.primary }}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ padding: space(5), paddingBottom: space(12) }} keyboardShouldPersistTaps="handled">
          <View style={{ paddingVertical: space(8) }}>
            <Logo size={44} light />
            <Txt v="h1" style={{ color: colors.white, marginTop: space(6), fontSize: 32, lineHeight: 36 }}>
              Najdi zápas.{'\n'}Doplň čtyřku.{'\n'}Sleduj svůj progres.
            </Txt>
          </View>
          <Card>
            <Segmented testID="auth-mode" value={mode} onChange={setMode}
              options={[{ value: 'in', label: 'Přihlášení' }, { value: 'up', label: 'Nový účet' }]} />
            <View style={{ height: space(4) }} />
            {mode === 'up' && (
              <>
                <Field label="Jméno a příjmení" value={name} onChangeText={setName} testID="signup-name" autoCapitalize="words" />
                <Field label="Město" value={city} onChangeText={setCity} testID="signup-city" />
                <Txt v="label" style={{ marginBottom: 6 }}>Jak hrajete? (odhad úrovně)</Txt>
                <LevelStepper value={lvl} onChange={setLvl} testID="signup-level" />
                <Txt v="small" style={{ marginTop: 4, marginBottom: space(4) }}>Odhad slouží jen jako start, dál se rating počítá z výsledků.</Txt>
              </>
            )}
            <Field label="E-mail" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" testID="email" />
            <Field label="Heslo" value={password} onChangeText={setPassword} secureTextEntry testID="password" />
            {error ? <ErrorBox message={error} /> : null}
            <Button testID="auth-submit" title={mode === 'in' ? 'Přihlásit se' : 'Vytvořit účet'} loading={busy === 'form'}
              onPress={() => run('form', () => mode === 'in' ? signIn(email, password)
                : signUp(email, password, { display_name: name.trim(), city: city.trim() || 'Praha', self_level: lvl ?? 3 }))} />
          </Card>

          {SHOW_DEMO && (
            <Card style={{ marginTop: space(4) }}>
              <Row><Txt v="h3" style={{ flex: 1 }}>Vyzkoušet s demo hráčem</Txt><DemoBadge /></Row>
              <Txt v="small" style={{ marginBottom: space(3) }}>Fiktivní účty z Prahy, heslo demo1234.</Txt>
              {DEMO.map((d) => (
                <Button key={d.email} kind="secondary" title={d.name} testID={`demo-${d.email.split('@')[0]}`} style={{ marginBottom: 8, justifyContent: 'flex-start' }}
                  loading={busy === d.email} onPress={() => run(d.email, () => signIn(d.email, 'demo1234'))} />
              ))}
            </Card>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
