import { IdentityKind, PoiIdentity, POIType } from '../types/poi';

export const IDENTITY_KIND_LABELS: Record<IdentityKind, string> = {
  luogo: 'Luogo',
  servizio: 'Servizio',
  attivita: 'Attività',
  custom: 'Altra identità',
};

export const IDENTITY_COLOR_PRESETS = [
  '#2e7d32',
  '#0066cc',
  '#d35400',
  '#00838f',
  '#c0392b',
  '#7b1fa2',
  '#5d4037',
  '#37474f',
];

export const DEFAULT_IDENTITIES: PoiIdentity[] = [
  {
    id: 'default-luogo',
    slug: 'luogo',
    name: 'Luogo',
    kind: 'luogo',
    color: '#2e7d32',
    description: 'Luogo fisico, spiaggia, cala, sentiero o punto geografico.',
    sort_order: 10,
  },
  {
    id: 'default-servizio',
    slug: 'servizio',
    name: 'Servizio',
    kind: 'servizio',
    color: '#0066cc',
    description: 'Servizio utile al visitatore (es. traghetti, bagni, info, assistenza).',
    sort_order: 20,
  },
  {
    id: 'default-attivita',
    slug: 'attivita',
    name: 'Attività',
    kind: 'attivita',
    color: '#d35400',
    description: 'Esperienza, escursione, diving, noleggio o attività guidata.',
    sort_order: 30,
  },
  {
    id: 'default-approdo',
    slug: 'approdo',
    name: 'Approdo / Ormeggio',
    kind: 'servizio',
    color: '#00838f',
    description: 'Pontile, banchina, molo o campo boe.',
    sort_order: 40,
  },
  {
    id: 'default-ristorazione',
    slug: 'ristorazione',
    name: 'Ristorazione',
    kind: 'servizio',
    color: '#c0392b',
    description: 'Ristorante, bar o punto di ristoro.',
    sort_order: 50,
  },
  {
    id: 'default-negozio',
    slug: 'negozio',
    name: 'Negozio / Noleggio',
    kind: 'servizio',
    color: '#7b1fa2',
    description: 'Punto vendita, attrezzature o noleggio.',
    sort_order: 60,
  },
];

export function identityFromLegacyType(type: POIType): PoiIdentity {
  const slugMap: Record<POIType, string> = {
    location: 'luogo',
    service: 'servizio',
    activity: 'attivita',
    dock: 'approdo',
    store: 'negozio',
  };
  const slug = slugMap[type] ?? 'luogo';
  return DEFAULT_IDENTITIES.find((item) => item.slug === slug) ?? DEFAULT_IDENTITIES[0];
}

export function legacyTypeFromIdentity(identity?: Pick<PoiIdentity, 'slug' | 'kind'>): POIType {
  if (!identity) return 'location';
  if (identity.slug === 'approdo') return 'dock';
  if (identity.slug === 'negozio') return 'store';
  if (identity.kind === 'attivita' || identity.slug === 'attivita') return 'activity';
  if (identity.kind === 'servizio' || identity.slug === 'servizio' || identity.slug === 'ristorazione') {
    return 'service';
  }
  return 'location';
}

export function slugifyIdentityName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}
