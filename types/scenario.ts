export type MacroZone = 'far' | 'sardinia' | 'island';

export type UserRecurrence = 'first_time' | 'returning' | 'past_memories';

export type ScenarioBlockId =
  | '3d_live'
  | 'storia_curiosita'
  | 'stagionalita'
  | 'webcam_live'
  | 'come_arrivare'
  | 'meteo_occhio'
  | 'luoghi_mancanti'
  | 'finestra_fuori_stagione'
  | 'mappa_ricordi'
  | 'confronto_ieri_oggi'
  | 'meteo_mare_oggi'
  | 'traghetti_porto'
  | 'cale_riparate'
  | 'consigli_prima_volta'
  | 'semaforo_vento'
  | 'servizi_prenotabili'
  | 'mappa_gps'
  | 'regole_amp'
  | 'servizi_vicini'
  | 'orario_rientro'
  | 'percorsi_collegati';

export interface ScenarioFlowConfig {
  id?: string;
  macro_zone: MacroZone;
  recurrence: UserRecurrence;
  headline: string;
  subtitle: string;
  priority_blocks: string[];
  contextual_question: string;
  sort_order: number;
}

export type MemoryCertainty = 'exact' | 'approx' | 'uncertain';

export interface PastMemory {
  id: string;
  poi_id: string | null;
  title: string;
  place_label: string;
  visited_year: number | null;
  period_label: string;
  memory_text: string;
  photo_notes: string;
  photo_urls: string[];
  latitude: number;
  longitude: number;
  certainty: MemoryCertainty;
  created_at: string;
  source?: 'supabase' | 'local';
}

export interface PastMemoryInput {
  id?: string;
  poi_id?: string | null;
  title: string;
  place_label?: string;
  visited_year?: number | null;
  period_label?: string;
  memory_text?: string;
  photo_notes?: string;
  photo_urls?: string[];
  latitude: number;
  longitude: number;
  certainty: MemoryCertainty;
}
