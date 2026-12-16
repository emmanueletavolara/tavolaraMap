import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';
import { isSupabaseConfigured, SUPABASE_ANON_KEY, SUPABASE_URL } from '../config/env';

function createSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured) {
    return null;
  }

  try {
    return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        storage: AsyncStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: Platform.OS === 'web',
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'errore sconosciuto';
    console.warn(`Configurazione Supabase non valida (${message}). L'app usa i dati di esempio.`);
    return null;
  }
}

export const supabase = createSupabaseClient();
