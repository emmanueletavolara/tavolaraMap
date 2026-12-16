const url = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim() ?? '';
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? '';

function isPlaceholder(value: string): boolean {
  return value.length === 0 || value.includes('your-project') || value.includes('your-anon-key');
}

export const SUPABASE_URL = url;
export const SUPABASE_ANON_KEY = anonKey;

/** True only when both public values look like a real project, not the example file. */
export const isSupabaseConfigured =
  url.startsWith('https://') && anonKey.length > 0 && !isPlaceholder(url) && !isPlaceholder(anonKey);
