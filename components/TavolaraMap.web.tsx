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
import { FERRY_ROUTE_CORRIDOR, VESSEL_CLASS_META } from '../data/ais';
import {
  CURRENT_VECTOR_POINTS,
  EMODNET_BATHYMETRY_TILES,
  MarineSnapshot,
  OPENSEAMAP_SEAMARK_TILES,
} from '../data/marine';
import { AisVessel } from '../types/ais';
import { MapCoordinate, MapPoi, TavolaraMapProps } from '../types/map';
import { INITIAL_REGION, INITIAL_ZOOM, ROUTE_STYLE } from '../utils/LocationFilter';

const MAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty';

type OverlayState = {
  pois: MapPoi[];
  userLocation: MapCoordinate | null;
  showUserLocation: boolean;
  route: MapCoordinate[];
  vessels: AisVessel[];
  showAis: boolean;
  showBathymetry: boolean;
  showCurrents: boolean;
  marine: MarineSnapshot | null;
};

function currentArrowElement(dirDeg: number, speedKn: number | null): HTMLDivElement {
  const wrap = document.createElement('div');
  wrap.style.display = 'flex';
  wrap.style.flexDirection = 'column';
  wrap.style.alignItems = 'center';
  wrap.style.pointerEvents = 'none';

  const arrow = document.createElement('div');
  arrow.textContent = '↑';
  arrow.style.fontSize = '20px';
  arrow.style.fontWeight = '900';
  arrow.style.lineHeight = '1';
  arrow.style.color = '#06b6d4';
  arrow.style.textShadow = '0 1px 4px rgba(15,23,42,0.85)';
  arrow.style.transform = `rotate(${Math.round(dirDeg)}deg)`;
  wrap.appendChild(arrow);

  if (speedKn != null) {
    const tag = document.createElement('span');
    tag.textContent = `${speedKn.toLocaleString('it-IT', { maximumFractionDigits: 1 })} kn`;
    tag.style.fontSize = '10px';
    tag.style.fontWeight = '700';
    tag.style.color = '#ecfeff';
    tag.style.background = 'rgba(8,51,68,0.75)';
    tag.style.padding = '1px 5px';
    tag.style.borderRadius = '8px';
    tag.style.marginTop = '2px';
    wrap.appendChild(tag);
  }
  return wrap;
}

function vesselMarkerElement(vessel: AisVessel): HTMLButtonElement {
  const meta = VESSEL_CLASS_META[vessel.vessel_class];
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.setAttribute('aria-label', `${vessel.name} (${meta.label})`);
  btn.style.display = 'flex';
  btn.style.alignItems = 'center';
  btn.style.gap = '4px';
  btn.style.padding = vessel.is_line_ferry ? '4px 8px' : '3px 6px';
  btn.style.borderRadius = '999px';
  btn.style.border = vessel.is_line_ferry ? '2px solid #fde68a' : '1.5px solid #ffffff';
  btn.style.background = vessel.is_line_ferry ? '#b91c1c' : meta.color;
  btn.style.color = '#ffffff';
  btn.style.fontSize = vessel.is_line_ferry ? '11px' : '10px';
  btn.style.fontWeight = '700';
  btn.style.fontFamily = 'system-ui, sans-serif';
  btn.style.boxShadow = '0 2px 6px rgba(0,0,0,0.35)';
  btn.style.cursor = 'pointer';
  btn.style.whiteSpace = 'nowrap';

  const heading = vessel.heading_deg ?? vessel.cog_deg;
  const arrow = document.createElement('span');
  arrow.textContent = heading != null ? '▲' : meta.glyph;
  arrow.style.display = 'inline-block';
  if (heading != null) {
    arrow.style.transform = `rotate(${Math.round(heading)}deg)`;
    arrow.style.fontSize = '10px';
  }
  const label = document.createElement('span');
  label.textContent = vessel.is_line_ferry
    ? `${meta.glyph} ${vessel.name}`
    : `${meta.glyph}${vessel.sog_kn != null ? ` ${vessel.sog_kn.toFixed(0)}kn` : ''}`;
  btn.appendChild(arrow);
  btn.appendChild(label);
  return btn;
}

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

function isGeoJSONSource(source: unknown): source is GeoJSONSource {
  return Boolean(source && typeof (source as GeoJSONSource).setData === 'function');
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
  vessels = [],
  showAis = false,
  onSelectVessel,
  showBathymetry = false,
  showCurrents = false,
  marine = null,
}: TavolaraMapProps) {
  const containerRef = useRef<HTMLElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const mapLoadedRef = useRef(false);
  const markersRef = useRef<Marker[]>([]);
  const vesselMarkersRef = useRef<Marker[]>([]);
  const currentMarkersRef = useRef<Marker[]>([]);
  const userMarkerRef = useRef<Marker | null>(null);
  const onSelectRef = useRef(onSelectPoi);
  const onSelectVesselRef = useRef(onSelectVessel);
  const overlayRef = useRef<OverlayState>({
    pois,
    userLocation,
    showUserLocation,
    route,
    vessels,
    showAis,
    showBathymetry,
    showCurrents,
    marine,
  });
  const cadastralRef = useRef({ cadastral, showCadastral });
  const syncRef = useRef<() => void>(() => {});
  const syncCadastralRef = useRef<() => void>(() => {});

  onSelectRef.current = onSelectPoi;
  onSelectVesselRef.current = onSelectVessel;
  overlayRef.current = {
    pois,
    userLocation,
    showUserLocation,
    route,
    vessels,
    showAis,
    showBathymetry,
    showCurrents,
    marine,
  };
  cadastralRef.current = { cadastral, showCadastral };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }

    mapLoadedRef.current = false;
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

    const syncCadastral = () => {
      if (!mapLoadedRef.current || !map.getStyle()) {
        return;
      }
      const { cadastral: currentCadastral, showCadastral: visible } = cadastralRef.current;
      const data = (visible && currentCadastral ? currentCadastral : EMPTY_CADASTRAL) as GeoJSON.FeatureCollection;
      const existing = map.getSource('cadastral');
      if (isGeoJSONSource(existing)) {
        existing.setData(data);
        return;
      }
      if (existing) {
        return;
      }
      map.addSource('cadastral', { type: 'geojson', data });
      const beforeId = map.getLayer('poi-areas-fill') ? 'poi-areas-fill' : undefined;
      map.addLayer(
        {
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
        },
        beforeId
      );
      map.addLayer(
        {
          id: 'cadastral-line',
          type: 'line',
          source: 'cadastral',
          paint: { 'line-color': '#6b4f1d', 'line-width': 1 },
        },
        beforeId
      );
    };

    const syncOverlays = () => {
      if (!mapLoadedRef.current || !map.getStyle()) {
        return;
      }

      const state = overlayRef.current;

      // Aree poligonali associate ai POI
      const poiAreasData = buildPoiAreasGeoJson(state.pois);
      const existingAreas = map.getSource('poi-areas');
      if (isGeoJSONSource(existingAreas)) {
        existingAreas.setData(poiAreasData);
      } else if (!existingAreas) {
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

      // Livello AIS: corridoio traghetti Porto San Paolo <-> Tavolara + imbarcazioni live
      const ferryCorridorData: GeoJSON.FeatureCollection = {
        type: 'FeatureCollection',
        features: state.showAis
          ? [
              {
                type: 'Feature',
                properties: { label: 'Linea Porto San Paolo - Tavolara' },
                geometry: {
                  type: 'LineString',
                  coordinates: FERRY_ROUTE_CORRIDOR.map((pt) => [pt.longitude, pt.latitude]),
                },
              },
            ]
          : [],
      };
      const existingFerryLine = map.getSource('ais-ferry-corridor');
      if (isGeoJSONSource(existingFerryLine)) {
        existingFerryLine.setData(ferryCorridorData);
      } else if (!existingFerryLine && state.showAis) {
        map.addSource('ais-ferry-corridor', { type: 'geojson', data: ferryCorridorData });
        map.addLayer({
          id: 'ais-ferry-corridor-line',
          type: 'line',
          source: 'ais-ferry-corridor',
          paint: {
            'line-color': '#dc2626',
            'line-width': 2.5,
            'line-dasharray': [3, 2],
            'line-opacity': 0.85,
          },
        });
      }

      vesselMarkersRef.current.forEach((marker) => marker.remove());
      vesselMarkersRef.current = state.showAis
        ? state.vessels.map((vessel) => {
            const el = vesselMarkerElement(vessel);
            el.addEventListener('click', (event) => {
              event.stopPropagation();
              onSelectVesselRef.current?.(vessel);
            });
            return new Marker({ element: el, anchor: 'center' })
              .setLngLat([vessel.longitude, vessel.latitude])
              .addTo(map);
          })
        : [];

      // Livello Fondali (EMODnet Bathymetry + segnalamenti OpenSeaMap)
      const beforeAreas = map.getLayer('cadastral-fill')
        ? 'cadastral-fill'
        : map.getLayer('poi-areas-fill')
          ? 'poi-areas-fill'
          : undefined;
      if (state.showBathymetry) {
        if (!map.getSource('emodnet-bathymetry')) {
          map.addSource('emodnet-bathymetry', {
            type: 'raster',
            tiles: [EMODNET_BATHYMETRY_TILES],
            tileSize: 256,
            maxzoom: 11,
            attribution: 'EMODnet Bathymetry (CC-BY 4.0)',
          });
        }
        if (!map.getLayer('emodnet-bathymetry-layer')) {
          map.addLayer(
            {
              id: 'emodnet-bathymetry-layer',
              type: 'raster',
              source: 'emodnet-bathymetry',
              paint: { 'raster-opacity': 0.56 },
            },
            beforeAreas
          );
        } else {
          map.setLayoutProperty('emodnet-bathymetry-layer', 'visibility', 'visible');
        }

        if (!map.getSource('openseamap-seamark')) {
          map.addSource('openseamap-seamark', {
            type: 'raster',
            tiles: [OPENSEAMAP_SEAMARK_TILES],
            tileSize: 256,
            maxzoom: 17,
            attribution: 'OpenSeaMap',
          });
        }
        if (!map.getLayer('openseamap-seamark-layer')) {
          map.addLayer(
            {
              id: 'openseamap-seamark-layer',
              type: 'raster',
              source: 'openseamap-seamark',
              paint: { 'raster-opacity': 0.85 },
            },
            beforeAreas
          );
        } else {
          map.setLayoutProperty('openseamap-seamark-layer', 'visibility', 'visible');
        }
      } else {
        if (map.getLayer('emodnet-bathymetry-layer')) {
          map.setLayoutProperty('emodnet-bathymetry-layer', 'visibility', 'none');
        }
        if (map.getLayer('openseamap-seamark-layer')) {
          map.setLayoutProperty('openseamap-seamark-layer', 'visibility', 'none');
        }
      }

      // Livello Correnti marine (frecce vettoriali orientate alla direzione reale)
      currentMarkersRef.current.forEach((m) => m.remove());
      currentMarkersRef.current =
        state.showCurrents && state.marine?.currentDirectionDeg != null
          ? CURRENT_VECTOR_POINTS.map((pt) => {
              const el = currentArrowElement(
                state.marine!.currentDirectionDeg!,
                state.marine!.currentSpeedKn
              );
              return new Marker({ element: el, anchor: 'center' })
                .setLngLat([pt.longitude, pt.latitude])
                .addTo(map);
            })
          : [];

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
        if (isGeoJSONSource(existing)) {
          existing.setData(routeData);
        } else if (!existing) {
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
    syncCadastralRef.current = syncCadastral;
    const resize = () => {
      map.resize();
    };
    map.on('load', () => {
      mapLoadedRef.current = true;
      resize();
      syncCadastral();
      syncOverlays();
    });
    const observer = new ResizeObserver(resize);
    observer.observe(container);

    return () => {
      observer.disconnect();
      mapLoadedRef.current = false;
      syncRef.current = () => {};
      syncCadastralRef.current = () => {};
      markersRef.current.forEach((marker) => marker.remove());
      markersRef.current = [];
      vesselMarkersRef.current.forEach((marker) => marker.remove());
      vesselMarkersRef.current = [];
      currentMarkersRef.current.forEach((marker) => marker.remove());
      currentMarkersRef.current = [];
      userMarkerRef.current?.remove();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    syncRef.current();
  }, [
    pois,
    route,
    userLocation,
    showUserLocation,
    vessels,
    showAis,
    showBathymetry,
    showCurrents,
    marine,
  ]);

  useEffect(() => {
    mapRef.current?.resize();
  }, [viewportHeight]);

  useEffect(() => {
    syncCadastralRef.current();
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
