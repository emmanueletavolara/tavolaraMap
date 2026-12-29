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
  PoiRelation,
  PoiRelationInput,
  PoiRelationType,
  PoiRouteDifficulty,
  PoiSaveInput,
  PoiSeasonality,
  PoiStatus,
  POIType,
  PoiVoiceNote,
  PoiVoiceNoteInput,
  PoiVoiceSourceChannel,
  PoiWeatherProfile,
  WindDirection,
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
const POI_STATUSES = new Set<PoiStatus>(['draft', 'review', 'published']);
const WIND_DIRS = new Set<WindDirection>(['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO']);
const RELATION_TYPE_SET = new Set<PoiRelationType>([
  'percorso_piedi',
  'percorso_mare',
  'vicino_a',
  'parte_di',
  'servizio_per',
  'alternativa_meteo',
]);
const DIFFICULTY_SET = new Set<PoiRouteDifficulty>(['facile', 'media', 'impegnativa', 'esperto']);
const VOICE_CHANNEL_SET = new Set<PoiVoiceSourceChannel>(['chat', 'v2_editor', 'upload']);

function isPoiType(value: unknown): value is POIType {
  return typeof value === 'string' && POI_TYPES.has(value as POIType);
}

function isIdentityKind(value: unknown): value is IdentityKind {
  return typeof value === 'string' && IDENTITY_KINDS.has(value as IdentityKind);
}

function isPoiStatus(value: unknown): value is PoiStatus {
  return typeof value === 'string' && POI_STATUSES.has(value as PoiStatus);
}

function parseMonthArray(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  const unique = new Set<number>();
  for (const item of value) {
    const n = Number(item);
    if (Number.isInteger(n) && n >= 1 && n <= 12) {
      unique.add(n);
    }
  }
  return Array.from(unique).sort((a, b) => a - b);
}

function parseWindArray(value: unknown): WindDirection[] {
  if (!Array.isArray(value)) return [];
  const unique = new Set<WindDirection>();
  for (const item of value) {
    if (typeof item === 'string' && WIND_DIRS.has(item as WindDirection)) {
      unique.add(item as WindDirection);
    }
  }
  return Array.from(unique);
}

function parseSeasonality(value: unknown): PoiSeasonality {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {};
  }
  const record = value as Record<string, unknown>;
  const best_months = parseMonthArray(record.best_months);
  const avoid_months = parseMonthArray(record.avoid_months);
  const crowd_level = typeof record.crowd_level === 'string' ? record.crowd_level.trim() : '';
  const notes = typeof record.notes === 'string' ? record.notes.trim() : '';

  const out: PoiSeasonality = {};
  if (best_months.length > 0) out.best_months = best_months;
  if (avoid_months.length > 0) out.avoid_months = avoid_months;
  if (crowd_level) out.crowd_level = crowd_level;
  if (notes) out.notes = notes;
  return out;
}

function parseWeatherProfile(value: unknown): PoiWeatherProfile {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {};
  }
  const record = value as Record<string, unknown>;
  const sheltered_from = parseWindArray(record.sheltered_from);
  const exposed_to = parseWindArray(record.exposed_to);
  const ideal_conditions =
    typeof record.ideal_conditions === 'string' ? record.ideal_conditions.trim() : '';
  const warnings = typeof record.warnings === 'string' ? record.warnings.trim() : '';

  const out: PoiWeatherProfile = {};
  if (sheltered_from.length > 0) out.sheltered_from = sheltered_from;
  if (exposed_to.length > 0) out.exposed_to = exposed_to;
  if (ideal_conditions) out.ideal_conditions = ideal_conditions;
  if (warnings) out.warnings = warnings;
  return out;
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
  const terrainTypes = Array.isArray(record.terrain_types)
    ? record.terrain_types.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    : [];
  const type = isPoiType(record.type) ? record.type : 'location';
  const status = isPoiStatus(record.status) ? record.status : 'published';
  const areaM2 =
    record.area_m2 !== null && record.area_m2 !== undefined && Number.isFinite(Number(record.area_m2))
      ? Number(record.area_m2)
      : null;
  const elevationM =
    record.elevation_m !== null &&
    record.elevation_m !== undefined &&
    Number.isFinite(Number(record.elevation_m))
      ? Number(record.elevation_m)
      : null;

  return {
    id: record.id,
    name: record.name,
    description: typeof record.description === 'string' ? record.description : '',
    category,
    type,
    status,
    identities: extractIdentities(record, type),
    latitude,
    longitude,
    elevation_m: elevationM,
    area_geojson: parsePoiAreaGeometry(record.area_geojson),
    area_m2: areaM2,
    images_urls: images,
    accessibility_info: typeof record.accessibility_info === 'string' ? record.accessibility_info : '',
    history: typeof record.history === 'string' ? record.history : '',
    curiosities: typeof record.curiosities === 'string' ? record.curiosities : '',
    tips: typeof record.tips === 'string' ? record.tips : '',
    terrain_types: terrainTypes,
    terrain_notes: typeof record.terrain_notes === 'string' ? record.terrain_notes : '',
    seasonality: parseSeasonality(record.seasonality),
    weather_profile: parseWeatherProfile(record.weather_profile),
    opening_hours: typeof record.opening_hours === 'string' ? record.opening_hours : undefined,
    price_info: typeof record.price_info === 'string' ? record.price_info : undefined,
    booking_required: record.booking_required === true,
    contact_info: typeof record.contact_info === 'string' ? record.contact_info : undefined,
  };
}

function normalizeRelation(row: unknown): PoiRelation | null {
  if (!row || typeof row !== 'object') return null;
  const record = row as Record<string, unknown>;
  if (
    typeof record.id !== 'string' ||
    typeof record.from_poi_id !== 'string' ||
    typeof record.to_poi_id !== 'string' ||
    typeof record.relation_type !== 'string' ||
    !RELATION_TYPE_SET.has(record.relation_type as PoiRelationType)
  ) {
    return null;
  }

  const intOrNull = (v: unknown) =>
    v !== null && v !== undefined && Number.isFinite(Number(v)) ? Math.round(Number(v)) : null;

  return {
    id: record.id,
    from_poi_id: record.from_poi_id,
    to_poi_id: record.to_poi_id,
    relation_type: record.relation_type as PoiRelationType,
    bidirectional: record.bidirectional !== false,
    distance_m: intOrNull(record.distance_m),
    duration_min: intOrNull(record.duration_min),
    elevation_gain_m: intOrNull(record.elevation_gain_m),
    difficulty:
      typeof record.difficulty === 'string' &&
      DIFFICULTY_SET.has(record.difficulty as PoiRouteDifficulty)
        ? (record.difficulty as PoiRouteDifficulty)
        : null,
    notes: typeof record.notes === 'string' ? record.notes : '',
    created_at: typeof record.created_at === 'string' ? record.created_at : undefined,
  };
}

function normalizeVoiceNote(row: unknown): PoiVoiceNote | null {
  if (!row || typeof row !== 'object') return null;
  const record = row as Record<string, unknown>;
  if (typeof record.id !== 'string' || typeof record.transcript !== 'string') {
    return null;
  }
  const sourceChannel =
    typeof record.source_channel === 'string' &&
    VOICE_CHANNEL_SET.has(record.source_channel as PoiVoiceSourceChannel)
      ? (record.source_channel as PoiVoiceSourceChannel)
      : 'chat';

  return {
    id: record.id,
    poi_id: typeof record.poi_id === 'string' ? record.poi_id : null,
    title: typeof record.title === 'string' ? record.title : '',
    transcript: record.transcript,
    analysis_summary: typeof record.analysis_summary === 'string' ? record.analysis_summary : '',
    extracted_fields:
      record.extracted_fields &&
      typeof record.extracted_fields === 'object' &&
      !Array.isArray(record.extracted_fields)
        ? (record.extracted_fields as Record<string, unknown>)
        : {},
    source_channel: sourceChannel,
    recorded_at:
      typeof record.recorded_at === 'string' ? record.recorded_at : new Date().toISOString(),
    created_at:
      typeof record.created_at === 'string' ? record.created_at : new Date().toISOString(),
  };
}

export async function loadPois(options?: {
  includeSamplesWhenEmpty?: boolean;
  includeDrafts?: boolean;
}): Promise<PoiLoadResult> {
  const includeSamplesWhenEmpty = options?.includeSamplesWhenEmpty ?? true;
  const includeDrafts = options?.includeDrafts ?? false;

  if (!supabase || !isSupabaseConfigured) {
    return { pois: includeSamplesWhenEmpty ? SAMPLE_POIS : [], source: 'sample' };
  }

  try {
    let response = await supabase
      .from('pois')
      .select('*, poi_identities(identities(id, slug, name, kind, color, description, sort_order))')
      .order('name');

    if (response.error) {
      response = await supabase.from('pois').select('*').order('name');
    }

    if (response.error) {
      throw response.error;
    }

    const parsed = (response.data ?? [])
      .map(normalizePoi)
      .filter((poi): poi is POI => poi !== null);

    const pois = includeDrafts ? parsed : parsed.filter((poi) => poi.status === 'published');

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

function isMissingRichSchemaError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const code = error.code ?? '';
  const msg = (error.message ?? '').toLowerCase();
  return (
    code === '42703' ||
    code === 'PGRST204' ||
    msg.includes('could not find') ||
    msg.includes('does not exist')
  );
}

export async function savePoi(
  input: PoiSaveInput,
  availableIdentities: PoiIdentity[]
): Promise<POI> {
  const client = supabase;
  if (!client || !isSupabaseConfigured) {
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

  const basePayload = {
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

  const richPayload = {
    ...basePayload,
    status: input.status,
    elevation_m:
      typeof input.elevation_m === 'number' && Number.isFinite(input.elevation_m)
        ? Number(input.elevation_m.toFixed(1))
        : null,
    history: input.history.trim(),
    curiosities: input.curiosities.trim(),
    tips: input.tips.trim(),
    terrain_types: input.terrain_types,
    terrain_notes: input.terrain_notes.trim(),
    seasonality: parseSeasonality(input.seasonality),
    weather_profile: parseWeatherProfile(input.weather_profile),
  };

  const hasRichContent =
    input.status !== 'published' ||
    richPayload.elevation_m !== null ||
    richPayload.history.length > 0 ||
    richPayload.curiosities.length > 0 ||
    richPayload.tips.length > 0 ||
    richPayload.terrain_types.length > 0 ||
    richPayload.terrain_notes.length > 0 ||
    Object.keys(richPayload.seasonality).length > 0 ||
    Object.keys(richPayload.weather_profile).length > 0;

  let poiId = input.id;

  const persistRow = async (payload: Record<string, unknown>) => {
    if (poiId) {
      return client.from('pois').update(payload).eq('id', poiId).select('id').single();
    }
    return client.from('pois').insert(payload).select('id').single();
  };

  let writeResult = await persistRow(richPayload);

  if (writeResult.error && isMissingRichSchemaError(writeResult.error)) {
    if (hasRichContent) {
      throw new Error(
        'I nuovi campi ricchi del POI richiedono l’applicazione della migrazione 20261229210000_poi_rich_relations_voice.sql su Supabase.'
      );
    }
    writeResult = await persistRow(basePayload);
  }

  if (writeResult.error || !writeResult.data) {
    throw new Error(
      writeResult.error?.message ||
        (poiId
          ? 'Impossibile aggiornare il punto di interesse.'
          : 'Impossibile salvare il nuovo punto di interesse.')
    );
  }

  poiId = writeResult.data.id as string;

  // Sincronizza la tabella ponte poi_identities.
  const { error: deleteLinksError } = await client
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

  const { error: insertLinksError } = await client.from('poi_identities').insert(rows);
  if (insertLinksError) {
    throw new Error(
      insertLinksError.message || 'Punto salvato, ma non sono riuscito a collegare le identità.'
    );
  }

  const { data: fullRow, error: reloadError } = await client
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

export async function loadPoiRelations(poiId?: string): Promise<{
  relations: PoiRelation[];
  available: boolean;
}> {
  if (!supabase || !isSupabaseConfigured) {
    return { relations: [], available: false };
  }

  try {
    let query = supabase.from('poi_relations').select('*').order('created_at', { ascending: false });
    if (poiId) {
      query = query.or(`from_poi_id.eq.${poiId},to_poi_id.eq.${poiId}`);
    }
    const { data, error } = await query;
    if (error) {
      if (isMissingRichSchemaError(error) || error.code === '42P01' || error.code === 'PGRST205') {
        return { relations: [], available: false };
      }
      throw error;
    }

    const relations = (data ?? [])
      .map(normalizeRelation)
      .filter((item): item is PoiRelation => item !== null);
    return { relations, available: true };
  } catch {
    return { relations: [], available: false };
  }
}

export async function savePoiRelation(input: PoiRelationInput): Promise<PoiRelation> {
  if (!supabase || !isSupabaseConfigured) {
    throw new Error('Supabase non configurato.');
  }
  if (input.from_poi_id === input.to_poi_id) {
    throw new Error('Seleziona un altro punto di interesse da collegare.');
  }

  const { data, error } = await supabase
    .from('poi_relations')
    .insert({
      from_poi_id: input.from_poi_id,
      to_poi_id: input.to_poi_id,
      relation_type: input.relation_type,
      bidirectional: input.bidirectional ?? true,
      distance_m: input.distance_m ?? null,
      duration_min: input.duration_min ?? null,
      elevation_gain_m: input.elevation_gain_m ?? null,
      difficulty: input.difficulty ?? null,
      notes: (input.notes ?? '').trim(),
    })
    .select('*')
    .single();

  if (error) {
    if (error.code === '23505') {
      throw new Error('Questa relazione tra i due punti esiste già.');
    }
    if (isMissingRichSchemaError(error) || error.code === '42P01' || error.code === 'PGRST205') {
      throw new Error(
        'La tabella delle relazioni tra POI richiede la migrazione 20261229210000_poi_rich_relations_voice.sql su Supabase.'
      );
    }
    throw new Error(error.message || 'Impossibile salvare la relazione tra i due POI.');
  }

  const normalized = normalizeRelation(data);
  if (!normalized) {
    throw new Error('Relazione salvata ma formato non riconosciuto.');
  }
  return normalized;
}

export async function deletePoiRelation(relationId: string): Promise<void> {
  if (!supabase || !isSupabaseConfigured) {
    throw new Error('Supabase non configurato.');
  }
  const { error } = await supabase.from('poi_relations').delete().eq('id', relationId);
  if (error) {
    throw new Error(error.message || 'Impossibile eliminare la relazione.');
  }
}

export async function loadPoiVoiceNotes(poiId: string): Promise<{
  notes: PoiVoiceNote[];
  available: boolean;
}> {
  if (!supabase || !isSupabaseConfigured) {
    return { notes: [], available: false };
  }

  try {
    const { data, error } = await supabase
      .from('poi_voice_notes')
      .select('*')
      .eq('poi_id', poiId)
      .order('created_at', { ascending: false });

    if (error) {
      if (isMissingRichSchemaError(error) || error.code === '42P01' || error.code === 'PGRST205') {
        return { notes: [], available: false };
      }
      throw error;
    }

    const notes = (data ?? [])
      .map(normalizeVoiceNote)
      .filter((item): item is PoiVoiceNote => item !== null);
    return { notes, available: true };
  } catch {
    return { notes: [], available: false };
  }
}

export async function savePoiVoiceNote(input: PoiVoiceNoteInput): Promise<PoiVoiceNote> {
  if (!supabase || !isSupabaseConfigured) {
    throw new Error('Supabase non configurato.');
  }
  const transcript = input.transcript.trim();
  if (!transcript) {
    throw new Error('Inserisci il testo della nota vocale o della trascrizione.');
  }

  const { data, error } = await supabase
    .from('poi_voice_notes')
    .insert({
      poi_id: input.poi_id,
      title: (input.title ?? '').trim(),
      transcript,
      analysis_summary: (input.analysis_summary ?? '').trim(),
      extracted_fields: input.extracted_fields ?? {},
      source_channel: input.source_channel ?? 'v2_editor',
    })
    .select('*')
    .single();

  if (error) {
    if (isMissingRichSchemaError(error) || error.code === '42P01' || error.code === 'PGRST205') {
      throw new Error(
        'L’archivio delle note vocali richiede la migrazione 20261229210000_poi_rich_relations_voice.sql su Supabase.'
      );
    }
    throw new Error(error.message || 'Impossibile salvare la nota vocale.');
  }

  const normalized = normalizeVoiceNote(data);
  if (!normalized) {
    throw new Error('Nota vocale salvata ma formato non riconosciuto.');
  }
  return normalized;
}

export async function deletePoiVoiceNote(noteId: string): Promise<void> {
  if (!supabase || !isSupabaseConfigured) {
    throw new Error('Supabase non configurato.');
  }
  const { error } = await supabase.from('poi_voice_notes').delete().eq('id', noteId);
  if (error) {
    throw new Error(error.message || 'Impossibile eliminare la nota vocale.');
  }
}
