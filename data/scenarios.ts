import AsyncStorage from '@react-native-async-storage/async-storage';
import { isSupabaseConfigured } from '../config/env';
import { DEFAULT_SCENARIO_FLOWS } from '../constants/scenarios';
import { supabase } from '../lib/supabase';
import {
  MacroZone,
  MemoryCertainty,
  PastMemory,
  PastMemoryInput,
  ScenarioFlowConfig,
  UserRecurrence,
} from '../types/scenario';

const LOCAL_MEMORIES_KEY = '@tavolaramap/past_memories_v1';

const MACRO_ZONES = new Set<MacroZone>(['far', 'sardinia', 'island']);
const RECURRENCES = new Set<UserRecurrence>(['first_time', 'returning', 'past_memories']);
const CERTAINTIES = new Set<MemoryCertainty>(['exact', 'approx', 'uncertain']);

function normalizeScenarioFlow(row: unknown): ScenarioFlowConfig | null {
  if (!row || typeof row !== 'object') return null;
  const r = row as Record<string, unknown>;
  if (
    typeof r.macro_zone !== 'string' ||
    !MACRO_ZONES.has(r.macro_zone as MacroZone) ||
    typeof r.recurrence !== 'string' ||
    !RECURRENCES.has(r.recurrence as UserRecurrence) ||
    typeof r.headline !== 'string'
  ) {
    return null;
  }

  return {
    id: typeof r.id === 'string' ? r.id : undefined,
    macro_zone: r.macro_zone as MacroZone,
    recurrence: r.recurrence as UserRecurrence,
    headline: r.headline,
    subtitle: typeof r.subtitle === 'string' ? r.subtitle : '',
    priority_blocks: Array.isArray(r.priority_blocks)
      ? r.priority_blocks.filter((item): item is string => typeof item === 'string')
      : [],
    contextual_question: typeof r.contextual_question === 'string' ? r.contextual_question : '',
    sort_order: typeof r.sort_order === 'number' ? r.sort_order : 100,
  };
}

function normalizeMemory(row: unknown, source: 'supabase' | 'local'): PastMemory | null {
  if (!row || typeof row !== 'object') return null;
  const r = row as Record<string, unknown>;
  const lat = Number(r.latitude);
  const lon = Number(r.longitude);
  if (
    typeof r.id !== 'string' ||
    typeof r.title !== 'string' ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lon)
  ) {
    return null;
  }

  const rawYear = r.visited_year;
  const visitedYear =
    rawYear !== null && rawYear !== undefined && Number.isFinite(Number(rawYear))
      ? Math.round(Number(rawYear))
      : null;

  return {
    id: r.id,
    poi_id: typeof r.poi_id === 'string' ? r.poi_id : null,
    title: r.title,
    place_label: typeof r.place_label === 'string' ? r.place_label : '',
    visited_year: visitedYear,
    period_label: typeof r.period_label === 'string' ? r.period_label : '',
    memory_text: typeof r.memory_text === 'string' ? r.memory_text : '',
    photo_notes: typeof r.photo_notes === 'string' ? r.photo_notes : '',
    photo_urls: Array.isArray(r.photo_urls)
      ? r.photo_urls.filter((item): item is string => typeof item === 'string')
      : [],
    latitude: lat,
    longitude: lon,
    certainty:
      typeof r.certainty === 'string' && CERTAINTIES.has(r.certainty as MemoryCertainty)
        ? (r.certainty as MemoryCertainty)
        : 'approx',
    created_at: typeof r.created_at === 'string' ? r.created_at : new Date().toISOString(),
    source,
  };
}

function sortMemoriesChronologically(list: PastMemory[]): PastMemory[] {
  return [...list].sort((a, b) => {
    const ya = a.visited_year ?? 9999;
    const yb = b.visited_year ?? 9999;
    if (ya !== yb) return ya - yb;
    return b.created_at.localeCompare(a.created_at);
  });
}

export async function loadScenarioFlows(): Promise<{
  flows: ScenarioFlowConfig[];
  fromDatabase: boolean;
}> {
  if (!supabase || !isSupabaseConfigured) {
    return { flows: DEFAULT_SCENARIO_FLOWS, fromDatabase: false };
  }

  try {
    const { data, error } = await supabase
      .from('scenario_flows')
      .select('*')
      .order('sort_order', { ascending: true });

    if (error || !data || data.length === 0) {
      return { flows: DEFAULT_SCENARIO_FLOWS, fromDatabase: false };
    }

    const parsed = data
      .map(normalizeScenarioFlow)
      .filter((item): item is ScenarioFlowConfig => item !== null);

    if (parsed.length === 0) {
      return { flows: DEFAULT_SCENARIO_FLOWS, fromDatabase: false };
    }

    // Completa eventuali coppie mancanti con i default locali.
    const merged = DEFAULT_SCENARIO_FLOWS.map(
      (def) =>
        parsed.find(
          (row) => row.macro_zone === def.macro_zone && row.recurrence === def.recurrence
        ) ?? def
    );
    return { flows: merged, fromDatabase: true };
  } catch {
    return { flows: DEFAULT_SCENARIO_FLOWS, fromDatabase: false };
  }
}

export async function saveScenarioFlow(config: ScenarioFlowConfig): Promise<ScenarioFlowConfig> {
  if (!supabase || !isSupabaseConfigured) {
    throw new Error('Supabase non configurato.');
  }

  const { data, error } = await supabase
    .from('scenario_flows')
    .upsert(
      {
        macro_zone: config.macro_zone,
        recurrence: config.recurrence,
        headline: config.headline.trim(),
        subtitle: config.subtitle.trim(),
        priority_blocks: config.priority_blocks,
        contextual_question: config.contextual_question.trim(),
        sort_order: config.sort_order,
      },
      { onConflict: 'macro_zone,recurrence' }
    )
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(
      error?.message ||
        'Impossibile salvare la regia dello scenario (verifica che la migrazione sia applicata).'
    );
  }

  const parsed = normalizeScenarioFlow(data);
  if (!parsed) {
    throw new Error('Risposta scenario non riconosciuta.');
  }
  return parsed;
}

async function readLocalMemories(): Promise<PastMemory[]> {
  try {
    const raw = await AsyncStorage.getItem(LOCAL_MEMORIES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return sortMemoriesChronologically(
      parsed
        .map((item) => normalizeMemory(item, 'local'))
        .filter((item): item is PastMemory => item !== null)
    );
  } catch {
    return [];
  }
}

async function writeLocalMemories(items: PastMemory[]): Promise<void> {
  try {
    await AsyncStorage.setItem(LOCAL_MEMORIES_KEY, JSON.stringify(items));
  } catch {
    // Ignora errori quota storage locale.
  }
}

export async function loadPastMemories(userId?: string | null): Promise<{
  memories: PastMemory[];
  storage: 'supabase' | 'local';
}> {
  if (supabase && isSupabaseConfigured && userId) {
    try {
      const { data, error } = await supabase
        .from('user_past_memories')
        .select('*')
        .eq('user_id', userId)
        .order('visited_year', { ascending: true, nullsFirst: false })
        .order('created_at', { ascending: false });

      if (!error && Array.isArray(data)) {
        const parsed = data
          .map((row) => normalizeMemory(row, 'supabase'))
          .filter((item): item is PastMemory => item !== null);
        return { memories: sortMemoriesChronologically(parsed), storage: 'supabase' };
      }
    } catch {
      // Fallback trasparente su memoria locale.
    }
  }

  const local = await readLocalMemories();
  return { memories: local, storage: 'local' };
}

export async function savePastMemory(
  input: PastMemoryInput,
  userId?: string | null
): Promise<{ memory: PastMemory; storage: 'supabase' | 'local' }> {
  const trimmedTitle = input.title.trim();
  if (!trimmedTitle) {
    throw new Error('Inserisci un titolo per questo ricordo (es. «Bagno allo Spalmatore»).');
  }

  const cleanPayload = {
    poi_id: input.poi_id ?? null,
    title: trimmedTitle,
    place_label: (input.place_label ?? '').trim(),
    visited_year:
      typeof input.visited_year === 'number' && Number.isFinite(input.visited_year)
        ? Math.round(input.visited_year)
        : null,
    period_label: (input.period_label ?? '').trim(),
    memory_text: (input.memory_text ?? '').trim(),
    photo_notes: (input.photo_notes ?? '').trim(),
    photo_urls: input.photo_urls ?? [],
    latitude: Number(input.latitude.toFixed(6)),
    longitude: Number(input.longitude.toFixed(6)),
    certainty: input.certainty,
  };

  if (supabase && isSupabaseConfigured && userId) {
    try {
      const query = input.id
        ? supabase
            .from('user_past_memories')
            .update(cleanPayload)
            .eq('id', input.id)
            .eq('user_id', userId)
            .select('*')
            .single()
        : supabase
            .from('user_past_memories')
            .insert({ ...cleanPayload, user_id: userId })
            .select('*')
            .single();

      const { data, error } = await query;
      if (!error && data) {
        const parsed = normalizeMemory(data, 'supabase');
        if (parsed) {
          return { memory: parsed, storage: 'supabase' };
        }
      }
    } catch {
      // Fallback locale se la tabella non è ancora stata applicata.
    }
  }

  const existing = await readLocalMemories();
  const nowIso = new Date().toISOString();
  const localItem: PastMemory = {
    id: input.id || `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    ...cleanPayload,
    created_at: nowIso,
    source: 'local',
  };

  const next = existing.some((item) => item.id === localItem.id)
    ? existing.map((item) => (item.id === localItem.id ? localItem : item))
    : [localItem, ...existing];

  await writeLocalMemories(sortMemoriesChronologically(next));
  return { memory: localItem, storage: 'local' };
}

export async function deletePastMemory(
  memoryId: string,
  userId?: string | null
): Promise<void> {
  if (supabase && isSupabaseConfigured && userId && !memoryId.startsWith('local-')) {
    try {
      const { error } = await supabase
        .from('user_past_memories')
        .delete()
        .eq('id', memoryId)
        .eq('user_id', userId);
      if (!error) {
        return;
      }
    } catch {
      // Continua con eventuale rimozione locale.
    }
  }

  const existing = await readLocalMemories();
  const next = existing.filter((item) => item.id !== memoryId);
  await writeLocalMemories(next);
}
