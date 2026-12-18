const url = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim() ?? '';
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? '';
const rawChannel = process.env.EXPO_PUBLIC_APP_CHANNEL?.trim().toLowerCase() ?? '';

function isPlaceholder(value: string): boolean {
  return value.length === 0 || value.includes('your-project') || value.includes('your-anon-key');
}

export const SUPABASE_URL = url;
export const SUPABASE_ANON_KEY = anonKey;

/** Canale web/app: 'v1' (sito pubblico) oppure 'v2' (ambiente implementativo e gestione POI). */
export const APP_CHANNEL: 'v1' | 'v2' = rawChannel === 'v2' ? 'v2' : 'v1';
export const isV2Channel = APP_CHANNEL === 'v2';

/** True only when both public values look like a real project, not the example file. */
export const isSupabaseConfigured =
  url.startsWith('https://') && anonKey.length > 0 && !isPlaceholder(url) && !isPlaceholder(anonKey);
