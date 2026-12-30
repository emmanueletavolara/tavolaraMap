import { MapCoordinate } from '../types/map';
import { PoiAreaGeometry, PoiAreaPolygon } from '../types/poi';

const EARTH_RADIUS_M = 6371008.8;

/** Converte un elenco di vertici (almeno 3) in un GeoJSON Polygon chiuso. */
export function verticesToPolygon(vertices: MapCoordinate[]): PoiAreaPolygon | null {
  if (vertices.length < 3) {
    return null;
  }

  const ring: [number, number][] = vertices.map((v) => [
    Number(v.longitude.toFixed(6)),
    Number(v.latitude.toFixed(6)),
  ]);
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    ring.push([first[0], first[1]]);
  }

  return {
    type: 'Polygon',
    coordinates: [ring],
  };
}

/** Estrae i vertici aperti dell'anello esterno da un GeoJSON Polygon o MultiPolygon. */
export function geometryToVertices(geometry: PoiAreaGeometry | null | undefined): MapCoordinate[] {
  if (!geometry) {
    return [];
  }

  const outerRing =
    geometry.type === 'Polygon'
      ? geometry.coordinates[0]
      : geometry.type === 'MultiPolygon'
        ? geometry.coordinates[0]?.[0]
        : undefined;

  if (!Array.isArray(outerRing) || outerRing.length < 3) {
    return [];
  }

  const coords: MapCoordinate[] = [];
  for (const pair of outerRing) {
    if (!Array.isArray(pair) || pair.length < 2) continue;
    const lon = Number(pair[0]);
    const lat = Number(pair[1]);
    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      coords.push({ latitude: lat, longitude: lon });
    }
  }

  if (coords.length >= 2) {
    const first = coords[0];
    const last = coords[coords.length - 1];
    if (first.latitude === last.latitude && first.longitude === last.longitude) {
      coords.pop();
    }
  }

  return coords;
}

/** Estrae tutti gli anelli esterni di una geometria (utile per il rendering nativo). */
export function geometryToOuterRings(
  geometry: PoiAreaGeometry | null | undefined
): MapCoordinate[][] {
  if (!geometry) {
    return [];
  }

  const rawRings: [number, number][][] =
    geometry.type === 'Polygon'
      ? geometry.coordinates[0]
        ? [geometry.coordinates[0]]
        : []
      : geometry.coordinates
          .map((poly) => poly[0])
          .filter((ring): ring is [number, number][] => Array.isArray(ring) && ring.length >= 3);

  return rawRings
    .map((ring) =>
      ring
        .filter((pair) => Array.isArray(pair) && pair.length >= 2)
        .map((pair) => ({ latitude: Number(pair[1]), longitude: Number(pair[0]) }))
        .filter((c) => Number.isFinite(c.latitude) && Number.isFinite(c.longitude))
    )
    .filter((ring) => ring.length >= 3);
}

/** Calcola la superficie approssimata in metri quadri su proiezione locale Equirectangular. */
export function estimatePolygonAreaM2(vertices: MapCoordinate[]): number {
  if (vertices.length < 3) {
    return 0;
  }

  const avgLatRad =
    (vertices.reduce((acc, v) => acc + v.latitude, 0) / vertices.length) * (Math.PI / 180);
  const cosLat = Math.cos(avgLatRad);

  const projected = vertices.map((v) => ({
    x: ((v.longitude * Math.PI) / 180) * EARTH_RADIUS_M * cosLat,
    y: ((v.latitude * Math.PI) / 180) * EARTH_RADIUS_M,
  }));

  let twiceArea = 0;
  for (let i = 0; i < projected.length; i += 1) {
    const a = projected[i];
    const b = projected[(i + 1) % projected.length];
    twiceArea += a.x * b.y - b.x * a.y;
  }

  return Math.abs(twiceArea) / 2;
}

/** Calcola il baricentro semplice dei vertici di un poligono. */
export function polygonCentroid(vertices: MapCoordinate[]): MapCoordinate | null {
  if (vertices.length === 0) {
    return null;
  }
  const sum = vertices.reduce(
    (acc, v) => ({
      latitude: acc.latitude + v.latitude,
      longitude: acc.longitude + v.longitude,
    }),
    { latitude: 0, longitude: 0 }
  );
  return {
    latitude: Number((sum.latitude / vertices.length).toFixed(6)),
    longitude: Number((sum.longitude / vertices.length).toFixed(6)),
  };
}

/** Formatta una superficie in italiano (m² o ettari). */
export function formatAreaM2(areaM2: number | null | undefined): string {
  if (typeof areaM2 !== 'number' || !Number.isFinite(areaM2) || areaM2 <= 0) {
    return '';
  }
  if (areaM2 >= 10_000) {
    const ha = (areaM2 / 10_000).toLocaleString('it-IT', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    return `${ha} ha`;
  }
  return `${Math.round(areaM2).toLocaleString('it-IT')} m²`;
}

/** Calcola la distanza in linea d'aria (formula di Haversine) in metri tra due coordinate WGS84. */
export function haversineDistanceM(a: MapCoordinate, b: MapCoordinate): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);

  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
  return Math.round(EARTH_RADIUS_M * c);
}

/** Formatta una distanza in metri in modo leggibile in italiano (m o km). */
export function formatDistanceM(meters: number | null | undefined): string {
  if (typeof meters !== 'number' || !Number.isFinite(meters) || meters < 0) {
    return '';
  }
  if (meters >= 1000) {
    const km = (meters / 1000).toLocaleString('it-IT', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    });
    return `${km} km`;
  }
  return `${Math.round(meters).toLocaleString('it-IT')} m`;
}

/** Verifica se un oggetto letto dal database è una geometria Polygon o MultiPolygon valida. */
export function parsePoiAreaGeometry(value: unknown): PoiAreaGeometry | null {
  if (!value || typeof value !== 'object') {
    return null;
  }
  const record = value as Record<string, unknown>;
  if (record.type === 'Polygon' && Array.isArray(record.coordinates)) {
    return {
      type: 'Polygon',
      coordinates: record.coordinates as [number, number][][],
    };
  }
  if (record.type === 'MultiPolygon' && Array.isArray(record.coordinates)) {
    return {
      type: 'MultiPolygon',
      coordinates: record.coordinates as [number, number][][][],
    };
  }
  return null;
}
