import React, { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  GeoJSONSource,
  Map as MapLibreMap,
  MapMouseEvent,
  Marker,
  NavigationControl,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { CATEGORY_ICONS } from '../constants/categories';
import { MapCoordinate, MapPoi, PoiAreaEditorMapProps, PoiEditorMode } from '../types/map';
import { verticesToPolygon } from '../utils/geometry';
import { INITIAL_REGION, INITIAL_ZOOM } from '../utils/LocationFilter';

const MAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty';
const EMPTY_FC: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

function isGeoJSONSource(source: unknown): source is GeoJSONSource {
  return Boolean(source && typeof (source as GeoJSONSource).setData === 'function');
}

type EditorState = {
  mode: PoiEditorMode;
  point: MapCoordinate | null;
  vertices: MapCoordinate[];
  accentColor: string;
  existingPois: MapPoi[];
  editingPoiId: string | null;
};

function makeVertexDot(index: number, color: string): HTMLDivElement {
  const el = document.createElement('div');
  el.textContent = String(index + 1);
  el.title = `Vertice ${index + 1} (trascina per spostare)`;
  el.style.width = '22px';
  el.style.height = '22px';
  el.style.borderRadius = '11px';
  el.style.background = color;
  el.style.color = '#ffffff';
  el.style.fontSize = '11px';
  el.style.fontWeight = '700';
  el.style.display = 'flex';
  el.style.alignItems = 'center';
  el.style.justifyContent = 'center';
  el.style.border = '2px solid #ffffff';
  el.style.boxShadow = '0 1px 4px rgba(0,0,0,0.35)';
  el.style.cursor = 'grab';
  return el;
}

function makeMainPin(color: string): HTMLDivElement {
  const el = document.createElement('div');
  el.textContent = '📍';
  el.title = 'Posizione del punto (trascina per spostare)';
  el.style.fontSize = '28px';
  el.style.lineHeight = '1';
  el.style.filter = `drop-shadow(0 2px 3px ${color}88)`;
  el.style.cursor = 'grab';
  return el;
}

function makeExistingPin(poi: MapPoi): HTMLDivElement {
  const el = document.createElement('div');
  el.textContent = CATEGORY_ICONS[poi.category];
  el.title = poi.name;
  el.style.fontSize = '18px';
  el.style.opacity = '0.6';
  el.style.pointerEvents = 'none';
  return el;
}

export default function PoiAreaEditorMap({
  mode,
  point,
  vertices,
  accentColor,
  existingPois = [],
  editingPoiId = null,
  cadastral = null,
  showCadastral = false,
  viewportHeight = 360,
  onSetPoint,
  onAddVertex,
  onMoveVertex,
}: PoiAreaEditorMapProps) {
  const containerRef = useRef<HTMLElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const mapLoadedRef = useRef(false);
  const pointMarkerRef = useRef<Marker | null>(null);
  const vertexMarkersRef = useRef<Marker[]>([]);
  const existingMarkersRef = useRef<Marker[]>([]);

  const stateRef = useRef<EditorState>({
    mode,
    point,
    vertices,
    accentColor,
    existingPois,
    editingPoiId,
  });
  const cadastralRef = useRef({ cadastral, showCadastral });
  const callbacksRef = useRef({ onSetPoint, onAddVertex, onMoveVertex });
  const syncRef = useRef<() => void>(() => {});
  const syncCadastralRef = useRef<() => void>(() => {});

  stateRef.current = { mode, point, vertices, accentColor, existingPois, editingPoiId };
  cadastralRef.current = { cadastral, showCadastral };
  callbacksRef.current = { onSetPoint, onAddVertex, onMoveVertex };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    mapLoadedRef.current = false;

    const initialCenter: [number, number] = point
      ? [point.longitude, point.latitude]
      : [INITIAL_REGION.longitude, INITIAL_REGION.latitude];

    const map = new MapLibreMap({
      container,
      style: MAP_STYLE,
      center: initialCenter,
      zoom: point ? Math.max(INITIAL_ZOOM, 14) : INITIAL_ZOOM,
    });
    map.addControl(new NavigationControl({ showCompass: true }), 'top-right');
    mapRef.current = map;

    const handleMapClick = (event: MapMouseEvent) => {
      const coord: MapCoordinate = {
        latitude: Number(event.lngLat.lat.toFixed(6)),
        longitude: Number(event.lngLat.lng.toFixed(6)),
      };
      if (stateRef.current.mode === 'area') {
        callbacksRef.current.onAddVertex(coord);
      } else {
        callbacksRef.current.onSetPoint(coord);
      }
    };

    map.on('click', handleMapClick);

    const syncCadastral = () => {
      if (!mapLoadedRef.current || !map.getStyle()) return;
      const { cadastral: currentCadastral, showCadastral: visible } = cadastralRef.current;
      const data = (visible && currentCadastral ? currentCadastral : EMPTY_FC) as GeoJSON.FeatureCollection;
      const existing = map.getSource('editor-cadastral');
      if (isGeoJSONSource(existing)) {
        existing.setData(data);
        return;
      }
      if (existing) return;
      map.addSource('editor-cadastral', { type: 'geojson', data });
      const beforeId = map.getLayer('existing-poi-areas-fill') ? 'existing-poi-areas-fill' : undefined;
      map.addLayer(
        {
          id: 'editor-cadastral-fill',
          type: 'fill',
          source: 'editor-cadastral',
          paint: { 'fill-color': '#e2c48a', 'fill-opacity': 0.28 },
        },
        beforeId
      );
      map.addLayer(
        {
          id: 'editor-cadastral-line',
          type: 'line',
          source: 'editor-cadastral',
          paint: { 'line-color': '#6b4f1d', 'line-width': 1 },
        },
        beforeId
      );
    };

    const syncEditor = () => {
      if (!mapLoadedRef.current || !map.getStyle()) return;
      const st = stateRef.current;
      map.getCanvas().style.cursor = 'crosshair';

      // Aree degli altri POI già esistenti (in grigio tenue come riferimento)
      const otherFeatures: GeoJSON.Feature[] = [];
      for (const p of st.existingPois) {
        if (p.id === st.editingPoiId || !p.area_geojson) continue;
        otherFeatures.push({
          type: 'Feature',
          properties: { name: p.name },
          geometry: p.area_geojson as GeoJSON.Geometry,
        });
      }
      const otherData: GeoJSON.FeatureCollection = {
        type: 'FeatureCollection',
        features: otherFeatures,
      };
      const otherSrc = map.getSource('existing-poi-areas');
      if (isGeoJSONSource(otherSrc)) {
        otherSrc.setData(otherData);
      } else if (!otherSrc) {
        map.addSource('existing-poi-areas', { type: 'geojson', data: otherData });
        map.addLayer({
          id: 'existing-poi-areas-fill',
          type: 'fill',
          source: 'existing-poi-areas',
          paint: { 'fill-color': '#607d8b', 'fill-opacity': 0.14 },
        });
        map.addLayer({
          id: 'existing-poi-areas-line',
          type: 'line',
          source: 'existing-poi-areas',
          paint: { 'line-color': '#607d8b', 'line-width': 1, 'line-dasharray': [2, 2] },
        });
      }

      // Pin degli altri POI
      existingMarkersRef.current.forEach((m) => m.remove());
      existingMarkersRef.current = st.existingPois
        .filter((p) => p.id !== st.editingPoiId)
        .map((p) =>
          new Marker({ element: makeExistingPin(p), anchor: 'bottom' })
            .setLngLat([p.longitude, p.latitude])
            .addTo(map)
        );

      // Area in corso di disegno (poligono se >=3 vertici, linea se 2 vertici)
      const polygon = verticesToPolygon(st.vertices);
      const draftPolyData: GeoJSON.FeatureCollection = polygon
        ? {
            type: 'FeatureCollection',
            features: [
              {
                type: 'Feature',
                properties: {},
                geometry: polygon,
              },
            ],
          }
        : EMPTY_FC;

      const draftLineData: GeoJSON.FeatureCollection =
        st.vertices.length >= 2
          ? {
              type: 'FeatureCollection',
              features: [
                {
                  type: 'Feature',
                  properties: {},
                  geometry: {
                    type: 'LineString',
                    coordinates: st.vertices.map((v) => [v.longitude, v.latitude]),
                  },
                },
              ],
            }
          : EMPTY_FC;

      const polySrc = map.getSource('draft-area-poly');
      if (isGeoJSONSource(polySrc)) {
        polySrc.setData(draftPolyData);
        if (map.getLayer('draft-area-fill')) {
          map.setPaintProperty('draft-area-fill', 'fill-color', st.accentColor);
        }
        if (map.getLayer('draft-area-outline')) {
          map.setPaintProperty('draft-area-outline', 'line-color', st.accentColor);
        }
      } else if (!polySrc) {
        map.addSource('draft-area-poly', { type: 'geojson', data: draftPolyData });
        map.addLayer({
          id: 'draft-area-fill',
          type: 'fill',
          source: 'draft-area-poly',
          paint: { 'fill-color': st.accentColor, 'fill-opacity': 0.28 },
        });
        map.addLayer({
          id: 'draft-area-outline',
          type: 'line',
          source: 'draft-area-poly',
          paint: { 'line-color': st.accentColor, 'line-width': 2.5 },
        });
      }

      const lineSrc = map.getSource('draft-area-line');
      if (isGeoJSONSource(lineSrc)) {
        lineSrc.setData(draftLineData);
        if (map.getLayer('draft-area-line-layer')) {
          map.setPaintProperty('draft-area-line-layer', 'line-color', st.accentColor);
        }
      } else if (!lineSrc) {
        map.addSource('draft-area-line', { type: 'geojson', data: draftLineData });
        map.addLayer({
          id: 'draft-area-line-layer',
          type: 'line',
          source: 'draft-area-line',
          paint: { 'line-color': st.accentColor, 'line-width': 2, 'line-dasharray': [3, 2] },
        });
      }

      // Vertici trascinabili
      vertexMarkersRef.current.forEach((m) => m.remove());
      vertexMarkersRef.current = st.vertices.map((vertex, idx) => {
        const el = makeVertexDot(idx, st.accentColor);
        el.addEventListener('click', (e) => e.stopPropagation());
        const marker = new Marker({ element: el, anchor: 'center', draggable: true })
          .setLngLat([vertex.longitude, vertex.latitude])
          .addTo(map);
        marker.on('dragend', () => {
          const pos = marker.getLngLat();
          callbacksRef.current.onMoveVertex(idx, {
            latitude: Number(pos.lat.toFixed(6)),
            longitude: Number(pos.lng.toFixed(6)),
          });
        });
        return marker;
      });

      // Pin principale del POI (trascinabile)
      pointMarkerRef.current?.remove();
      pointMarkerRef.current = null;
      if (st.point) {
        const el = makeMainPin(st.accentColor);
        el.addEventListener('click', (e) => e.stopPropagation());
        const marker = new Marker({ element: el, anchor: 'bottom', draggable: true })
          .setLngLat([st.point.longitude, st.point.latitude])
          .addTo(map);
        marker.on('dragend', () => {
          const pos = marker.getLngLat();
          callbacksRef.current.onSetPoint({
            latitude: Number(pos.lat.toFixed(6)),
            longitude: Number(pos.lng.toFixed(6)),
          });
        });
        pointMarkerRef.current = marker;
      }
    };

    syncRef.current = syncEditor;
    syncCadastralRef.current = syncCadastral;
    const resize = () => map.resize();
    map.on('load', () => {
      mapLoadedRef.current = true;
      resize();
      syncCadastral();
      syncEditor();
    });
    const observer = new ResizeObserver(resize);
    observer.observe(container);

    return () => {
      observer.disconnect();
      mapLoadedRef.current = false;
      syncRef.current = () => {};
      syncCadastralRef.current = () => {};
      pointMarkerRef.current?.remove();
      vertexMarkersRef.current.forEach((m) => m.remove());
      existingMarkersRef.current.forEach((m) => m.remove());
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    syncRef.current();
  }, [mode, point, vertices, accentColor, existingPois, editingPoiId]);

  useEffect(() => {
    mapRef.current?.resize();
  }, [viewportHeight]);

  // Centra la mappa quando si passa a modificare un altro POI esistente
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !point || !editingPoiId) return;
    map.easeTo({
      center: [point.longitude, point.latitude],
      zoom: Math.max(map.getZoom(), 15),
      duration: 400,
    });
  }, [editingPoiId]);

  // Layer catasto opzionale di riferimento nell'editor
  useEffect(() => {
    syncCadastralRef.current();
  }, [cadastral, showCadastral]);

  return (
    <View
      ref={(node) => {
        containerRef.current = node instanceof HTMLElement ? node : null;
      }}
      style={[styles.map, { height: viewportHeight }]}
    />
  );
}

const styles = StyleSheet.create({
  map: {
    width: '100%',
    borderRadius: 12,
    overflow: 'hidden',
  },
});
