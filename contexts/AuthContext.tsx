import React, { createContext, useContext, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { parseTravelPreferences, UserProfile } from '../types/auth';

type SignUpResult = 'signed-in' | 'confirm-email';

interface AuthContextType {
  user: UserProfile | null;
  loading: boolean;
  configured: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, name: string) => Promise<SignUpResult>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const NOT_CONFIGURED = 'Autenticazione non disponibile. Configura Supabase nel file .env.';

function toProfile(row: unknown): UserProfile | null {
  if (!row || typeof row !== 'object') {
    return null;
  }

  const record = row as Record<string, unknown>;
  if (typeof record.id !== 'string') {
    return null;
  }

  return {
    id: record.id,
    email: typeof record.email === 'string' ? record.email : '',
    name: typeof record.name === 'string' ? record.name : '',
    avatar_url: typeof record.avatar_url === 'string' ? record.avatar_url : null,
    travel_preferences: parseTravelPreferences(record.travel_preferences),
    created_at: typeof record.created_at === 'string' ? record.created_at : '',
  };
}

async function fetchProfile(userId: string): Promise<UserProfile | null> {
  if (!supabase) {
    return null;
  }

  const { data, error } = await supabase
    .from('user_profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return toProfile(data);
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(supabase !== null);
  const configured = supabase !== null;

  useEffect(() => {
    if (!supabase) {
      setUser(null);
      setLoading(false);
      return;
    }

    let active = true;
    const client = supabase;

    const applySession = (userId: string | undefined) => {
      if (!userId) {
        setUser(null);
        setLoading(false);
        return;
      }

      void fetchProfile(userId)
        .then((profile) => {
          if (!active) {
            return;
          }
          setUser(profile);
          setLoading(false);
        })
        .catch(() => {
          if (!active) {
            return;
          }
          setUser(null);
          setLoading(false);
        });
    };

    void client.auth.getSession().then(({ data: { session } }) => {
      if (!active) {
        return;
      }
      applySession(session?.user.id);
    }).catch(() => {
      if (!active) {
        return;
      }
      setUser(null);
      setLoading(false);
    });

    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((_event, session) => {
      setTimeout(() => {
        if (active) {
          applySession(session?.user.id);
        }
      }, 0);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const signUp = async (email: string, password: string, name: string): Promise<SignUpResult> => {
    if (!supabase) {
      throw new Error(NOT_CONFIGURED);
    }

    // Il nome è solo un dato di profilo: lo copia il trigger dal metadata di iscrizione.
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { name } },
    });

    if (error) {
      throw error;
    }

    if (!data.session || !data.user) {
      return 'confirm-email';
    }

    const profile = await fetchProfile(data.user.id);
    setUser(profile);
    return 'signed-in';
  };

  const signIn = async (email: string, password: string) => {
    if (!supabase) {
      throw new Error(NOT_CONFIGURED);
    }

    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      throw error;
    }
    if (!data.user) {
      throw new Error('Accesso non riuscito.');
    }

    const profile = await fetchProfile(data.user.id);
    if (!profile) {
      await supabase.auth.signOut();
      throw new Error('Profilo non trovato. Registrati di nuovo.');
    }

    setUser(profile);
  };

  const signOut = async () => {
    if (!supabase) {
      setUser(null);
      return;
    }

    const { error } = await supabase.auth.signOut();
    if (error) {
      throw error;
    }
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, configured, signIn, signUp, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth deve essere usato dentro AuthProvider');
  }
  return context;
}
