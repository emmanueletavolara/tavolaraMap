import React, { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  GeoJSONSource,
  Map as MapLibreMap,
  MapLayerMouseEvent,
  Marker,
  NavigationControl,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { CATEGORY_ICONS } from '../constants/categories';
import { MapCoordinate, MapPoi, TavolaraMapProps } from '../types/map';
import { INITIAL_REGION, INITIAL_ZOOM, ROUTE_STYLE } from '../utils/LocationFilter';

const MAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty';

type OverlayState = {
  pois: MapPoi[];
  userLocation: MapCoordinate | null;
  showUserLocation: boolean;
  route: MapCoordinate[];
};

function markerButton(label: string, glyph: string): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = glyph;
  button.setAttribute('aria-label', label);
  button.style.fontSize = '24px';
  button.style.lineHeight = '1';
  button.style.background = 'transparent';
  button.style.border = '0';
  button.style.padding = '0';
  button.style.cursor = 'pointer';
  return button;
}

function buildPoiAreasGeoJson(pois: MapPoi[]): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = [];
  for (const poi of pois) {
    if (!poi.area_geojson) continue;
    const color = poi.identities?.[0]?.color ?? '#0066cc';
    features.push({
      type: 'Feature',
      properties: {
        poi_id: poi.id,
        name: poi.name,
        color,
      },
      geometry: poi.area_geojson as GeoJSON.Geometry,
    });
  }
  return { type: 'FeatureCollection', features };
}

const EMPTY_CADASTRAL = { type: 'FeatureCollection' as const, features: [] };

export default function TavolaraMap({
  pois,
  userLocation,
  showUserLocation,
  route,
  onSelectPoi,
  viewportHeight = 0,
  cadastral = null,
  showCadastral = false,
}: TavolaraMapProps) {
  const containerRef = useRef<HTMLElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markersRef = useRef<Marker[]>([]);
  const userMarkerRef = useRef<Marker | null>(null);
  const onSelectRef = useRef(onSelectPoi);
  const overlayRef = useRef<OverlayState>({ pois, userLocation, showUserLocation, route });
  const syncRef = useRef<() => void>(() => {});

  onSelectRef.current = onSelectPoi;
  overlayRef.current = { pois, userLocation, showUserLocation, route };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }

    const map = new MapLibreMap({
      container,
      style: MAP_STYLE,
      center: [INITIAL_REGION.longitude, INITIAL_REGION.latitude],
      zoom: INITIAL_ZOOM,
    });
    map.addControl(new NavigationControl({ showCompass: true }), 'top-right');
    mapRef.current = map;

    const handleAreaClick = (event: MapLayerMouseEvent) => {
      const feature = event.features?.[0];
      const poiId = feature?.properties?.poi_id;
      if (typeof poiId !== 'string') return;
      const found = overlayRef.current.pois.find((p) => p.id === poiId);
      if (found) {
        onSelectRef.current(found);
      }
    };

    const syncOverlays = () => {
      if (!map.isStyleLoaded()) {
        return;
      }

      const state = overlayRef.current;

      // Aree poligonali associate ai POI
      const poiAreasData = buildPoiAreasGeoJson(state.pois);
      const existingAreas = map.getSource('poi-areas');
      if (existingAreas instanceof GeoJSONSource) {
        existingAreas.setData(poiAreasData);
      } else {
        map.addSource('poi-areas', { type: 'geojson', data: poiAreasData });
        map.addLayer({
          id: 'poi-areas-fill',
          type: 'fill',
          source: 'poi-areas',
          paint: {
            'fill-color': ['coalesce', ['get', 'color'], '#0066cc'],
            'fill-opacity': 0.24,
          },
        });
        map.addLayer({
          id: 'poi-areas-line',
          type: 'line',
          source: 'poi-areas',
          paint: {
            'line-color': ['coalesce', ['get', 'color'], '#0066cc'],
            'line-width': 2,
          },
        });
        map.on('click', 'poi-areas-fill', handleAreaClick);
        map.on('mouseenter', 'poi-areas-fill', () => {
          map.getCanvas().style.cursor = 'pointer';
        });
        map.on('mouseleave', 'poi-areas-fill', () => {
          map.getCanvas().style.cursor = '';
        });
      }

      markersRef.current.forEach((marker) => marker.remove());
      markersRef.current = state.pois.map((poi) => {
        const element = markerButton(poi.name, CATEGORY_ICONS[poi.category]);
        element.addEventListener('click', (event) => {
          event.stopPropagation();
          onSelectRef.current(poi);
        });
        return new Marker({ element, anchor: 'bottom' })
          .setLngLat([poi.longitude, poi.latitude])
          .addTo(map);
      });

      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
      if (state.showUserLocation && state.userLocation) {
        const dot = document.createElement('div');
        dot.setAttribute('aria-label', 'La tua posizione');
        dot.style.width = '16px';
        dot.style.height = '16px';
        dot.style.borderRadius = '8px';
        dot.style.background = '#0066cc';
        dot.style.border = '2px solid #ffffff';
        dot.style.boxSizing = 'border-box';
        userMarkerRef.current = new Marker({ element: dot, anchor: 'center' })
          .setLngLat([state.userLocation.longitude, state.userLocation.latitude])
          .addTo(map);
      }

      const routeData: GeoJSON.Feature<GeoJSON.LineString> = {
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'LineString',
          coordinates: state.route.map((point) => [point.longitude, point.latitude]),
        },
      };
      const existing = map.getSource('route');
      if (state.route.length > 1) {
        if (existing instanceof GeoJSONSource) {
          existing.setData(routeData);
        } else {
          map.addSource('route', { type: 'geojson', data: routeData });
          map.addLayer({
            id: 'route-line',
            type: 'line',
            source: 'route',
            paint: {
              'line-color': ROUTE_STYLE.strokeColor,
              'line-width': ROUTE_STYLE.strokeWidth,
            },
          });
        }
      } else if (existing) {
        if (map.getLayer('route-line')) {
          map.removeLayer('route-line');
        }
        map.removeSource('route');
      }
    };

    syncRef.current = syncOverlays;
    const resize = () => {
      map.resize();
    };
    map.on('load', () => {
      resize();
      syncOverlays();
    });
    const observer = new ResizeObserver(resize);
    observer.observe(container);

    return () => {
      observer.disconnect();
      syncRef.current = () => {};
      markersRef.current.forEach((marker) => marker.remove());
      markersRef.current = [];
      userMarkerRef.current?.remove();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    syncRef.current();
  }, [pois, route, userLocation, showUserLocation]);

  useEffect(() => {
    mapRef.current?.resize();
  }, [viewportHeight]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const apply = () => {
      if (!map.getStyle()) return;
      const data = (showCadastral && cadastral ? cadastral : EMPTY_CADASTRAL) as GeoJSON.FeatureCollection;
      const existing = map.getSource('cadastral');
      if (existing instanceof GeoJSONSource) {
        existing.setData(data);
        return;
      }
      map.addSource('cadastral', { type: 'geojson', data });
      map.addLayer({
        id: 'cadastral-fill',
        type: 'fill',
        source: 'cadastral',
        paint: {
          'fill-color': [
            'match',
            ['get', 'parcel_kind'],
            'acqua',
            '#7eb6d6',
            'strada',
            '#c4b8a8',
            '#e2c48a',
          ],
          'fill-opacity': 0.35,
        },
      });
      map.addLayer({
        id: 'cadastral-line',
        type: 'line',
        source: 'cadastral',
        paint: { 'line-color': '#6b4f1d', 'line-width': 1 },
      });
    };

    if (map.isStyleLoaded()) apply();
    else map.once('load', apply);
    return () => {
      map.off('load', apply);
    };
  }, [cadastral, showCadastral]);

  return (
    <View
      ref={(node) => {
        containerRef.current = node instanceof HTMLElement ? node : null;
      }}
      style={[styles.fill, { height: viewportHeight > 0 ? viewportHeight : 480 }]}
    />
  );
}

const styles = StyleSheet.create({
  fill: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    width: '100%',
  },
});
