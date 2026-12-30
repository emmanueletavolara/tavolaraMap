import { isSupabaseConfigured } from '../config/env';
import { supabase } from '../lib/supabase';
import {
  AisSnapshot,
  AisVessel,
  FerryCrossingLog,
  FerryFleetVessel,
  FerryRouteDirection,
  VesselClass,
} from '../types/ais';
import { haversineDistanceM } from '../utils/geometry';

export const FERRY_ROUTE_CORRIDOR: { latitude: number; longitude: number }[] = [
  { latitude: 40.88104, longitude: 9.63752 }, // Molo Porto San Paolo
  { latitude: 40.8862, longitude: 9.6565 },
  { latitude: 40.8908, longitude: 9.6725 },
  { latitude: 40.89398, longitude: 9.68316 }, // Approdo Spalmatore di Terra
];

export const VESSEL_CLASS_META: Record<
  VesselClass,
  { label: string; glyph: string; color: string }
> = {
  line_ferry: { label: 'Traghetto di linea', glyph: '🚢', color: '#dc2626' },
  ferry: { label: 'Traghetto / Passeggeri', glyph: '⛴️', color: '#ea580c' },
  sail: { label: 'Barca a vela', glyph: '⛵', color: '#0284c7' },
  motor: { label: 'Barca a motore / Yacht', glyph: '🚤', color: '#0f766e' },
  fishing: { label: 'Peschereccio', glyph: '🛥️', color: '#7c3aed' },
  cargo: { label: 'Nave commerciale', glyph: '🛳️', color: '#475569' },
  other: { label: 'Imbarcazione', glyph: '⚓', color: '#334155' },
};

export const ROUTE_DIRECTION_LABELS: Record<FerryRouteDirection, string> = {
  to_tavolara: 'In navigazione → Tavolara',
  to_porto_san_paolo: 'In navigazione → Porto San Paolo',
  docked_psp: 'Ormeggiato a Porto San Paolo',
  docked_tavolara: 'Ormeggiato allo Spalmatore',
  anchored: 'Alla fonda / fermo',
  cruising: 'In navigazione nel raggio di Tavolara',
};

const KNOWN_FLEET_FALLBACK: FerryFleetVessel[] = [
  {
    id: 'fleet-invincibile',
    name: "L'Invincibile",
    mmsi: null,
    operator: 'Compagnia Traghetti Tavolara',
    route_name: 'Porto San Paolo - Tavolara',
    vessel_kind: 'line_ferry',
    active: true,
    notes: 'Motonave di linea storica Porto San Paolo - Spalmatore di Terra.',
  },
  {
    id: 'fleet-falcone',
    name: 'Il Falcone',
    mmsi: null,
    operator: 'Compagnia Traghetti Tavolara',
    route_name: 'Porto San Paolo - Tavolara',
    vessel_kind: 'line_ferry',
    active: true,
    notes: 'Motonave di linea Porto San Paolo - Spalmatore di Terra.',
  },
  {
    id: 'fleet-sir-lawrence',
    name: 'Il Sir Lawrence',
    mmsi: null,
    operator: 'Compagnia Traghetti Tavolara',
    route_name: 'Porto San Paolo - Tavolara',
    vessel_kind: 'line_ferry',
    active: true,
    notes: 'Motonave di linea Porto San Paolo - Spalmatore di Terra.',
  },
  {
    id: 'fleet-onda-ii',
    name: "L'Onda II",
    mmsi: null,
    operator: 'Compagnia Traghetti Tavolara',
    route_name: 'Porto San Paolo - Tavolara',
    vessel_kind: 'line_ferry',
    active: true,
    notes: 'Motonave di linea Porto San Paolo - Spalmatore di Terra.',
  },
];

const VESSEL_CLASSES = new Set<VesselClass>([
  'line_ferry',
  'ferry',
  'sail',
  'motor',
  'fishing',
  'cargo',
  'other',
]);

const ROUTE_DIRS = new Set<FerryRouteDirection>([
  'to_tavolara',
  'to_porto_san_paolo',
  'docked_psp',
  'docked_tavolara',
  'anchored',
  'cruising',
]);

function normalizeVessel(row: unknown): AisVessel | null {
  if (!row || typeof row !== 'object') return null;
  const r = row as Record<string, unknown>;
  const lat = Number(r.latitude);
  const lon = Number(r.longitude);
  if (typeof r.mmsi !== 'string' || !Number.isFinite(lat) || !Number.isFinite(lon)) {
    return null;
  }

  const numOrNull = (v: unknown) =>
    v !== null && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : null;

  return {
    mmsi: r.mmsi,
    name: typeof r.name === 'string' && r.name.trim() ? r.name.trim() : `MMSI ${r.mmsi}`,
    vessel_class:
      typeof r.vessel_class === 'string' && VESSEL_CLASSES.has(r.vessel_class as VesselClass)
        ? (r.vessel_class as VesselClass)
        : 'motor',
    is_line_ferry: r.is_line_ferry === true,
    ferry_fleet_id: typeof r.ferry_fleet_id === 'string' ? r.ferry_fleet_id : null,
    latitude: lat,
    longitude: lon,
    sog_kn: numOrNull(r.sog_kn),
    cog_deg: numOrNull(r.cog_deg),
    heading_deg: numOrNull(r.heading_deg),
    nav_status: typeof r.nav_status === 'string' ? r.nav_status : '',
    length_m: numOrNull(r.length_m),
    destination: typeof r.destination === 'string' ? r.destination : '',
    route_direction:
      typeof r.route_direction === 'string' &&
      ROUTE_DIRS.has(r.route_direction as FerryRouteDirection)
        ? (r.route_direction as FerryRouteDirection)
        : 'cruising',
    distance_tavolara_m:
      numOrNull(r.distance_tavolara_m) ??
      haversineDistanceM({ latitude: lat, longitude: lon }, { latitude: 40.905, longitude: 9.705 }),
    source: typeof r.source === 'string' ? r.source : 'ais',
    observed_at: typeof r.observed_at === 'string' ? r.observed_at : new Date().toISOString(),
  };
}

function normalizeFleet(row: unknown): FerryFleetVessel | null {
  if (!row || typeof row !== 'object') return null;
  const r = row as Record<string, unknown>;
  if (typeof r.id !== 'string' || typeof r.name !== 'string') return null;
  return {
    id: r.id,
    name: r.name,
    mmsi: typeof r.mmsi === 'string' ? r.mmsi : null,
    operator: typeof r.operator === 'string' ? r.operator : 'Compagnia Traghetti Tavolara',
    route_name: typeof r.route_name === 'string' ? r.route_name : 'Porto San Paolo - Tavolara',
    vessel_kind:
      r.vessel_kind === 'shuttle' || r.vessel_kind === 'excursion' ? r.vessel_kind : 'line_ferry',
    length_m: typeof r.length_m === 'number' ? r.length_m : null,
    capacity: typeof r.capacity === 'number' ? r.capacity : null,
    active: r.active !== false,
    notes: typeof r.notes === 'string' ? r.notes : '',
  };
}

function normalizeCrossing(row: unknown): FerryCrossingLog | null {
  if (!row || typeof row !== 'object') return null;
  const r = row as Record<string, unknown>;
  if (typeof r.id !== 'string' || typeof r.vessel_name !== 'string' || typeof r.departed_at !== 'string') {
    return null;
  }
  return {
    id: r.id,
    mmsi: typeof r.mmsi === 'string' ? r.mmsi : '',
    vessel_name: r.vessel_name,
    direction: r.direction === 'to_porto_san_paolo' ? 'to_porto_san_paolo' : 'to_tavolara',
    departed_at: r.departed_at,
    arrived_at: typeof r.arrived_at === 'string' ? r.arrived_at : null,
    duration_min: typeof r.duration_min === 'number' ? r.duration_min : null,
    avg_speed_kn: typeof r.avg_speed_kn === 'number' ? r.avg_speed_kn : null,
    status: r.status === 'completed' ? 'completed' : 'in_transit',
  };
}

export async function loadAisSnapshot(maxAgeMin = 45): Promise<AisSnapshot> {
  const empty: AisSnapshot = {
    fetchedAt: new Date().toISOString(),
    vessels: [],
    fleet: KNOWN_FLEET_FALLBACK,
    recentCrossings: [],
    liveAvailable: false,
  };

  if (!supabase || !isSupabaseConfigured) {
    return empty;
  }

  try {
    const { data, error } = await supabase.rpc('get_ais_snapshot', { p_max_age_min: maxAgeMin });
    if (error || !data || typeof data !== 'object') {
      return empty;
    }

    const payload = data as Record<string, unknown>;
    const vessels = Array.isArray(payload.vessels)
      ? payload.vessels.map(normalizeVessel).filter((v): v is AisVessel => v !== null)
      : [];
    const fleet = Array.isArray(payload.fleet)
      ? payload.fleet.map(normalizeFleet).filter((f): f is FerryFleetVessel => f !== null)
      : [];
    const recentCrossings = Array.isArray(payload.recent_crossings)
      ? payload.recent_crossings
          .map(normalizeCrossing)
          .filter((c): c is FerryCrossingLog => c !== null)
      : [];

    return {
      fetchedAt: typeof payload.fetched_at === 'string' ? payload.fetched_at : new Date().toISOString(),
      vessels,
      fleet: fleet.length > 0 ? fleet : KNOWN_FLEET_FALLBACK,
      recentCrossings,
      liveAvailable: true,
    };
  } catch {
    return empty;
  }
}

/**
 * Imbarcazioni dimostrative (etichettate esplicitamente is_demo=true) per testare
 * visivamente il rendering 2D/3D prima di collegare una chiave AIS o un ricevitore locale.
 */
export function buildDemoAisVessels(nowMs = Date.now()): AisVessel[] {
  const phase = ((nowMs / 1000) % 180) / 180; // ciclo lento da 3 minuti lungo la rotta
  const ferryOutT = phase;
  const ferryBackT = (phase + 0.5) % 1;

  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const psp = FERRY_ROUTE_CORRIDOR[0];
  const spalm = FERRY_ROUTE_CORRIDOR[FERRY_ROUTE_CORRIDOR.length - 1];
  const isoNow = new Date(nowMs).toISOString();

  return [
    {
      mmsi: '247000001',
      name: "L'Invincibile (Demo)",
      vessel_class: 'line_ferry',
      is_line_ferry: true,
      latitude: lerp(psp.latitude, spalm.latitude, ferryOutT),
      longitude: lerp(psp.longitude, spalm.longitude, ferryOutT),
      sog_kn: 11.4,
      cog_deg: 69,
      heading_deg: 69,
      nav_status: 'In navigazione',
      length_m: 19,
      destination: 'TAVOLARA',
      route_direction: 'to_tavolara',
      distance_tavolara_m: haversineDistanceM(
        {
          latitude: lerp(psp.latitude, spalm.latitude, ferryOutT),
          longitude: lerp(psp.longitude, spalm.longitude, ferryOutT),
        },
        { latitude: 40.905, longitude: 9.705 }
      ),
      source: 'demo',
      observed_at: isoNow,
      is_demo: true,
    },
    {
      mmsi: '247000002',
      name: 'Il Falcone (Demo)',
      vessel_class: 'line_ferry',
      is_line_ferry: true,
      latitude: lerp(spalm.latitude, psp.latitude, ferryBackT),
      longitude: lerp(spalm.longitude, psp.longitude, ferryBackT),
      sog_kn: 10.8,
      cog_deg: 249,
      heading_deg: 249,
      nav_status: 'In navigazione',
      length_m: 18,
      destination: 'PORTO SAN PAOLO',
      route_direction: 'to_porto_san_paolo',
      distance_tavolara_m: haversineDistanceM(
        {
          latitude: lerp(spalm.latitude, psp.latitude, ferryBackT),
          longitude: lerp(spalm.longitude, psp.longitude, ferryBackT),
        },
        { latitude: 40.905, longitude: 9.705 }
      ),
      source: 'demo',
      observed_at: isoNow,
      is_demo: true,
    },
    {
      mmsi: '247000003',
      name: 'Vela Molara (Demo)',
      vessel_class: 'sail',
      is_line_ferry: false,
      latitude: 40.8785,
      longitude: 9.7115,
      sog_kn: 5.6,
      cog_deg: 325,
      heading_deg: 325,
      nav_status: 'A vela',
      length_m: 13,
      destination: 'PISCINE MOLARA',
      route_direction: 'cruising',
      distance_tavolara_m: 2990,
      source: 'demo',
      observed_at: isoNow,
      is_demo: true,
    },
    {
      mmsi: '247000004',
      name: 'Yacht Spalmatore (Demo)',
      vessel_class: 'motor',
      is_line_ferry: false,
      latitude: 40.8968,
      longitude: 9.6762,
      sog_kn: 0.2,
      cog_deg: 110,
      heading_deg: 110,
      nav_status: 'Alla fonda',
      length_m: 16,
      destination: 'SPALMATORE',
      route_direction: 'anchored',
      distance_tavolara_m: 2580,
      source: 'demo',
      observed_at: isoNow,
      is_demo: true,
    },
    {
      mmsi: '247000005',
      name: 'Barca Capo Ceraso (Demo)',
      vessel_class: 'motor',
      is_line_ferry: false,
      latitude: 40.9165,
      longitude: 9.6695,
      sog_kn: 14.2,
      cog_deg: 135,
      heading_deg: 135,
      nav_status: 'In navigazione',
      length_m: 11,
      destination: 'TAVOLARA',
      route_direction: 'cruising',
      distance_tavolara_m: 3250,
      source: 'demo',
      observed_at: isoNow,
      is_demo: true,
    },
  ];
}
