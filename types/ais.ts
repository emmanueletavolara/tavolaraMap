export type VesselClass =
  | 'line_ferry'
  | 'ferry'
  | 'sail'
  | 'motor'
  | 'fishing'
  | 'cargo'
  | 'other';

export type FerryRouteDirection =
  | 'to_tavolara'
  | 'to_porto_san_paolo'
  | 'docked_psp'
  | 'docked_tavolara'
  | 'anchored'
  | 'cruising';

export interface FerryFleetVessel {
  id: string;
  name: string;
  mmsi: string | null;
  operator: string;
  route_name: string;
  vessel_kind: 'line_ferry' | 'shuttle' | 'excursion';
  length_m?: number | null;
  capacity?: number | null;
  active: boolean;
  notes: string;
}

export interface AisVessel {
  mmsi: string;
  name: string;
  vessel_class: VesselClass;
  is_line_ferry: boolean;
  ferry_fleet_id?: string | null;
  latitude: number;
  longitude: number;
  sog_kn: number | null;
  cog_deg: number | null;
  heading_deg: number | null;
  nav_status: string;
  length_m?: number | null;
  destination: string;
  route_direction: FerryRouteDirection;
  distance_tavolara_m: number | null;
  source: string;
  observed_at: string;
  /** True solo nell'anteprima dimostrativa esplicita, mai per dati AIS live. */
  is_demo?: boolean;
}

export interface FerryCrossingLog {
  id: string;
  mmsi: string;
  vessel_name: string;
  direction: 'to_tavolara' | 'to_porto_san_paolo';
  departed_at: string;
  arrived_at: string | null;
  duration_min: number | null;
  avg_speed_kn: number | null;
  status: 'in_transit' | 'completed';
}

export interface AisSnapshot {
  fetchedAt: string;
  vessels: AisVessel[];
  fleet: FerryFleetVessel[];
  recentCrossings: FerryCrossingLog[];
  liveAvailable: boolean;
}
