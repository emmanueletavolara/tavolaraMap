import { isSupabaseConfigured } from '../config/env';
import { supabase } from '../lib/supabase';

export type OcchioAlert = { code?: string; level?: string; label_it?: string };

export type OcchioState = {
  computed_at: string;
  sky_class: string | null;
  cloud_cover: number | null;
  visibility_index: number | null;
  visibility_class: string | null;
  haze_index: number | null;
  sea_state: string | null;
  wind_speed_kn: number | null;
  wind_gust_kn: number | null;
  wind_dir_deg: number | null;
  temperature_c: number | null;
  humidity_pct: number | null;
  pressure_hpa: number | null;
  rain: boolean | null;
  thunder: boolean | null;
  alerts: OcchioAlert[] | null;
  summary_it: string | null;
};

export type OcchioSource = {
  id: string;
  name: string;
  kind: string;
  page_url: string | null;
  status: string | null;
  observed_at: string | null;
};

export type OcchioSnapshot = {
  computedAt: string | null;
  state: OcchioState;
  alerts: OcchioAlert[];
  sources: OcchioSource[];
  attribution: string;
};

export type OcchioHistoryPoint = {
  computed_at: string;
  wind_speed_kn: number | null;
  temperature_c: number | null;
  sea_state: string | null;
  visibility_index: number | null;
};

const SEA: Record<string, string> = {
  calm: 'calmo',
  rippled: 'poco mosso',
  choppy: 'mosso',
  rough: 'agitato',
};

const SKY: Record<string, string> = {
  clear: 'sereno',
  partly: 'parzialmente nuvoloso',
  overcast: 'coperto',
  rain: 'pioggia',
  fog: 'nebbia',
};

export function seaLabel(value: string | null | undefined): string {
  if (!value) return 'n.d.';
  return SEA[value] ?? value;
}

export function skyLabel(value: string | null | undefined): string {
  if (!value) return 'n.d.';
  return SKY[value] ?? value;
}

export function formatKnots(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return 'n.d.';
  return `${value.toLocaleString('it-IT', { maximumFractionDigits: 1 })} nodi`;
}

export function windCardinal(degrees: number | null | undefined): string {
  if (degrees == null || !Number.isFinite(degrees)) return '';
  const names = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
  const index = Math.round((((degrees % 360) + 360) % 360) / 45) % 8;
  return names[index];
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function toEyeState(raw: Record<string, unknown>, computedAt: string | null): OcchioState {
  const alerts = Array.isArray(raw.alerts) ? (raw.alerts as OcchioAlert[]) : null;
  return {
    computed_at: typeof raw.computed_at === 'string' ? raw.computed_at : computedAt ?? new Date().toISOString(),
    sky_class: typeof raw.sky_class === 'string' ? raw.sky_class : null,
    cloud_cover: numberOrNull(raw.cloud_cover),
    visibility_index: numberOrNull(raw.visibility_index),
    visibility_class: typeof raw.visibility_class === 'string' ? raw.visibility_class : null,
    haze_index: numberOrNull(raw.haze_index),
    sea_state: typeof raw.sea_state === 'string' ? raw.sea_state : null,
    wind_speed_kn: numberOrNull(raw.wind_speed_kn),
    wind_gust_kn: numberOrNull(raw.wind_gust_kn),
    wind_dir_deg: numberOrNull(raw.wind_dir_deg),
    temperature_c: numberOrNull(raw.temperature_c),
    humidity_pct: numberOrNull(raw.humidity_pct),
    pressure_hpa: numberOrNull(raw.pressure_hpa),
    rain: typeof raw.rain === 'boolean' ? raw.rain : null,
    thunder: typeof raw.thunder === 'boolean' ? raw.thunder : null,
    alerts,
    summary_it: typeof raw.summary_it === 'string' ? raw.summary_it : null,
  };
}

function parseSnapshot(payload: unknown): OcchioSnapshot | null {
  const root = asRecord(payload);
  if (!root) return null;
  const stateRaw = asRecord(root.state);
  if (!stateRaw) return null;
  const computedAt = typeof root.computed_at === 'string' ? root.computed_at : null;
  const alerts = Array.isArray(root.alerts) ? (root.alerts as OcchioAlert[]) : [];
  const sources = Array.isArray(root.sources)
    ? root.sources.flatMap((item) => {
        const row = asRecord(item);
        if (!row || typeof row.name !== 'string' || typeof row.id !== 'string') return [];
        return [
          {
            id: row.id,
            name: row.name,
            kind: typeof row.kind === 'string' ? row.kind : '',
            page_url: typeof row.page_url === 'string' ? row.page_url : null,
            status: typeof row.status === 'string' ? row.status : null,
            observed_at: typeof row.observed_at === 'string' ? row.observed_at : null,
          },
        ];
      })
    : [];
  return {
    computedAt,
    state: toEyeState(stateRaw, computedAt),
    alerts,
    sources,
    attribution: typeof root.attribution === 'string' ? root.attribution : '',
  };
}

function parseHistory(payload: unknown): OcchioHistoryPoint[] {
  if (!Array.isArray(payload)) return [];
  return payload.flatMap((item) => {
    const row = asRecord(item);
    if (!row || typeof row.computed_at !== 'string') return [];
    return [
      {
        computed_at: row.computed_at,
        wind_speed_kn: numberOrNull(row.wind_speed_kn),
        temperature_c: numberOrNull(row.temperature_c),
        sea_state: typeof row.sea_state === 'string' ? row.sea_state : null,
        visibility_index: numberOrNull(row.visibility_index),
      },
    ];
  });
}

export async function loadOcchio(): Promise<{ snapshot: OcchioSnapshot | null; history: OcchioHistoryPoint[] }> {
  if (!supabase || !isSupabaseConfigured) {
    return { snapshot: null, history: [] };
  }

  const [stateResult, historyResult] = await Promise.all([
    supabase.rpc('get_occhio_state'),
    supabase.rpc('get_occhio_history', { p_hours: 48 }),
  ]);

  if (stateResult.error) throw stateResult.error;
  if (historyResult.error) throw historyResult.error;

  return {
    snapshot: parseSnapshot(stateResult.data),
    history: parseHistory(historyResult.data),
  };
}

export type AmpReading = {
  temperatureC: number | null;
  humidityPct: number | null;
  windKn: number | null;
  windDir: number | null;
  observedAt: string | null;
  origin: 'stazione' | 'occhio';
};

export async function loadAmpReading(): Promise<AmpReading | null> {
  if (!supabase || !isSupabaseConfigured) return null;

  const { data, error } = await supabase
    .from('eye_observations')
    .select('temperature_c,humidity_pct,wind_speed_kn,wind_dir_deg,observed_at')
    .eq('source_id', 'amp_tavolara_station')
    .order('fetched_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!error && data) {
    const row = data as Record<string, unknown>;
    const reading: AmpReading = {
      temperatureC: numberOrNull(row.temperature_c),
      humidityPct: numberOrNull(row.humidity_pct),
      windKn: numberOrNull(row.wind_speed_kn),
      windDir: numberOrNull(row.wind_dir_deg),
      observedAt: typeof row.observed_at === 'string' ? row.observed_at : null,
      origin: 'stazione',
    };
    if (reading.temperatureC != null || reading.humidityPct != null || reading.windKn != null) {
      return reading;
    }
  }

  const { snapshot } = await loadOcchio();
  if (!snapshot) return null;
  return {
    temperatureC: snapshot.state.temperature_c,
    humidityPct: snapshot.state.humidity_pct,
    windKn: snapshot.state.wind_speed_kn,
    windDir: snapshot.state.wind_dir_deg,
    observedAt: snapshot.computedAt ?? snapshot.state.computed_at,
    origin: 'occhio',
  };
}
