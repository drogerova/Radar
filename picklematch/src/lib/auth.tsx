import type { Session } from '@supabase/supabase-js';
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

import { api, type MyProfile } from './api';
import { supabase } from './supabase';

type AuthState = {
  ready: boolean;
  session: Session | null;
  profile: MyProfile | null;
  refreshProfile: () => Promise<MyProfile | null>;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, meta: { display_name: string; city: string; self_level: number }) => Promise<void>;
  signOut: () => Promise<void>;
};

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<MyProfile | null>(null);

  const refreshProfile = useCallback(async () => {
    try {
      const p = await api.myProfile();
      setProfile(p);
      return p;
    } catch {
      setProfile(null);
      return null;
    }
  }, []);

  useEffect(() => {
    let alive = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!alive) return;
      if (data.session) await refreshProfile();
      setSession(data.session);
      setReady(true);
    });
    // sign-in/up set the session themselves (after the profile is loaded);
    // here we only follow token refreshes and sign-outs
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'SIGNED_OUT') { setSession(null); setProfile(null); }
      else if (event === 'TOKEN_REFRESHED' && s) setSession(s);
    });
    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, [refreshProfile]);

  const signIn = useCallback(async (email: string, password: string) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw new Error(error.message === 'Invalid login credentials' ? 'Nesprávný e-mail nebo heslo.' : error.message);
    await refreshProfile();
    setSession(data.session);
  }, [refreshProfile]);

  const signUp = useCallback(async (email: string, password: string, meta: { display_name: string; city: string; self_level: number }) => {
    const { data, error } = await supabase.auth.signUp({ email: email.trim(), password, options: { data: meta } });
    if (error) throw new Error(/already/i.test(error.message) ? 'Účet s tímto e-mailem už existuje.' : error.message);
    if (!data.session) throw new Error('Potvrďte prosím registraci v e-mailu a pak se přihlaste.');
    await refreshProfile();
    setSession(data.session);
  }, [refreshProfile]);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setSession(null);
    setProfile(null);
  }, []);

  return (
    <Ctx.Provider value={{ ready, session, profile, refreshProfile, signIn, signUp, signOut }}>{children}</Ctx.Provider>
  );
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth outside AuthProvider');
  return v;
}
