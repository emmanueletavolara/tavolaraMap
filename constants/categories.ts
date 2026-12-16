import { POICategory } from '../types/poi';

export const POI_CATEGORIES: POICategory[] = [
  'beach',
  'mountain',
  'restaurant',
  'port',
  'landmark',
];

export const CATEGORY_ICONS: Record<POICategory, string> = {
  beach: '🏖️',
  mountain: '⛰️',
  restaurant: '🍽️',
  port: '🚢',
  landmark: '👑',
};

export const CATEGORY_NAMES: Record<POICategory, string> = {
  beach: 'Spiagge',
  mountain: 'Montagna',
  restaurant: 'Ristoranti',
  port: 'Porti',
  landmark: 'Luoghi di interesse',
};

const CATEGORY_SET = new Set<string>(POI_CATEGORIES);

export function isPoiCategory(value: string): value is POICategory {
  return CATEGORY_SET.has(value);
}
