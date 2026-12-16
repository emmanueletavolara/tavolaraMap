import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { User as SupabaseAuthUser } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { DEFAULT_TRAVEL_PREFERENCES, parseTravelPreferences, UserProfile } from '../types/auth';

type SignUpResult = 'signed-in' | 'confirm-email';

interface AuthContextType {
  user: UserProfile | null;
  loading: boolean;
  configured: boolean;
  passwordRecovery: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, name: string) => Promise<SignUpResult>;
  signOut: () => Promise<void>;
  resendConfirmation: (email: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  updatePassword: (newPassword: string) => Promise<void>;
  updateProfileName: (name: string) => Promise<void>;
  refreshProfile: () => Promise<void>;
  clearPasswordRecovery: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const NOT_CONFIGURED = 'Autenticazione non disponibile. Configura Supabase nel file .env.';

export function translateAuthError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? '');
  const lower = raw.toLowerCase();

  if (lower.includes('email not confirmed')) {
    return 'Email non ancora confermata. Apri il link ricevuto via posta (controlla anche Spam) oppure invia di nuovo la conferma.';
  }
  if (lower.includes('invalid login credentials')) {
    return 'Email o password non corretti.';
  }
  if (lower.includes('user already registered') || lower.includes('already been registered')) {
    return 'Esiste già un account con questa email. Passa a "Accedi".';
  }
  if (lower.includes('password should be at least')) {
    return 'La password deve avere almeno 6 caratteri.';
  }
  if (lower.includes('unable to validate email') || lower.includes('invalid email')) {
    return 'Indirizzo email non valido.';
  }
  if (lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'Troppi tentativi ravvicinati. Attendi qualche minuto e riprova.';
  }
  if (lower.includes('same password') || lower.includes('different from the old password')) {
    return 'Scegli una password diversa da quella attuale.';
  }

  return raw || 'Operazione non riuscita.';
}

function fallbackProfileFromAuthUser(authUser: SupabaseAuthUser): UserProfile {
  const metaName =
    authUser.user_metadata && typeof authUser.user_metadata.name === 'string'
      ? authUser.user_metadata.name
      : '';
  return {
    id: authUser.id,
    email: authUser.email ?? '',
    name: metaName || (authUser.email ? authUser.email.split('@')[0] : 'Utente'),
    avatar_url: null,
    travel_preferences: DEFAULT_TRAVEL_PREFERENCES,
    created_at: authUser.created_at ?? '',
  };
}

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

async function fetchProfile(authUser: SupabaseAuthUser): Promise<UserProfile> {
  if (!supabase) {
    return fallbackProfileFromAuthUser(authUser);
  }

  try {
    const { data, error } = await supabase
      .from('user_profiles')
      .select('*')
      .eq('id', authUser.id)
      .maybeSingle();

    if (error) {
      return fallbackProfileFromAuthUser(authUser);
    }

    const parsed = toProfile(data);
    if (!parsed) {
      return fallbackProfileFromAuthUser(authUser);
    }

    return {
      ...parsed,
      email: parsed.email || authUser.email || '',
      name:
        parsed.name ||
        (authUser.user_metadata && typeof authUser.user_metadata.name === 'string'
          ? authUser.user_metadata.name
          : '') ||
        (authUser.email ? authUser.email.split('@')[0] : 'Utente'),
    };
  } catch {
    return fallbackProfileFromAuthUser(authUser);
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(supabase !== null);
  const [passwordRecovery, setPasswordRecovery] = useState(false);
  const configured = supabase !== null;

  useEffect(() => {
    if (!supabase) {
      setUser(null);
      setLoading(false);
      return;
    }

    let active = true;
    const client = supabase;

    const applySession = (authUser: SupabaseAuthUser | undefined) => {
      if (!authUser) {
        setUser(null);
        setLoading(false);
        return;
      }

      // Mostriamo subito un profilo valido dalla sessione, poi lo arricchiamo dal database.
      setUser((current) => (current?.id === authUser.id ? current : fallbackProfileFromAuthUser(authUser)));
      setLoading(false);

      void fetchProfile(authUser).then((profile) => {
        if (!active) {
          return;
        }
        setUser(profile);
      });
    };

    void client.auth
      .getSession()
      .then(({ data: { session } }) => {
        if (!active) {
          return;
        }
        applySession(session?.user);
      })
      .catch(() => {
        if (!active) {
          return;
        }
        setUser(null);
        setLoading(false);
      });

    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        setPasswordRecovery(true);
      }
      setTimeout(() => {
        if (active) {
          applySession(session?.user);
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
      throw new Error(translateAuthError(error));
    }

    if (!data.session || !data.user) {
      return 'confirm-email';
    }

    const profile = await fetchProfile(data.user);
    setUser(profile);
    return 'signed-in';
  };

  const signIn = async (email: string, password: string) => {
    if (!supabase) {
      throw new Error(NOT_CONFIGURED);
    }

    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      throw new Error(translateAuthError(error));
    }
    if (!data.user) {
      throw new Error('Accesso non riuscito.');
    }

    const profile = await fetchProfile(data.user);
    setUser(profile);
  };

  const signOut = async () => {
    if (!supabase) {
      setUser(null);
      return;
    }

    const { error } = await supabase.auth.signOut();
    if (error) {
      throw new Error(translateAuthError(error));
    }
    setPasswordRecovery(false);
    setUser(null);
  };

  const resendConfirmation = async (email: string) => {
    if (!supabase) {
      throw new Error(NOT_CONFIGURED);
    }
    const trimmed = email.trim();
    if (!trimmed) {
      throw new Error('Inserisci prima il tuo indirizzo email.');
    }
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: trimmed,
    });
    if (error) {
      throw new Error(translateAuthError(error));
    }
  };

  const sendPasswordReset = async (email: string) => {
    if (!supabase) {
      throw new Error(NOT_CONFIGURED);
    }
    const trimmed = email.trim();
    if (!trimmed) {
      throw new Error('Inserisci prima il tuo indirizzo email.');
    }
    const redirectTo =
      typeof window !== 'undefined' && window.location?.origin ? window.location.origin : undefined;
    const { error } = await supabase.auth.resetPasswordForEmail(trimmed, {
      redirectTo,
    });
    if (error) {
      throw new Error(translateAuthError(error));
    }
  };

  const updatePassword = async (newPassword: string) => {
    if (!supabase) {
      throw new Error(NOT_CONFIGURED);
    }
    if (newPassword.length < 6) {
      throw new Error('La nuova password deve avere almeno 6 caratteri.');
    }
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) {
      throw new Error(translateAuthError(error));
    }
    setPasswordRecovery(false);
  };

  const updateProfileName = async (name: string) => {
    if (!supabase || !user) {
      throw new Error('Devi accedere prima di modificare il profilo.');
    }
    const trimmed = name.trim();
    if (!trimmed) {
      throw new Error('Inserisci un nome valido.');
    }
    const { error } = await supabase
      .from('user_profiles')
      .update({ name: trimmed })
      .eq('id', user.id);

    if (error) {
      throw new Error('Non sono riuscito ad aggiornare il nome.');
    }

    setUser((current) => (current ? { ...current, name: trimmed } : current));
  };

  const refreshProfile = useCallback(async () => {
    if (!supabase) return;
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.user) {
      setUser(null);
      return;
    }
    const profile = await fetchProfile(session.user);
    setUser(profile);
  }, []);

  const clearPasswordRecovery = useCallback(() => {
    setPasswordRecovery(false);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        configured,
        passwordRecovery,
        signIn,
        signUp,
        signOut,
        resendConfirmation,
        sendPasswordReset,
        updatePassword,
        updateProfileName,
        refreshProfile,
        clearPasswordRecovery,
      }}
    >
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
