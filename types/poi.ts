export type POICategory = 'beach' | 'mountain' | 'restaurant' | 'port' | 'landmark';

export type POIType =
  | 'location' // luogo fisico
  | 'service' // servizio (bagni, docce, etc.)
  | 'store' // negozio
  | 'dock' // pontile/approdo
  | 'activity'; // escursione/attività

export type IdentityKind = 'luogo' | 'servizio' | 'attivita' | 'custom';

export type PoiStatus = 'draft' | 'review' | 'published';

export type WindDirection = 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SO' | 'O' | 'NO';

export type PoiRelationType =
  | 'percorso_piedi'
  | 'percorso_mare'
  | 'vicino_a'
  | 'parte_di'
  | 'servizio_per'
  | 'alternativa_meteo';

export type PoiRouteDifficulty = 'facile' | 'media' | 'impegnativa' | 'esperto';

export interface PoiSeasonality {
  /** Mesi migliori (1 = Gennaio ... 12 = Dicembre). */
  best_months?: number[];
  /** Mesi sconsigliati o con chiusure/vincoli (1..12). */
  avoid_months?: number[];
  /** Livello affollamento o nota breve stagionale. */
  crowd_level?: string;
  /** Note libere su stagionalità, vincoli AMP, periodi ideali. */
  notes?: string;
}

export interface PoiWeatherProfile {
  /** Venti da cui il luogo è riparato (es. NO = Maestrale). */
  sheltered_from?: WindDirection[];
  /** Venti a cui il luogo è esposto (es. SE = Scirocco). */
  exposed_to?: WindDirection[];
  /** Condizioni meteo e mare ideali. */
  ideal_conditions?: string;
  /** Avvisi meteo o situazioni da evitare. */
  warnings?: string;
}

export interface PoiIdentity {
  id: string;
  slug: string;
  name: string;
  kind: IdentityKind;
  color: string;
  description?: string;
  sort_order?: number;
}

export interface PoiAreaPolygon {
  type: 'Polygon';
  /** Ring di coordinate [longitudine, latitudine] in WGS84. */
  coordinates: [number, number][][];
}

export interface PoiAreaMultiPolygon {
  type: 'MultiPolygon';
  coordinates: [number, number][][][];
}

export type PoiAreaGeometry = PoiAreaPolygon | PoiAreaMultiPolygon;

export interface PoiTrackGeometry {
  type: 'LineString' | 'MultiLineString';
  coordinates: [number, number][] | [number, number][][];
}

export interface PoiRelation {
  id: string;
  from_poi_id: string;
  to_poi_id: string;
  relation_type: PoiRelationType;
  bidirectional: boolean;
  distance_m: number | null;
  duration_min: number | null;
  elevation_gain_m: number | null;
  difficulty: PoiRouteDifficulty | null;
  track_geojson?: PoiTrackGeometry | null;
  notes: string;
  created_at?: string;
}

export interface PoiRelationInput {
  from_poi_id: string;
  to_poi_id: string;
  relation_type: PoiRelationType;
  bidirectional?: boolean;
  distance_m?: number | null;
  duration_min?: number | null;
  elevation_gain_m?: number | null;
  difficulty?: PoiRouteDifficulty | null;
  notes?: string;
}

export type PoiVoiceSourceChannel = 'chat' | 'v2_editor' | 'upload';

export interface PoiVoiceNote {
  id: string;
  poi_id: string | null;
  title: string;
  transcript: string;
  analysis_summary: string;
  extracted_fields: Record<string, unknown>;
  source_channel: PoiVoiceSourceChannel;
  recorded_at: string;
  created_at: string;
}

export interface PoiVoiceNoteInput {
  poi_id: string | null;
  title?: string;
  transcript: string;
  analysis_summary?: string;
  extracted_fields?: Record<string, unknown>;
  source_channel?: PoiVoiceSourceChannel;
}

export interface POI {
  id: string;
  name: string;
  description: string;
  category: POICategory; // zona principale (beach, mountain, etc.)
  type: POIType; // tipo principale per retrocompatibilità
  status: PoiStatus;
  identities: PoiIdentity[]; // una o più identità specifiche (luogo, servizio, attività, ...)
  latitude: number;
  longitude: number;
  elevation_m?: number | null;
  area_geojson?: PoiAreaGeometry | null;
  area_m2?: number | null;
  images_urls: string[];
  accessibility_info: string;
  // Dimensioni narrative e ambientali
  history: string;
  curiosities: string;
  tips: string;
  terrain_types: string[];
  terrain_notes: string;
  seasonality: PoiSeasonality;
  weather_profile: PoiWeatherProfile;
  // Campi per gestire servizi e attività
  opening_hours?: string;
  price_info?: string;
  booking_required?: boolean;
  contact_info?: string;
}

export interface PoiSaveInput {
  id?: string;
  name: string;
  description: string;
  category: POICategory;
  status: PoiStatus;
  identityIds: string[];
  /** Usato per derivare il campo legacy `type` su public.pois. */
  primaryIdentitySlug?: string;
  latitude: number;
  longitude: number;
  elevation_m?: number | null;
  area_geojson: PoiAreaPolygon | null;
  accessibility_info: string;
  history: string;
  curiosities: string;
  tips: string;
  terrain_types: string[];
  terrain_notes: string;
  seasonality: PoiSeasonality;
  weather_profile: PoiWeatherProfile;
  opening_hours?: string;
  price_info?: string;
  booking_required: boolean;
  contact_info?: string;
}
