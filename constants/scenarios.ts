import {
  MacroZone,
  MemoryCertainty,
  ScenarioFlowConfig,
  UserRecurrence,
} from '../types/scenario';
import { haversineDistanceM } from '../utils/geometry';

export const TAVOLARA_CENTER = {
  latitude: 40.905,
  longitude: 9.705,
};

export const MACRO_ZONE_ORDER: MacroZone[] = ['far', 'sardinia', 'island'];

export const MACRO_ZONE_META: Record<
  MacroZone,
  { label: string; shortLabel: string; rangeHint: string; color: string; bg: string }
> = {
  far: {
    label: 'Lontano dalla Sardegna',
    shortLabel: 'Lontano',
    rangeHint: '> 80 km o da casa',
    color: '#1d4ed8',
    bg: '#dbeafe',
  },
  sardinia: {
    label: 'In Sardegna / Costa nord',
    shortLabel: 'In Sardegna',
    rangeHint: '3 - 80 km (Olbia, Porto San Paolo)',
    color: '#0f766e',
    bg: '#ccfbf1',
  },
  island: {
    label: 'Su Tavolara',
    shortLabel: 'Sull’isola',
    rangeHint: '< 3 km (Isola / AMP)',
    color: '#166534',
    bg: '#dcfce7',
  },
};

export const RECURRENCE_ORDER: UserRecurrence[] = [
  'first_time',
  'returning',
  'past_memories',
];

export const RECURRENCE_META: Record<
  UserRecurrence,
  { label: string; shortLabel: string; description: string; color: string; bg: string }
> = {
  first_time: {
    label: 'Prima volta',
    shortLabel: 'Prima volta',
    description: 'Non sono ancora stato a Tavolara.',
    color: '#0369a1',
    bg: '#e0f2fe',
  },
  returning: {
    label: 'Ci sono già stato',
    shortLabel: 'Già stato',
    description: 'Conosco già l’isola e torno a esplorarla.',
    color: '#15803d',
    bg: '#dcfce7',
  },
  past_memories: {
    label: 'Tanti anni fa (foto e ricordi)',
    shortLabel: 'Ricordi passati',
    description: 'Ho foto o ricordi di anni fa e voglio ricostruire la mappa di ciò che ho visto.',
    color: '#9a3412',
    bg: '#ffedd5',
  },
};

export const SCENARIO_BLOCK_LABELS: Record<string, string> = {
  '3d_live': 'Vista 3D dal vivo',
  storia_curiosita: 'Storia e curiosità',
  stagionalita: 'Periodi migliori',
  webcam_live: 'Webcam Live AMP',
  come_arrivare: 'Come arrivare',
  meteo_occhio: 'Occhio Unico meteo',
  luoghi_mancanti: 'Luoghi ancora da vedere',
  finestra_fuori_stagione: 'Weekend fuori stagione',
  mappa_ricordi: 'Mappa dei miei ricordi',
  confronto_ieri_oggi: 'Ieri nei ricordi vs Oggi',
  meteo_mare_oggi: 'Meteo e mare oggi',
  traghetti_porto: 'Traghetti Porto San Paolo',
  cale_riparate: 'Cale riparate dal vento',
  consigli_prima_volta: 'Consigli prima visita',
  semaforo_vento: 'Semaforo vento live',
  servizi_prenotabili: 'Servizi e ristoro',
  mappa_gps: 'Mappa GPS sull’isola',
  regole_amp: 'Regole AMP',
  servizi_vicini: 'Servizi vicini',
  orario_rientro: 'Ultimo traghetto rientro',
  percorsi_collegati: 'Sentieri e percorsi',
};

export const ALL_SCENARIO_BLOCKS = Object.keys(SCENARIO_BLOCK_LABELS);

export const MEMORY_CERTAINTY_META: Record<
  MemoryCertainty,
  { label: string; color: string; bg: string; hint: string }
> = {
  exact: {
    label: 'Punto esatto',
    color: '#166534',
    bg: '#dcfce7',
    hint: 'Riconosco esattamente dov’ero.',
  },
  approx: {
    label: 'Più o meno qui',
    color: '#92400e',
    bg: '#fef3c7',
    hint: 'Ricordo la zona ma non il metro preciso.',
  },
  uncertain: {
    label: 'Da ritrovare',
    color: '#9a3412',
    bg: '#ffedd5',
    hint: 'Ho una foto o un ricordo, voglio ritrovare il punto.',
  },
};

export const MEMORY_CERTAINTY_ORDER: MemoryCertainty[] = ['exact', 'approx', 'uncertain'];

export const DEFAULT_SCENARIO_FLOWS: ScenarioFlowConfig[] = [
  {
    macro_zone: 'far',
    recurrence: 'first_time',
    headline: 'Scopri Tavolara da lontano',
    subtitle:
      'Esplora l’isola in 3D con il cielo reale, leggi storie e curiosità e scopri il periodo migliore per venire.',
    priority_blocks: ['3d_live', 'storia_curiosita', 'stagionalita', 'webcam_live', 'come_arrivare'],
    contextual_question: 'In quale periodo dell’anno ti piacerebbe visitare Tavolara?',
    sort_order: 10,
  },
  {
    macro_zone: 'far',
    recurrence: 'returning',
    headline: 'Bentornato a Tavolara, anche da lontano',
    subtitle:
      'Guarda com’è il mare adesso dalla webcam e scopri gli angoli dell’isola che ancora ti mancano.',
    priority_blocks: ['webcam_live', 'meteo_occhio', 'luoghi_mancanti', '3d_live', 'finestra_fuori_stagione'],
    contextual_question: 'Quale lato dell’isola vorresti esplorare nel prossimo ritorno?',
    sort_order: 20,
  },
  {
    macro_zone: 'far',
    recurrence: 'past_memories',
    headline: 'Ritrova sulla mappa la Tavolara dei tuoi ricordi',
    subtitle:
      'Usa le tue foto e ciò che ricordi di tanti anni fa per segnare i luoghi visti e confrontarli con l’isola di oggi.',
    priority_blocks: ['mappa_ricordi', '3d_live', 'confronto_ieri_oggi', 'storia_curiosita', 'webcam_live'],
    contextual_question: 'In che anno o periodo sei stato a Tavolara l’ultima volta?',
    sort_order: 30,
  },
  {
    macro_zone: 'sardinia',
    recurrence: 'first_time',
    headline: 'Sei vicino a Tavolara: prepariamo la traversata',
    subtitle:
      'Controlla vento, mare e webcam di Cala Tramontana per decidere se partire oggi o domani da Porto San Paolo.',
    priority_blocks: ['meteo_mare_oggi', 'webcam_live', 'traghetti_porto', 'cale_riparate', 'consigli_prima_volta'],
    contextual_question: 'Con chi vieni sull’isola (da solo, coppia, famiglia o amici)?',
    sort_order: 40,
  },
  {
    macro_zone: 'sardinia',
    recurrence: 'returning',
    headline: 'Si parte oggi per Tavolara?',
    subtitle:
      'Semaforo rapido su vento, mare e traghetti da Porto San Paolo per scegliere subito la cala giusta.',
    priority_blocks: ['semaforo_vento', 'webcam_live', 'traghetti_porto', 'cale_riparate', 'servizi_prenotabili'],
    contextual_question: 'Preferisci mare calmo in spiaggia o un percorso panoramico?',
    sort_order: 50,
  },
  {
    macro_zone: 'sardinia',
    recurrence: 'past_memories',
    headline: 'Sei a un passo dai luoghi dei tuoi ricordi',
    subtitle:
      'Apri la tua mappa dei ricordi per vedere quali posti di tanti anni fa puoi rivedere oggi con questo meteo.',
    priority_blocks: ['mappa_ricordi', 'semaforo_vento', 'traghetti_porto', 'webcam_live', 'confronto_ieri_oggi'],
    contextual_question: 'C’è una foto o una cala precisa che vuoi ritrovare in questa gita?',
    sort_order: 60,
  },
  {
    macro_zone: 'island',
    recurrence: 'first_time',
    headline: 'Benvenuto su Tavolara',
    subtitle:
      'Orientati subito sulla mappa, scopri le cale riparate dal vento di oggi, i servizi vicini e le regole dell’AMP.',
    priority_blocks: ['mappa_gps', 'cale_riparate', 'regole_amp', 'servizi_vicini', 'orario_rientro'],
    contextual_question: 'Quanto tempo ti fermi oggi sull’isola?',
    sort_order: 70,
  },
  {
    macro_zone: 'island',
    recurrence: 'returning',
    headline: 'Sei di nuovo sull’isola',
    subtitle:
      'Punta dritto ai sentieri meno battuti, alle cale riparate dal vento attuale e ai luoghi che ancora non hai segnato.',
    priority_blocks: ['mappa_gps', 'semaforo_vento', 'percorsi_collegati', 'luoghi_mancanti', 'orario_rientro'],
    contextual_question: 'Vuoi segnare una nuova tappa nella tua mappa personale?',
    sort_order: 80,
  },
  {
    macro_zone: 'island',
    recurrence: 'past_memories',
    headline: 'Cammina dentro i tuoi ricordi di Tavolara',
    subtitle:
      'Confronta dal vivo i luoghi delle tue vecchie foto con la mappa GPS e aggiungi nuove memorie al tuo percorso.',
    priority_blocks: ['mappa_ricordi', 'mappa_gps', 'confronto_ieri_oggi', 'semaforo_vento', 'orario_rientro'],
    contextual_question: 'Hai riconosciuto il punto esatto di una tua vecchia foto?',
    sort_order: 90,
  },
];

export function scenarioKey(zone: MacroZone, recurrence: UserRecurrence): string {
  return `${zone}:${recurrence}`;
}

export function detectMacroZoneFromCoord(
  coord: { latitude: number; longitude: number } | null | undefined
): MacroZone {
  if (!coord || !Number.isFinite(coord.latitude) || !Number.isFinite(coord.longitude)) {
    return 'far';
  }
  const distM = haversineDistanceM(coord, TAVOLARA_CENTER);
  if (distM <= 3_000) return 'island';
  if (distM <= 80_000) return 'sardinia';
  return 'far';
}
