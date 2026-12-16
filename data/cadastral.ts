import { isSupabaseConfigured } from '../config/env';
import { supabase } from '../lib/supabase';

export type CadastralCollection = {
  type: 'FeatureCollection';
  features: Array<{
    type: 'Feature';
    properties: { label: string; parcel_kind: string };
    geometry: { type: string; coordinates: unknown };
  }>;
};

const EMPTY: CadastralCollection = { type: 'FeatureCollection', features: [] };

export async function loadCadastralParcels(): Promise<CadastralCollection> {
  if (!supabase || !isSupabaseConfigured) return EMPTY;

  const { data, error } = await supabase
    .from('cadastral_parcels')
    .select('label,parcel_kind,geom')
    .eq('is_tavolara', true);

  if (error) throw error;

  const features = (data ?? []).flatMap((row) => {
    const record = row as { label?: unknown; parcel_kind?: unknown; geom?: unknown };
    const geom = record.geom;
    if (!geom || typeof geom !== 'object' || Array.isArray(geom)) return [];
    const geometry = geom as { type?: unknown; coordinates?: unknown };
    if (typeof geometry.type !== 'string' || geometry.coordinates == null) return [];
    return [
      {
        type: 'Feature' as const,
        properties: {
          label: typeof record.label === 'string' ? record.label : '',
          parcel_kind: typeof record.parcel_kind === 'string' ? record.parcel_kind : 'particella',
        },
        geometry: { type: geometry.type, coordinates: geometry.coordinates },
      },
    ];
  });

  return { type: 'FeatureCollection', features };
}