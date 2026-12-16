export type POICategory = 'beach' | 'mountain' | 'restaurant' | 'port' | 'landmark';

export type POIType =
  | 'location' // luogo fisico
  | 'service' // servizio (bagni, docce, etc.)
  | 'store' // negozio
  | 'dock' // pontile/approdo
  | 'activity'; // escursione/attività

export type IdentityKind = 'luogo' | 'servizio' | 'attivita' | 'custom';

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

export interface POI {
  id: string;
  name: string;
  description: string;
  category: POICategory; // zona principale (beach, mountain, etc.)
  type: POIType; // tipo principale per retrocompatibilità
  identities: PoiIdentity[]; // una o più identità specifiche (luogo, servizio, attività, ...)
  latitude: number;
  longitude: number;
  area_geojson?: PoiAreaGeometry | null;
  area_m2?: number | null;
  images_urls: string[];
  accessibility_info: string;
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
  identityIds: string[];
  /** Usato per derivare il campo legacy `type` su public.pois. */
  primaryIdentitySlug?: string;
  latitude: number;
  longitude: number;
  area_geojson: PoiAreaPolygon | null;
  accessibility_info: string;
  opening_hours?: string;
  price_info?: string;
  booking_required: boolean;
  contact_info?: string;
}
