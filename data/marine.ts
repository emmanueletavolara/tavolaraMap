import { windCardinal } from './occhio';

export const TAVOLARA_MARINE_POINT = {
  latitude: 40.9,
  longitude: 9.76,
};

export const EMODNET_BATHYMETRY_TILES =
  'https://tiles.emodnet-bathymetry.eu/2020/baselayer/web_mercator/{z}/{x}/{y}.png';

export const OPENSEAMAP_SEAMARK_TILES =
  'https://tiles.openseamap.org/seamark/{z}/{x}/{y}.png';

export interface TideExtremum {
  timeIso: string;
  timeLabel: string;
  relativeCm: number;
}

export interface MarineSnapshot {
  fetchedAt: string;
  observedTime: string;
  currentSpeedKn: number | null;
  currentDirectionDeg: number | null;
  currentDirectionCardinal: string;
  seaLevelMslM: number | null;
  tideRelativeCm: number | null;
  tideTrend: 'rising' | 'falling' | 'steady';
  nextHighTide: TideExtremum | null;
  nextLowTide: TideExtremum | null;
  waveHeightM: number | null;
  waveDirectionDeg: number | null;
  wavePeriodS: number | null;
  seaTempC: number | null;
  attribution: string;
}

function numOrNull(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function formatHourRome(iso: string): string {
  // Open-Meteo con timezone=Europe/Rome restituisce "YYYY-MM-DDTHH:MM"
  const m = /T(\d{2}:\d{2})/.exec(iso);
  if (m) return m[1];
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString('it-IT', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Rome',
  });
}

function computeTideAnalysis(
  times: string[],
  heights: (number | null)[],
  nowIso: string
): {
  tideRelativeCm: number | null;
  tideTrend: 'rising' | 'falling' | 'steady';
  nextHighTide: TideExtremum | null;
  nextLowTide: TideExtremum | null;
} {
  const valid = heights.filter((h): h is number => h !== null && Number.isFinite(h));
  if (valid.length < 4 || times.length !== heights.length) {
    return {
      tideRelativeCm: null,
      tideTrend: 'steady',
      nextHighTide: null,
      nextLowTide: null,
    };
  }

  const mean = valid.reduce((a, b) => a + b, 0) / valid.length;
  const nowPrefix = nowIso.slice(0, 13); // YYYY-MM-DDTHH
  let idx = times.findIndex((t) => t.startsWith(nowPrefix));
  if (idx < 0) idx = 0;

  const hNow = heights[idx];
  const hNext = heights[Math.min(heights.length - 1, idx + 1)];
  const tideRelativeCm = hNow != null ? Math.round((hNow - mean) * 100) : null;

  let tideTrend: 'rising' | 'falling' | 'steady' = 'steady';
  if (hNow != null && hNext != null) {
    const diff = hNext - hNow;
    if (diff > 0.008) tideTrend = 'rising';
    else if (diff < -0.008) tideTrend = 'falling';
  }

  let nextHighTide: TideExtremum | null = null;
  let nextLowTide: TideExtremum | null = null;

  for (let i = Math.max(1, idx); i < heights.length - 1; i += 1) {
    const prev = heights[i - 1];
    const cur = heights[i];
    const next = heights[i + 1];
    if (prev == null || cur == null || next == null) continue;

    if (!nextHighTide && cur >= prev && cur > next) {
      nextHighTide = {
        timeIso: times[i],
        timeLabel: formatHourRome(times[i]),
        relativeCm: Math.round((cur - mean) * 100),
      };
    }
    if (!nextLowTide && cur <= prev && cur < next) {
      nextLowTide = {
        timeIso: times[i],
        timeLabel: formatHourRome(times[i]),
        relativeCm: Math.round((cur - mean) * 100),
      };
    }
    if (nextHighTide && nextLowTide) break;
  }

  return { tideRelativeCm, tideTrend, nextHighTide, nextLowTide };
}

export async function loadMarineSnapshot(): Promise<MarineSnapshot | null> {
  const url =
    `https://marine-api.open-meteo.com/v1/marine` +
    `?latitude=${TAVOLARA_MARINE_POINT.latitude}&longitude=${TAVOLARA_MARINE_POINT.longitude}` +
    `&current=ocean_current_velocity,ocean_current_direction,sea_level_height_msl,wave_height,wave_direction,wave_period,sea_surface_temperature` +
    `&hourly=sea_level_height_msl,ocean_current_velocity,ocean_current_direction` +
    `&velocity_unit=kn&timezone=Europe%2FRome&forecast_days=2`;

  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = (await res.json()) as Record<string, unknown>;
    const current = (data.current ?? {}) as Record<string, unknown>;
    const hourly = (data.hourly ?? {}) as Record<string, unknown>;

    const times = Array.isArray(hourly.time)
      ? hourly.time.filter((x): x is string => typeof x === 'string')
      : [];
    const heights = Array.isArray(hourly.sea_level_height_msl)
      ? hourly.sea_level_height_msl.map(numOrNull)
      : [];

    const observedTime =
      typeof current.time === 'string' ? current.time : new Date().toISOString();
    const tide = computeTideAnalysis(times, heights, observedTime);

    const dirDeg = numOrNull(current.ocean_current_direction);

    return {
      fetchedAt: new Date().toISOString(),
      observedTime,
      currentSpeedKn: numOrNull(current.ocean_current_velocity),
      currentDirectionDeg: dirDeg,
      currentDirectionCardinal: windCardinal(dirDeg),
      seaLevelMslM: numOrNull(current.sea_level_height_msl),
      tideRelativeCm: tide.tideRelativeCm,
      tideTrend: tide.tideTrend,
      nextHighTide: tide.nextHighTide,
      nextLowTide: tide.nextLowTide,
      waveHeightM: numOrNull(current.wave_height),
      waveDirectionDeg: numOrNull(current.wave_direction),
      wavePeriodS: numOrNull(current.wave_period),
      seaTempC: numOrNull(current.sea_surface_temperature),
      attribution:
        'Correnti e marea: Open-Meteo Marine (modello ~8 km, solo informativo). Fondali: EMODnet Bathymetry (CC-BY 4.0) e OpenSeaMap.',
    };
  } catch {
    return null;
  }
}

/** Punti di griglia marina attorno a Tavolara, Molara e Porto San Paolo per visualizzare le frecce di corrente. */
export const CURRENT_VECTOR_POINTS: { latitude: number; longitude: number }[] = [
  { latitude: 40.918, longitude: 9.665 },
  { latitude: 40.928, longitude: 9.715 },
  { latitude: 40.912, longitude: 9.752 },
  { latitude: 40.888, longitude: 9.655 },
  { latitude: 40.882, longitude: 9.698 },
  { latitude: 40.865, longitude: 9.675 },
  { latitude: 40.858, longitude: 9.748 },
  { latitude: 40.892, longitude: 9.762 },
];
