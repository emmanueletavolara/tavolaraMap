import { windCardinal } from '../data/occhio';
import {
  POI,
  PoiRelationType,
  PoiRouteDifficulty,
  PoiStatus,
  PoiWeatherProfile,
  WindDirection,
} from '../types/poi';

export const POI_STATUS_META: Record<
  PoiStatus,
  { label: string; color: string; bg: string; description: string }
> = {
  draft: {
    label: 'Bozza',
    color: '#92400e',
    bg: '#fef3c7',
    description: 'Visibile solo agli editor su V2, in attesa di completamento.',
  },
  review: {
    label: 'In revisione',
    color: '#1d4ed8',
    bg: '#dbeafe',
    description: 'Pronto per la rilettura insieme prima della pubblicazione su V1.',
  },
  published: {
    label: 'Pubblicato',
    color: '#166534',
    bg: '#dcfce7',
    description: 'Visibile a tutti i visitatori sul sito pubblico V1.',
  },
};

export const POI_STATUS_ORDER: PoiStatus[] = ['draft', 'review', 'published'];

export const WIND_DIRECTIONS: { code: WindDirection; name: string }[] = [
  { code: 'N', name: 'Tramontana' },
  { code: 'NE', name: 'Grecale' },
  { code: 'E', name: 'Levante' },
  { code: 'SE', name: 'Scirocco' },
  { code: 'S', name: 'Ostro' },
  { code: 'SO', name: 'Libeccio' },
  { code: 'O', name: 'Ponente' },
  { code: 'NO', name: 'Maestrale' },
];

export const WIND_NAME_BY_CODE: Record<WindDirection, string> = WIND_DIRECTIONS.reduce(
  (acc, item) => {
    acc[item.code] = item.name;
    return acc;
  },
  {} as Record<WindDirection, string>
);

export const TERRAIN_TYPE_OPTIONS: { slug: string; label: string }[] = [
  { slug: 'sabbia', label: 'Sabbia' },
  { slug: 'ciottoli', label: 'Ciottoli / ghiaia' },
  { slug: 'calcare', label: 'Roccia calcarea' },
  { slug: 'granito', label: 'Granito' },
  { slug: 'scogliera', label: 'Scogliera' },
  { slug: 'macchia', label: 'Macchia mediterranea' },
  { slug: 'sentiero_terra', label: 'Sentiero sterrato' },
  { slug: 'sentiero_esposto', label: 'Sentiero esposto / ferrata' },
  { slug: 'banchina', label: 'Molo / banchina' },
  { slug: 'fondale_sabbioso', label: 'Fondale sabbioso' },
  { slug: 'posidonia', label: 'Prateria di posidonia' },
  { slug: 'fondale_roccioso', label: 'Fondale roccioso' },
];

export const TERRAIN_LABEL_BY_SLUG: Record<string, string> = TERRAIN_TYPE_OPTIONS.reduce(
  (acc, item) => {
    acc[item.slug] = item.label;
    return acc;
  },
  {} as Record<string, string>
);

export const MONTH_SHORT_LABELS = [
  'Gen',
  'Feb',
  'Mar',
  'Apr',
  'Mag',
  'Giu',
  'Lug',
  'Ago',
  'Set',
  'Ott',
  'Nov',
  'Dic',
] as const;

export const RELATION_TYPE_META: Record<
  PoiRelationType,
  { label: string; inverseLabel: string; color: string; hint: string }
> = {
  percorso_piedi: {
    label: 'Percorso a piedi',
    inverseLabel: 'Percorso a piedi',
    color: '#2e7d32',
    hint: 'Sentiero o tragitto camminabile tra i due luoghi.',
  },
  percorso_mare: {
    label: 'Percorso via mare',
    inverseLabel: 'Percorso via mare',
    color: '#0284c7',
    hint: 'Traversata in traghetto, gommone, kayak o barca.',
  },
  vicino_a: {
    label: 'Vicino a',
    inverseLabel: 'Vicino a',
    color: '#6b7280',
    hint: 'Prossimità immediata sullo stesso tratto di costa o sentiero.',
  },
  parte_di: {
    label: 'Fa parte di',
    inverseLabel: 'Include',
    color: '#7c3aed',
    hint: 'Questo luogo si trova dentro un’area o zona più ampia.',
  },
  servizio_per: {
    label: 'Servizio per',
    inverseLabel: 'Servito da',
    color: '#d97706',
    hint: 'Approdo, ristoro, parcheggio o supporto utile per il luogo collegato.',
  },
  alternativa_meteo: {
    label: 'Alternativa meteo',
    inverseLabel: 'Alternativa meteo',
    color: '#0f766e',
    hint: 'Luogo consigliato in alternativa quando vento o mare non sono favorevoli.',
  },
};

export const RELATION_TYPES: PoiRelationType[] = [
  'percorso_piedi',
  'percorso_mare',
  'vicino_a',
  'parte_di',
  'servizio_per',
  'alternativa_meteo',
];

export const DIFFICULTY_META: Record<
  PoiRouteDifficulty,
  { label: string; color: string; bg: string }
> = {
  facile: { label: 'Facile', color: '#166534', bg: '#dcfce7' },
  media: { label: 'Media', color: '#92400e', bg: '#fef3c7' },
  impegnativa: { label: 'Impegnativa', color: '#9a3412', bg: '#ffedd5' },
  esperto: { label: 'Esperto', color: '#991b1b', bg: '#fee2e2' },
};

export const DIFFICULTY_LEVELS: PoiRouteDifficulty[] = [
  'facile',
  'media',
  'impegnativa',
  'esperto',
];

/** Glossario di riferimento per la trascrizione e analisi vocale (Strategia C). */
export const TAVOLARA_TOPONYM_GLOSSARY = [
  'Tavolara',
  'Spalmatore di Terra',
  'Punta Cannone',
  'Monte Cannone',
  'Punta Timone',
  'Cala Tramontana',
  'Cala del Faro',
  'Cala di Levante',
  'Passetto',
  'Molara',
  'Molarotto',
  'Isola Piana',
  'Isola dei Cavalli',
  'Porto San Paolo',
  'Capo Ceraso',
  'Capo Coda Cavallo',
  'Golfo Aranci',
  'Area Marina Protetta Tavolara Punta Coda Cavallo',
  'Tramontana',
  'Grecale',
  'Levante',
  'Scirocco',
  'Ostro',
  'Libeccio',
  'Ponente',
  'Maestrale',
] as const;

export interface PoiCompletenessItem {
  key:
    | 'position'
    | 'history'
    | 'curiosities'
    | 'distances'
    | 'routes'
    | 'seasonality'
    | 'weather'
    | 'terrain'
    | 'tips';
  label: string;
  done: boolean;
}

export interface PoiCompleteness {
  filled: number;
  total: number;
  items: PoiCompletenessItem[];
}

export function computePoiCompleteness(
  poi: Pick<
    POI,
    | 'latitude'
    | 'longitude'
    | 'history'
    | 'curiosities'
    | 'tips'
    | 'terrain_types'
    | 'terrain_notes'
    | 'seasonality'
    | 'weather_profile'
  >,
  relationsCount: number,
  otherPoisCount: number
): PoiCompleteness {
  const hasPosition = Number.isFinite(poi.latitude) && Number.isFinite(poi.longitude);
  const hasHistory = poi.history.trim().length > 0;
  const hasCuriosities = poi.curiosities.trim().length > 0;
  const hasDistances = hasPosition && otherPoisCount > 0;
  const hasRoutes = relationsCount > 0;
  const hasSeasonality =
    (poi.seasonality.best_months?.length ?? 0) > 0 ||
    (poi.seasonality.avoid_months?.length ?? 0) > 0 ||
    Boolean(poi.seasonality.crowd_level?.trim()) ||
    Boolean(poi.seasonality.notes?.trim());
  const hasWeather =
    (poi.weather_profile.sheltered_from?.length ?? 0) > 0 ||
    (poi.weather_profile.exposed_to?.length ?? 0) > 0 ||
    Boolean(poi.weather_profile.ideal_conditions?.trim()) ||
    Boolean(poi.weather_profile.warnings?.trim());
  const hasTerrain = poi.terrain_types.length > 0 || poi.terrain_notes.trim().length > 0;
  const hasTips = poi.tips.trim().length > 0;

  const items: PoiCompletenessItem[] = [
    { key: 'position', label: 'Posizione', done: hasPosition },
    { key: 'history', label: 'Storia', done: hasHistory },
    { key: 'curiosities', label: 'Curiosità', done: hasCuriosities },
    { key: 'distances', label: 'Distanze', done: hasDistances },
    { key: 'routes', label: 'Percorsi / Relazioni', done: hasRoutes },
    { key: 'seasonality', label: 'Stagionalità', done: hasSeasonality },
    { key: 'weather', label: 'Meteo e venti', done: hasWeather },
    { key: 'terrain', label: 'Terreno', done: hasTerrain },
    { key: 'tips', label: 'Consigli', done: hasTips },
  ];

  const filled = items.filter((item) => item.done).length;
  return { filled, total: items.length, items };
}

export interface LiveWeatherMatch {
  status: 'sheltered' | 'exposed' | 'neutral';
  headline: string;
  detail: string;
}

/** Confronta il vento rilevato dall'Occhio Unico con il profilo vento del POI. */
export function evaluatePoiWeatherMatch(
  profile: PoiWeatherProfile,
  windDirDeg: number | null | undefined,
  windSpeedKn: number | null | undefined
): LiveWeatherMatch | null {
  const sheltered = profile.sheltered_from ?? [];
  const exposed = profile.exposed_to ?? [];
  if (sheltered.length === 0 && exposed.length === 0) {
    return null;
  }

  const cardinal = windCardinal(windDirDeg) as WindDirection | '';
  if (!cardinal) {
    return null;
  }

  const windName = WIND_NAME_BY_CODE[cardinal] ?? cardinal;
  const speedText =
    typeof windSpeedKn === 'number' && Number.isFinite(windSpeedKn)
      ? `${windSpeedKn.toLocaleString('it-IT', { maximumFractionDigits: 1 })} nodi`
      : 'vento rilevato';

  if (exposed.includes(cardinal)) {
    return {
      status: 'exposed',
      headline: `Oggi esposto a ${windName} (${cardinal})`,
      detail: `Vento attuale: ${speedText}. Valuta una baia o un percorso riparato.`,
    };
  }

  if (sheltered.includes(cardinal)) {
    return {
      status: 'sheltered',
      headline: `Oggi riparato da ${windName} (${cardinal})`,
      detail: `Vento attuale: ${speedText}. Condizioni favorevoli per l'esposizione di questo luogo.`,
    };
  }

  return {
    status: 'neutral',
    headline: `Vento attuale: ${windName} (${cardinal})`,
    detail: `Intensità ${speedText}. Non rientra tra i venti critici segnalati per questo luogo.`,
  };
}
