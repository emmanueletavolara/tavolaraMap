import React, { createElement, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Credits from '../components/Credits';
import { isSupabaseConfigured } from '../config/env';
import { buildDemoAisVessels, loadAisSnapshot } from '../data/ais';
import { loadMarineSnapshot, MarineSnapshot } from '../data/marine';
import { loadOcchio, OcchioState } from '../data/occhio';
import { AisVessel } from '../types/ais';
import { computeAstronomy, formatRomeTime } from '../utils/astronomy';
import {
  createScene,
  decodeGrid,
  EclipseMode,
  SceneHandle,
  SceneVessel,
  visualFromState,
} from '../viewer/scene';

const NEUTRAL: OcchioState = {
  computed_at: new Date().toISOString(),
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

type TimePreset = 'now' | 'sunset' | 'night';

const ECLIPSE_LABELS: Record<EclipseMode, string> = {
  none: 'Eclissi: Off',
  solar: 'Eclissi solare',
  lunar: 'Eclissi lunare',
};

function resolvePresetDate(preset: TimePreset, baseNow: Date): Date {
  if (preset === 'now') {
    return baseNow;
  }
  const baseAstro = computeAstronomy(baseNow);
  if (preset === 'sunset') {
    if (baseAstro.solarTimes.sunset) {
      return new Date(baseAstro.solarTimes.sunset.getTime() - 10 * 60 * 1000);
    }
    const d = new Date(baseNow);
    d.setUTCHours(16, 30, 0, 0);
    return d;
  }
  // Notte astronomica (~22:30 ora di Roma)
  if (baseAstro.solarTimes.astronomicalNight) {
    return new Date(baseAstro.solarTimes.astronomicalNight.getTime() + 90 * 60 * 1000);
  }
  const d = new Date(baseNow);
  d.setUTCHours(21, 30, 0, 0);
  return d;
}

async function loadGrid(path: string): Promise<Uint8Array> {
  const response = await fetch(path);
  if (!response.ok) throw new Error(path);
  return decodeGrid((await response.text()).trim());
}

export default function SceneScreen() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const handleRef = useRef<SceneHandle | null>(null);
  const [state, setState] = useState<OcchioState | null>(null);
  const [grids, setGrids] = useState<{ coarse: Uint8Array; detail: Uint8Array } | null>(null);
  const [height, setHeight] = useState(0);
  const [error, setError] = useState('');

  // Controlli cielo e astronomia 3D
  const [nowTick, setNowTick] = useState(() => new Date());
  const [timePreset, setTimePreset] = useState<TimePreset>('now');
  const [forceMeteors, setForceMeteors] = useState(false);
  const [eclipseMode, setEclipseMode] = useState<EclipseMode>('none');
  const [showCelestialLabels, setShowCelestialLabels] = useState(true);

  // Controlli AIS 3D (traghetti di linea + barche nel raggio di Tavolara)
  const [liveVessels, setLiveVessels] = useState<AisVessel[]>([]);
  const [showAis3D, setShowAis3D] = useState(true);
  const [demoAisMode, setDemoAisMode] = useState(false);
  const [demoTick, setDemoTick] = useState(() => Date.now());

  // Controlli Fondali, Correnti e Marea 3D
  const [marine, setMarine] = useState<MarineSnapshot | null>(null);
  const [showBathymetry3D, setShowBathymetry3D] = useState(false);
  const [showCurrents3D, setShowCurrents3D] = useState(false);

  useEffect(() => {
    const clock = setInterval(() => setNowTick(new Date()), 60 * 1000);
    return () => clearInterval(clock);
  }, []);

  useEffect(() => {
    let active = true;
    const loadAisAndMarine = async () => {
      const [snap, marineSnap] = await Promise.all([
        loadAisSnapshot(45),
        loadMarineSnapshot(),
      ]);
      if (active) {
        setLiveVessels(snap.vessels);
        setMarine(marineSnap);
      }
    };
    void loadAisAndMarine();
    const timer = setInterval(() => {
      void loadAisAndMarine();
    }, 60 * 1000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (!demoAisMode) return;
    const timer = setInterval(() => setDemoTick(Date.now()), 1500);
    return () => clearInterval(timer);
  }, [demoAisMode]);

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

  const targetDate = useMemo(() => resolvePresetDate(timePreset, nowTick), [timePreset, nowTick]);
  const astronomy = useMemo(() => computeAstronomy(targetDate), [targetDate]);
  const currentVisual = useMemo(
    () =>
      visualFromState(state ?? NEUTRAL, {
        date: targetDate,
        astronomy,
        eclipseOverride: eclipseMode,
        forceMeteors,
        showCelestialLabels,
      }),
    [state, targetDate, astronomy, eclipseMode, forceMeteors, showCelestialLabels]
  );

  const displayedVessels = useMemo<SceneVessel[]>(() => {
    if (!showAis3D) return [];
    const sourceList =
      liveVessels.length > 0 ? liveVessels : demoAisMode ? buildDemoAisVessels(demoTick) : [];
    return sourceList.map((v) => ({
      mmsi: v.mmsi,
      name: v.name,
      vesselClass: v.vessel_class,
      isLineFerry: v.is_line_ferry,
      lat: v.latitude,
      lon: v.longitude,
      sogKn: v.sog_kn,
      headingDeg: v.heading_deg ?? v.cog_deg,
      routeDirection: v.route_direction,
      isDemo: v.is_demo,
    }));
  }, [demoAisMode, demoTick, liveVessels, showAis3D]);

  const initialVisualRef = useRef(currentVisual);
  initialVisualRef.current = currentVisual;
  const initialVesselsRef = useRef(displayedVessels);
  initialVesselsRef.current = displayedVessels;

  useEffect(() => {
    const canvas = canvasRef.current;
    const overlay = overlayRef.current;
    if (!canvas || !overlay || !grids || height < 80) return;
    const handle = createScene(
      canvas,
      overlay,
      grids.coarse,
      grids.detail,
      initialVisualRef.current
    );
    handle.setVessels(initialVesselsRef.current, showAis3D);
    handleRef.current = handle;
    return () => {
      handle.dispose();
      handleRef.current = null;
    };
  }, [grids, height]);

  useEffect(() => {
    handleRef.current?.setVisual(currentVisual);
  }, [currentVisual]);

  useEffect(() => {
    handleRef.current?.setVessels(displayedVessels, showAis3D);
  }, [displayedVessels, showAis3D]);

  useEffect(() => {
    handleRef.current?.setMarine({
      showBathymetry: showBathymetry3D,
      showCurrents: showCurrents3D,
      currentSpeedKn: marine?.currentSpeedKn ?? null,
      currentDirDeg: marine?.currentDirectionDeg ?? null,
      tideRelativeCm: marine?.tideRelativeCm ?? null,
    });
  }, [marine, showBathymetry3D, showCurrents3D]);

  const cycleEclipse = () => {
    setEclipseMode((prev) => (prev === 'none' ? 'solar' : prev === 'solar' ? 'lunar' : 'none'));
  };

  const visiblePlanets = astronomy.planets.filter((p) => p.visibleNow);
  const activeShower = astronomy.activeShowers[0];

  const ferryCount = displayedVessels.filter((v) => v.isLineFerry).length;
  const aisLine =
    liveVessels.length > 0
      ? `AIS live: ${liveVessels.length} imbarcazioni (${ferryCount} traghetti di linea)`
      : demoAisMode
        ? `Anteprima dimostrativa 3D: ${displayedVessels.length} barche (inclusi traghetti Porto San Paolo - Tavolara)`
        : 'AIS pronto: 0 segnali live ricevuti (collega sorgente AIS o attiva Demo 3D)';

  const marineLine = marine
    ? [
        marine.seaTempC != null ? `Acqua ${marine.seaTempC.toLocaleString('it-IT', { maximumFractionDigits: 1 })}°C` : null,
        marine.currentSpeedKn != null
          ? `Corrente ${marine.currentSpeedKn.toLocaleString('it-IT', { maximumFractionDigits: 1 })} kn → ${marine.currentDirectionCardinal}`
          : null,
        marine.tideRelativeCm != null
          ? `Marea ${marine.tideRelativeCm >= 0 ? '+' : ''}${marine.tideRelativeCm} cm (${marine.tideTrend === 'rising' ? '↑' : marine.tideTrend === 'falling' ? '↓' : '→'})`
          : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : null;

  const astroLine = [
    `${astronomy.moon.emoji} ${astronomy.moon.phaseName} (${Math.round(astronomy.moon.illumination * 100)}%)`,
    `Ore ${formatRomeTime(targetDate)} (${astronomy.dayStageLabel})`,
    visiblePlanets.length > 0
      ? `Pianeti: ${visiblePlanets.map((p) => p.name).join(', ')}`
      : 'Nessun pianeta sopra l’orizzonte',
    activeShower ? `Sciame attivo: ${activeShower.name}` : null,
    marineLine,
    showAis3D ? aisLine : null,
  ]
    .filter(Boolean)
    .join(' • ');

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
          <Text style={styles.astroCaption}>{astroLine}</Text>
        </View>

        <View style={styles.controlsBar}>
          <TouchableOpacity
            style={[styles.chip, timePreset === 'now' ? styles.chipActive : null]}
            onPress={() => setTimePreset('now')}
            accessibilityRole="button"
          >
            <Text style={[styles.chipText, timePreset === 'now' ? styles.chipTextActive : null]}>
              Adesso
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.chip, timePreset === 'sunset' ? styles.chipActive : null]}
            onPress={() => setTimePreset('sunset')}
            accessibilityRole="button"
          >
            <Text style={[styles.chipText, timePreset === 'sunset' ? styles.chipTextActive : null]}>
              Tramonto
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.chip, timePreset === 'night' ? styles.chipActive : null]}
            onPress={() => setTimePreset('night')}
            accessibilityRole="button"
          >
            <Text style={[styles.chipText, timePreset === 'night' ? styles.chipTextActive : null]}>
              Notte
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.chip, forceMeteors || activeShower ? styles.chipAccent : null]}
            onPress={() => {
              setForceMeteors((v) => !v);
              if (!forceMeteors && timePreset === 'now' && astronomy.sun.el > -4) {
                setTimePreset('night');
              }
            }}
            accessibilityRole="button"
          >
            <Text style={styles.chipText}>
              {forceMeteors ? '✦ Stelle cadenti: On' : '✦ Stelle cadenti'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.chip, eclipseMode !== 'none' ? styles.chipEclipse : null]}
            onPress={cycleEclipse}
            accessibilityRole="button"
          >
            <Text style={styles.chipText}>{ECLIPSE_LABELS[eclipseMode]}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.chip, showCelestialLabels ? styles.chipActive : null]}
            onPress={() => setShowCelestialLabels((v) => !v)}
            accessibilityRole="button"
          >
            <Text style={[styles.chipText, showCelestialLabels ? styles.chipTextActive : null]}>
              Astri
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.chip, showAis3D ? styles.chipAis : null]}
            onPress={() => setShowAis3D((v) => !v)}
            accessibilityRole="button"
          >
            <Text style={styles.chipText}>
              {liveVessels.length > 0
                ? `🚢 AIS (${liveVessels.length})`
                : showAis3D
                  ? '🚢 AIS: On'
                  : '🚢 AIS: Off'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.chip, showBathymetry3D ? styles.chipMarine : null]}
            onPress={() => setShowBathymetry3D((v) => !v)}
            accessibilityRole="button"
          >
            <Text style={styles.chipText}>
              {showBathymetry3D ? '🌊 Fondali: On' : '🌊 Fondali'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.chip, showCurrents3D ? styles.chipMarine : null]}
            onPress={() => setShowCurrents3D((v) => !v)}
            accessibilityRole="button"
          >
            <Text style={styles.chipText}>
              {showCurrents3D ? '🌀 Correnti: On' : '🌀 Correnti'}
            </Text>
          </TouchableOpacity>
          {liveVessels.length === 0 ? (
            <TouchableOpacity
              style={[styles.chip, demoAisMode ? styles.chipEclipse : null]}
              onPress={() => {
                setDemoAisMode((v) => !v);
                if (!showAis3D) setShowAis3D(true);
              }}
              accessibilityRole="button"
            >
              <Text style={styles.chipText}>
                {demoAisMode ? 'Demo barche: On' : 'Demo barche 3D'}
              </Text>
            </TouchableOpacity>
          ) : null}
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
    minHeight: 300,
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
    fontWeight: '600',
    textShadowColor: '#000000',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  astroCaption: {
    marginTop: 3,
    color: '#fef08a',
    fontSize: 12,
    lineHeight: 17,
    textShadowColor: '#000000',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  controlsBar: {
    position: 'absolute',
    left: 10,
    right: 10,
    bottom: 28,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  chip: {
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    borderColor: 'rgba(255, 255, 255, 0.28)',
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 16,
  },
  chipActive: {
    backgroundColor: 'rgba(0, 102, 204, 0.9)',
    borderColor: '#93c5fd',
  },
  chipAccent: {
    backgroundColor: 'rgba(67, 56, 202, 0.88)',
    borderColor: '#c7d2fe',
  },
  chipEclipse: {
    backgroundColor: 'rgba(180, 83, 9, 0.9)',
    borderColor: '#fde68a',
  },
  chipAis: {
    backgroundColor: 'rgba(185, 28, 28, 0.9)',
    borderColor: '#fca5a5',
  },
  chipMarine: {
    backgroundColor: 'rgba(14, 116, 144, 0.92)',
    borderColor: '#67e8f9',
  },
  chipText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '700',
  },
  chipTextActive: {
    color: '#ffffff',
  },
  loading: {
    position: 'absolute',
    top: 64,
    left: 12,
  },
});
