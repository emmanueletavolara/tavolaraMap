import { DEFAULT_IDENTITIES } from '../constants/identities';
import { POI, PoiIdentity } from '../types/poi';

function pickIdentities(...slugs: string[]): PoiIdentity[] {
  return slugs
    .map((slug) => DEFAULT_IDENTITIES.find((item) => item.slug === slug))
    .filter((item): item is PoiIdentity => item !== undefined);
}

/**
 * Punti reali di Tavolara e di Porto San Paolo, con coordinate lette da OpenStreetMap
 * (dicembre 2026). Servono quando Supabase non è configurato o non risponde.
 *
 * - Spiaggia dello Spalmatore: way OSM, centro circa 40.89398, 9.68316
 * - Porto San Paolo: harbour 40.88104, 9.63752
 * - Punta Timone: capo 40.92613, 9.73530
 * - Monte Cannone: peak "Punta Cannone", 558 m, 40.89829, 9.69811
 * - Cala di Levante: spiaggia OSM "Cala del Faro", 40.91948, 9.73086
 * - Ristorante da Tonino: amenity=restaurant, 40.89424, 9.68364
 */
export const SAMPLE_POIS: POI[] = [
  {
    id: '6f1c0a01-0000-4000-8000-000000000001',
    name: 'Spiaggia dello Spalmatore di Terra',
    description:
      'Spiaggia e approdo sul lato sud-ovest di Tavolara. Qui arrivano i traghetti da Porto San Paolo.',
    category: 'beach',
    type: 'location',
    identities: pickIdentities('luogo', 'approdo'),
    latitude: 40.89398,
    longitude: 9.68316,
    area_geojson: null,
    area_m2: null,
    images_urls: [],
    accessibility_info: 'Tratto sabbioso e pianeggiante vicino all’approdo.',
    booking_required: false,
  },
  {
    id: '6f1c0a01-0000-4000-8000-000000000002',
    name: 'Porto San Paolo',
    description:
      'Porto sul continente, a Loiri Porto San Paolo, da cui partono i traghetti per Tavolara.',
    category: 'port',
    type: 'dock',
    identities: pickIdentities('luogo', 'approdo', 'servizio'),
    latitude: 40.88104,
    longitude: 9.63752,
    area_geojson: null,
    area_m2: null,
    images_urls: [],
    accessibility_info: 'Molo di imbarco per i traghetti verso l’isola.',
    booking_required: false,
  },
  {
    id: '6f1c0a01-0000-4000-8000-000000000003',
    name: 'Punta Timone',
    description: 'Capo nord-orientale di Tavolara, dove sorge il faro dell’isola.',
    category: 'landmark',
    type: 'location',
    identities: pickIdentities('luogo'),
    latitude: 40.92613,
    longitude: 9.7353,
    area_geojson: null,
    area_m2: null,
    images_urls: [],
    accessibility_info: 'Zona impervia: non è un approdo turistico.',
    booking_required: false,
  },
  {
    id: '6f1c0a01-0000-4000-8000-000000000004',
    name: 'Monte Cannone',
    description:
      'Vetta dell’isola, segnata sulle carte come Punta Cannone (558 m). Il sentiero attrezzato sale dallo Spalmatore di Terra.',
    category: 'mountain',
    type: 'location',
    identities: pickIdentities('luogo', 'attivita'),
    latitude: 40.89829,
    longitude: 9.69811,
    area_geojson: null,
    area_m2: null,
    images_urls: [],
    accessibility_info: 'Sentiero esposto, non adatto a chi ha difficoltà motorie.',
    booking_required: false,
  },
  {
    id: '6f1c0a01-0000-4000-8000-000000000005',
    name: 'Cala di Levante',
    description:
      'Insenatura a nord-est, indicata sulle carte come Cala del Faro. È in zona di servitù militare e non è accessibile ai visitatori.',
    category: 'beach',
    type: 'location',
    identities: pickIdentities('luogo'),
    latitude: 40.91948,
    longitude: 9.73086,
    area_geojson: null,
    area_m2: null,
    images_urls: [],
    accessibility_info: 'Accesso vietato: area militare.',
    booking_required: false,
  },
  {
    id: '6f1c0a01-0000-4000-8000-000000000006',
    name: 'Ristorante da Tonino',
    description: 'Ristorante sullo Spalmatore di Terra, accanto alla spiaggia e all’approdo.',
    category: 'restaurant',
    type: 'service',
    identities: pickIdentities('luogo', 'ristorazione', 'servizio'),
    latitude: 40.89424,
    longitude: 9.68364,
    area_geojson: null,
    area_m2: null,
    images_urls: [],
    accessibility_info: 'Sul piano dell’approdo, vicino alla spiaggia.',
    booking_required: false,
  },
];
