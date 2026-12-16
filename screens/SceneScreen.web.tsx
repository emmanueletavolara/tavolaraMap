import React, { createElement, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import Credits from '../components/Credits';
import { isSupabaseConfigured } from '../config/env';
import { loadOcchio, OcchioState } from '../data/occhio';
import { createScene, decodeGrid, SceneHandle, visualFromState } from '../viewer/scene';

const NEUTRAL: OcchioState = {
  computed_at: new Date(0).toISOString(),
  sky_class: 'clear',
  cloud_cover: 0.2,
  visibility_index: 0.8,
  visibility_class: 'buona',
  haze_index: 0.1,
  sea_state: 'calm',
  wind_speed_kn: 0,
  wind_gust_kn: null,
  wind_dir_deg: 0,
  temperature_c: null,
  humidity_pct: null,
  pressure_hpa: null,
  rain: false,
  thunder: false,
  alerts: [],
  summary_it: null,
};

async function loadGrid(path: string): Promise<Uint8Array> {
  const response = await fetch(path);
  if (!response.ok) throw new Error(path);
  return decodeGrid((await response.text()).trim());
}

export default function SceneScreen() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const handleRef = useRef<SceneHandle | null>(null);
  const stateRef = useRef<OcchioState | null>(null);
  const [state, setState] = useState<OcchioState | null>(null);
  const [grids, setGrids] = useState<{ coarse: Uint8Array; detail: Uint8Array } | null>(null);
  const [height, setHeight] = useState(0);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      if (!isSupabaseConfigured) {
        if (active) setError('Configura Supabase per alimentare la vista con il meteo dal vivo.');
        return;
      }
      try {
        const result = await loadOcchio();
        if (!active) return;
        if (!result.snapshot) {
          setError('Nessuno stato meteo disponibile.');
          return;
        }
        stateRef.current = result.snapshot.state;
        setState(result.snapshot.state);
        setError('');
      } catch {
        if (active) setError('Meteo non disponibile. Il terreno resta visibile appena i dati arrivano.');
      }
    };
    void refresh();
    const timer = setInterval(() => {
      void refresh();
    }, 5 * 60 * 1000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([loadGrid('/terrain/coarse.b64'), loadGrid('/terrain/detail.b64')])
      .then(([coarse, detail]) => {
        if (active) setGrids({ coarse, detail });
      })
      .catch(() => {
        if (active) setError('Terreno non caricato.');
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const overlay = overlayRef.current;
    if (!canvas || !overlay || !grids || height < 80) return;
    const handle = createScene(
      canvas,
      overlay,
      grids.coarse,
      grids.detail,
      visualFromState(stateRef.current ?? NEUTRAL)
    );
    handleRef.current = handle;
    return () => {
      handle.dispose();
      handleRef.current = null;
    };
  }, [grids, height]);

  useEffect(() => {
    if (state) handleRef.current?.setVisual(visualFromState(state));
  }, [state]);

  return (
    <View style={styles.page}>
      <View
        style={styles.stage}
        onLayout={(event) => {
          const next = Math.round(event.nativeEvent.layout.height);
          setHeight((current) => (current === next ? current : next));
        }}
      >
        <View style={[styles.host, { height: height > 0 ? height : 480 }]}>
          {createElement('canvas', {
            ref: (node: HTMLCanvasElement | null): void => {
              canvasRef.current = node;
            },
            style: { width: '100%', height: '100%', display: 'block' },
          })}
          {createElement('div', {
            ref: (node: HTMLDivElement | null): void => {
              overlayRef.current = node;
            },
            style: { position: 'absolute', inset: 0, pointerEvents: 'none' },
          })}
        </View>
        <View style={styles.caption} pointerEvents="none">
          <Text style={styles.captionText}>
            {state?.summary_it || (error ? error : 'Caricamento della vista…')}
          </Text>
        </View>
        {!grids ? (
          <View style={styles.loading} pointerEvents="none">
            <ActivityIndicator color="#ffffff" accessibilityLabel="Caricamento vista 3D" />
          </View>
        ) : null}
      </View>
      <Credits />
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: '#111111',
  },
  stage: {
    flex: 1,
    position: 'relative',
    minHeight: 280,
  },
  host: {
    width: '100%',
    position: 'relative',
    backgroundColor: '#111111',
  },
  caption: {
    position: 'absolute',
    top: 10,
    left: 10,
    right: 64,
  },
  captionText: {
    color: '#ffffff',
    fontSize: 13,
    lineHeight: 18,
    textShadowColor: '#000000',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  loading: {
    position: 'absolute',
    top: 48,
    left: 12,
  },
});
