import { isPoiCategory } from '../constants/categories';
import { isSupabaseConfigured } from '../config/env';
import { supabase } from '../lib/supabase';
import { POI, POIType } from '../types/poi';
import { SAMPLE_POIS } from './samplePois';

export type PoiSource = 'supabase' | 'sample';

export type PoiLoadResult = {
  pois: POI[];
  source: PoiSource;
};

const POI_TYPES = new Set<POIType>(['location', 'service', 'store', 'dock', 'activity']);

function isPoiType(value: unknown): value is POIType {
  return typeof value === 'string' && POI_TYPES.has(value as POIType);
}

function normalizePoi(row: unknown): POI | null {
  if (!row || typeof row !== 'object') {
    return null;
  }

  const record = row as Record<string, unknown>;
  const latitude = Number(record.latitude);
  const longitude = Number(record.longitude);
  const category = record.category;

  if (typeof record.id !== 'string' || typeof record.name !== 'string') {
    return null;
  }
  if (typeof category !== 'string' || !isPoiCategory(category)) {
    return null;
  }
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return null;
  }

  const images = Array.isArray(record.images_urls)
    ? record.images_urls.filter((item): item is string => typeof item === 'string')
    : [];

  return {
    id: record.id,
    name: record.name,
    description: typeof record.description === 'string' ? record.description : '',
    category,
    type: isPoiType(record.type) ? record.type : 'location',
    latitude,
    longitude,
    images_urls: images,
    accessibility_info: typeof record.accessibility_info === 'string' ? record.accessibility_info : '',
    opening_hours: typeof record.opening_hours === 'string' ? record.opening_hours : undefined,
    price_info: typeof record.price_info === 'string' ? record.price_info : undefined,
    booking_required: record.booking_required === true,
    contact_info: typeof record.contact_info === 'string' ? record.contact_info : undefined,
  };
}

export async function loadPois(): Promise<PoiLoadResult> {
  if (!supabase || !isSupabaseConfigured) {
    return { pois: SAMPLE_POIS, source: 'sample' };
  }

  try {
    const { data, error } = await supabase.from('pois').select('*').order('name');
    if (error) {
      throw error;
    }

    const pois = (data ?? []).map(normalizePoi).filter((poi): poi is POI => poi !== null);
    if (pois.length === 0) {
      return { pois: SAMPLE_POIS, source: 'sample' };
    }

    return { pois, source: 'supabase' };
  } catch {
    console.warn('POI da Supabase non disponibili, uso i dati di esempio.');
    return { pois: SAMPLE_POIS, source: 'sample' };
  }
}
