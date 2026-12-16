import { isPoiCategory } from '../constants/categories';
import {
  DEFAULT_IDENTITIES,
  identityFromLegacyType,
  legacyTypeFromIdentity,
  slugifyIdentityName,
} from '../constants/identities';
import { isSupabaseConfigured } from '../config/env';
import { supabase } from '../lib/supabase';
import {
  IdentityKind,
  POI,
  PoiIdentity,
  PoiSaveInput,
  POIType,
} from '../types/poi';
import { parsePoiAreaGeometry } from '../utils/geometry';
import { SAMPLE_POIS } from './samplePois';

export type PoiSource = 'supabase' | 'sample';

export type PoiLoadResult = {
  pois: POI[];
  source: PoiSource;
};

const POI_TYPES = new Set<POIType>(['location', 'service', 'store', 'dock', 'activity']);
const IDENTITY_KINDS = new Set<IdentityKind>(['luogo', 'servizio', 'attivita', 'custom']);

function isPoiType(value: unknown): value is POIType {
  return typeof value === 'string' && POI_TYPES.has(value as POIType);
}

function isIdentityKind(value: unknown): value is IdentityKind {
  return typeof value === 'string' && IDENTITY_KINDS.has(value as IdentityKind);
}

function normalizeIdentity(row: unknown): PoiIdentity | null {
  if (!row || typeof row !== 'object') {
    return null;
  }
  const record = row as Record<string, unknown>;
  if (
    typeof record.id !== 'string' ||
    typeof record.slug !== 'string' ||
    typeof record.name !== 'string'
  ) {
    return null;
  }

  return {
    id: record.id,
    slug: record.slug,
    name: record.name,
    kind: isIdentityKind(record.kind) ? record.kind : 'custom',
    color: typeof record.color === 'string' && record.color ? record.color : '#0066cc',
    description: typeof record.description === 'string' ? record.description : '',
    sort_order: typeof record.sort_order === 'number' ? record.sort_order : 100,
  };
}

function extractIdentities(record: Record<string, unknown>, fallbackType: POIType): PoiIdentity[] {
  const rawLinks = record.poi_identities;
  const items: PoiIdentity[] = [];

  if (Array.isArray(rawLinks)) {
    for (const link of rawLinks) {
      if (!link || typeof link !== 'object') continue;
      const nested = (link as Record<string, unknown>).identities;
      const candidate = Array.isArray(nested) ? nested[0] : nested;
      const parsed = normalizeIdentity(candidate);
      if (parsed && !items.some((existing) => existing.id === parsed.id)) {
        items.push(parsed);
      }
    }
  }

  if (items.length === 0) {
    items.push(identityFromLegacyType(fallbackType));
  }

  return items.sort((a, b) => (a.sort_order ?? 100) - (b.sort_order ?? 100));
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
  const type = isPoiType(record.type) ? record.type : 'location';
  const areaM2 =
    record.area_m2 !== null && record.area_m2 !== undefined && Number.isFinite(Number(record.area_m2))
      ? Number(record.area_m2)
      : null;

  return {
    id: record.id,
    name: record.name,
    description: typeof record.description === 'string' ? record.description : '',
    category,
    type,
    identities: extractIdentities(record, type),
    latitude,
    longitude,
    area_geojson: parsePoiAreaGeometry(record.area_geojson),
    area_m2: areaM2,
    images_urls: images,
    accessibility_info: typeof record.accessibility_info === 'string' ? record.accessibility_info : '',
    opening_hours: typeof record.opening_hours === 'string' ? record.opening_hours : undefined,
    price_info: typeof record.price_info === 'string' ? record.price_info : undefined,
    booking_required: record.booking_required === true,
    contact_info: typeof record.contact_info === 'string' ? record.contact_info : undefined,
  };
}

export async function loadPois(options?: { includeSamplesWhenEmpty?: boolean }): Promise<PoiLoadResult> {
  const includeSamplesWhenEmpty = options?.includeSamplesWhenEmpty ?? true;

  if (!supabase || !isSupabaseConfigured) {
    return { pois: includeSamplesWhenEmpty ? SAMPLE_POIS : [], source: 'sample' };
  }

  try {
    // Prima proviamo con la relazione poi_identities -> identities.
    let response = await supabase
      .from('pois')
      .select('*, poi_identities(identities(id, slug, name, kind, color, description, sort_order))')
      .order('name');

    // Fallback trasparente se la nuova migrazione non è ancora stata applicata sul progetto Supabase.
    if (response.error) {
      response = await supabase.from('pois').select('*').order('name');
    }

    if (response.error) {
      throw response.error;
    }

    const pois = (response.data ?? [])
      .map(normalizePoi)
      .filter((poi): poi is POI => poi !== null);

    if (pois.length === 0) {
      return {
        pois: includeSamplesWhenEmpty ? SAMPLE_POIS : [],
        source: includeSamplesWhenEmpty ? 'sample' : 'supabase',
      };
    }

    return { pois, source: 'supabase' };
  } catch {
    console.warn('POI da Supabase non disponibili, uso i dati di esempio.');
    return { pois: includeSamplesWhenEmpty ? SAMPLE_POIS : [], source: 'sample' };
  }
}

export async function loadIdentities(): Promise<{
  identities: PoiIdentity[];
  fromDatabase: boolean;
}> {
  if (!supabase || !isSupabaseConfigured) {
    return { identities: DEFAULT_IDENTITIES, fromDatabase: false };
  }

  try {
    const { data, error } = await supabase
      .from('identities')
      .select('id, slug, name, kind, color, description, sort_order')
      .order('sort_order', { ascending: true })
      .order('name', { ascending: true });

    if (error) {
      throw error;
    }

    const parsed = (data ?? [])
      .map(normalizeIdentity)
      .filter((item): item is PoiIdentity => item !== null);

    if (parsed.length === 0) {
      return { identities: DEFAULT_IDENTITIES, fromDatabase: false };
    }

    return { identities: parsed, fromDatabase: true };
  } catch {
    return { identities: DEFAULT_IDENTITIES, fromDatabase: false };
  }
}

export async function checkIsPoiEditor(): Promise<boolean> {
  if (!supabase || !isSupabaseConfigured) {
    return false;
  }

  try {
    const { data, error } = await supabase.rpc('is_poi_editor');
    if (error) {
      return false;
    }
    return data === true;
  } catch {
    return false;
  }
}

export async function createIdentity(input: {
  name: string;
  kind: IdentityKind;
  color: string;
  description?: string;
}): Promise<PoiIdentity> {
  if (!supabase || !isSupabaseConfigured) {
    throw new Error('Supabase non configurato.');
  }

  const trimmedName = input.name.trim();
  const slug = slugifyIdentityName(trimmedName);
  if (!trimmedName || !slug) {
    throw new Error('Inserisci un nome valido per la nuova identità.');
  }

  const { data, error } = await supabase
    .from('identities')
    .insert({
      slug,
      name: trimmedName,
      kind: input.kind,
      color: input.color,
      description: (input.description ?? '').trim(),
    })
    .select('id, slug, name, kind, color, description, sort_order')
    .single();

  if (error) {
    throw new Error(error.message || 'Impossibile creare la nuova identità.');
  }

  const parsed = normalizeIdentity(data);
  if (!parsed) {
    throw new Error('Risposta non valida dal database.');
  }
  return parsed;
}

export async function savePoi(
  input: PoiSaveInput,
  availableIdentities: PoiIdentity[]
): Promise<POI> {
  if (!supabase || !isSupabaseConfigured) {
    throw new Error('Supabase non configurato.');
  }

  const trimmedName = input.name.trim();
  if (!trimmedName) {
    throw new Error('Inserisci il nome del punto di interesse.');
  }
  if (input.identityIds.length === 0) {
    throw new Error('Seleziona almeno un’identità per questo punto (es. Luogo, Servizio o Attività).');
  }

  const primaryIdentity = availableIdentities.find((item) => item.id === input.identityIds[0]);
  const legacyType = legacyTypeFromIdentity(primaryIdentity);

  const payload = {
    name: trimmedName,
    description: input.description.trim(),
    category: input.category,
    type: legacyType,
    latitude: Number(input.latitude.toFixed(6)),
    longitude: Number(input.longitude.toFixed(6)),
    area_geojson: input.area_geojson,
    accessibility_info: input.accessibility_info.trim(),
    opening_hours: input.opening_hours?.trim() || null,
    price_info: input.price_info?.trim() || null,
    booking_required: input.booking_required,
    contact_info: input.contact_info?.trim() || null,
  };

  let poiId = input.id;

  if (poiId) {
    const { data, error } = await supabase
      .from('pois')
      .update(payload)
      .eq('id', poiId)
      .select('id')
      .single();

    if (error || !data) {
      throw new Error(error?.message || 'Impossibile aggiornare il punto di interesse.');
    }
    poiId = data.id as string;
  } else {
    const { data, error } = await supabase
      .from('pois')
      .insert(payload)
      .select('id')
      .single();

    if (error || !data) {
      throw new Error(error?.message || 'Impossibile salvare il nuovo punto di interesse.');
    }
    poiId = data.id as string;
  }

  // Sincronizza la tabella ponte poi_identities.
  const { error: deleteLinksError } = await supabase
    .from('poi_identities')
    .delete()
    .eq('poi_id', poiId);

  if (deleteLinksError) {
    throw new Error(
      deleteLinksError.message || 'Punto salvato, ma non sono riuscito ad aggiornare le identità.'
    );
  }

  const rows = input.identityIds.map((identityId) => ({
    poi_id: poiId,
    identity_id: identityId,
  }));

  const { error: insertLinksError } = await supabase.from('poi_identities').insert(rows);
  if (insertLinksError) {
    throw new Error(
      insertLinksError.message || 'Punto salvato, ma non sono riuscito a collegare le identità.'
    );
  }

  const { data: fullRow, error: reloadError } = await supabase
    .from('pois')
    .select('*, poi_identities(identities(id, slug, name, kind, color, description, sort_order))')
    .eq('id', poiId)
    .single();

  if (reloadError || !fullRow) {
    throw new Error(reloadError?.message || 'Punto salvato, ricarica l’elenco per vederlo.');
  }

  const normalized = normalizePoi(fullRow);
  if (!normalized) {
    throw new Error('Punto salvato ma formato non riconosciuto.');
  }
  return normalized;
}

export async function deletePoi(poiId: string): Promise<void> {
  if (!supabase || !isSupabaseConfigured) {
    throw new Error('Supabase non configurato.');
  }

  const { error } = await supabase.from('pois').delete().eq('id', poiId);
  if (error) {
    throw new Error(error.message || 'Impossibile eliminare il punto di interesse.');
  }
}
