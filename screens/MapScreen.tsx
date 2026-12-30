import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { NavigationProp, useFocusEffect, useNavigation } from '@react-navigation/native';
import * as Location from 'expo-location';
import CategoryFilters from '../components/CategoryFilters';
import IdentityBadges from '../components/IdentityBadges';
import SampleDataNotice from '../components/SampleDataNotice';
import TavolaraMap from '../components/TavolaraMap';
import V2ScenarioSimulator from '../components/V2ScenarioSimulator';
import { isSupabaseConfigured, isV2Channel } from '../config/env';
import { POI_CATEGORIES } from '../constants/categories';
import { useAuth } from '../contexts/AuthContext';
import { useScenario } from '../contexts/ScenarioContext';
import {
  buildDemoAisVessels,
  loadAisSnapshot,
  ROUTE_DIRECTION_LABELS,
  VESSEL_CLASS_META,
} from '../data/ais';
import { CadastralCollection, loadCadastralParcels } from '../data/cadastral';
import { loadMarineSnapshot, MarineSnapshot } from '../data/marine';
import { checkIsPoiEditor, loadPois, PoiSource } from '../data/pois';
import { loadPastMemories } from '../data/scenarios';
import { AisVessel } from '../types/ais';
import { MapCoordinate, MapPoi } from '../types/map';
import { MainTabParamList, RootStackParamList } from '../types/navigation';
import { POI, POICategory } from '../types/poi';
import { formatAreaM2, formatDistanceM, haversineDistanceM } from '../utils/geometry';
import { LOCATION_TRACKING_OPTIONS, LocationFilter } from '../utils/LocationFilter';

export default function MapScreen() {
  const navigation = useNavigation<NavigationProp<RootStackParamList & MainTabParamList>>();
  const { user } = useAuth();
  const { reportGpsPosition, recurrence } = useScenario();
  const [locationFilter] = useState(() => new LocationFilter());
  const [pois, setPois] = useState<POI[]>([]);
  const [source, setSource] = useState<PoiSource>('sample');
  const [isEditor, setIsEditor] = useState(false);
  const [memoryCount, setMemoryCount] = useState(0);
  const [selectedCategories, setSelectedCategories] = useState<Set<POICategory>>(
    () => new Set(POI_CATEGORIES)
  );
  const [showUserLocation, setShowUserLocation] = useState(false);
  const [userLocation, setUserLocation] = useState<Location.LocationObjectCoords | null>(null);
  const [selectedPoi, setSelectedPoi] = useState<MapPoi | null>(null);
  const [route, setRoute] = useState<MapCoordinate[]>([]);
  const [mapHeight, setMapHeight] = useState(0);
  const [showCadastral, setShowCadastral] = useState(false);
  const [cadastral, setCadastral] = useState<CadastralCollection | null>(null);
  const [cadastralError, setCadastralError] = useState('');
  const [showAis, setShowAis] = useState(true);
  const [demoAis, setDemoAis] = useState(false);
  const [aisVessels, setAisVessels] = useState<AisVessel[]>([]);
  const [selectedVessel, setSelectedVessel] = useState<AisVessel | null>(null);
  const [showBathymetry, setShowBathymetry] = useState(false);
  const [showCurrents, setShowCurrents] = useState(false);
  const [marine, setMarine] = useState<MarineSnapshot | null>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;

      loadPois({ includeDrafts: isV2Channel }).then((result) => {
        if (!active) {
          return;
        }
        setPois(result.pois);
        setSource(result.source);
      });

      void loadPastMemories(user?.id).then((res) => {
        if (active) {
          setMemoryCount(res.memories.length);
        }
      });

      void loadAisSnapshot(45).then((snap) => {
        if (active) {
          setAisVessels(snap.vessels);
        }
      });

      void loadMarineSnapshot().then((mSnap) => {
        if (active) {
          setMarine(mSnap);
        }
      });

      return () => {
        active = false;
      };
    }, [isEditor, user?.id])
  );

  useEffect(() => {
    if (!showAis) return;
    const timer = setInterval(() => {
      void loadAisSnapshot(45).then((snap) => setAisVessels(snap.vessels));
    }, 60 * 1000);
    return () => clearInterval(timer);
  }, [showAis]);

  useEffect(() => {
    let active = true;
    if (!user) {
      setIsEditor(false);
      return;
    }
    void checkIsPoiEditor().then((allowed) => {
      if (active) setIsEditor(allowed);
    });
    return () => {
      active = false;
    };
  }, [user]);

  useEffect(() => {
    let cancelled = false;
    let subscription: Location.LocationSubscription | undefined;

    const start = async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (cancelled) {
          return;
        }
        if (status !== 'granted') {
          Alert.alert(
            'Posizione',
            'Senza il permesso di posizione la mappa resta utilizzabile, ma non possiamo mostrare dove ti trovi.'
          );
          return;
        }

        const nextSubscription = await Location.watchPositionAsync(
          LOCATION_TRACKING_OPTIONS,
          (location) => {
            if (cancelled) {
              return;
            }
            const filtered = locationFilter.addLocation(location.coords);
            setUserLocation(filtered);
            setShowUserLocation(true);
            reportGpsPosition({ latitude: filtered.latitude, longitude: filtered.longitude });
          }
        );

        if (cancelled) {
          nextSubscription.remove();
          return;
        }
        subscription = nextSubscription;
      } catch {
        if (!cancelled) {
          console.warn('Posizione non disponibile su questo dispositivo.');
        }
      }
    };

    void start();

    return () => {
      cancelled = true;
      subscription?.remove();
    };
  }, [locationFilter, reportGpsPosition]);

  const toggleCategory = (category: POICategory) => {
    setSelectedCategories((current) => {
      const next = new Set(current);
      if (next.has(category)) {
        next.delete(category);
      } else {
        next.add(category);
      }
      return next;
    });
  };

  const selectPoi = (poi: MapPoi) => {
    if (!userLocation) {
      Alert.alert(
        'Posizione',
        'Attiva la posizione per tracciare un percorso verso questo punto.'
      );
      setSelectedPoi(poi);
      setRoute([]);
      return;
    }

    setSelectedPoi(poi);
    setRoute([
      { latitude: userLocation.latitude, longitude: userLocation.longitude },
      { latitude: poi.latitude, longitude: poi.longitude },
    ]);
  };

  const toggleCadastral = () => {
    const next = !showCadastral;
    setShowCadastral(next);
    if (!next || cadastral || Platform.OS !== 'web') return;
    void loadCadastralParcels()
      .then((collection) => {
        setCadastral(collection);
        setCadastralError(collection.features.length === 0 ? 'Nessuna particella disponibile.' : '');
      })
      .catch(() => {
        setCadastralError('Catasto non disponibile.');
        setShowCadastral(false);
      });
  };

  const visiblePois = useMemo(
    () => pois.filter((poi) => selectedCategories.has(poi.category)),
    [pois, selectedCategories]
  );

  const displayedVessels = useMemo(() => {
    if (!showAis) return [];
    if (aisVessels.length > 0) return aisVessels;
    if (demoAis) return buildDemoAisVessels();
    return [];
  }, [aisVessels, demoAis, showAis]);

  return (
    <View style={styles.container}>
      <SampleDataNotice
        mode={source === 'supabase' ? 'hidden' : isSupabaseConfigured ? 'empty' : 'offline'}
      />
      {isV2Channel ? (
        <V2ScenarioSimulator
          canPersistToDb={isEditor && isSupabaseConfigured}
          onOpenMemoryMap={() => navigation.navigate('MemoryMap')}
        />
      ) : null}
      <View style={styles.topActions}>
        <TouchableOpacity
          style={styles.webcamButton}
          accessibilityRole="button"
          accessibilityLabel="Webcam Live"
          onPress={() => navigation.navigate('WebcamLive')}
        >
          <MaterialIcons name="videocam" color="#ffffff" size={22} />
          <Text style={styles.webcamLabel}>Webcam Live</Text>
        </TouchableOpacity>
        {recurrence === 'past_memories' ? (
          <TouchableOpacity
            style={styles.memoryButton}
            accessibilityRole="button"
            accessibilityLabel="Apri la mappa dei miei ricordi"
            onPress={() => navigation.navigate('MemoryMap')}
          >
            <MaterialIcons name="photo-album" color="#ffffff" size={20} />
            <Text style={styles.poiEditorLabel}>Ricordi ({memoryCount})</Text>
          </TouchableOpacity>
        ) : null}
        {isV2Channel ? (
          <TouchableOpacity
            style={styles.poiEditorButton}
            accessibilityRole="button"
            accessibilityLabel="Gestisci punti di interesse e aree"
            onPress={() => navigation.navigate('PoiEditor')}
          >
            <MaterialIcons name="add-location-alt" color="#ffffff" size={20} />
            <Text style={styles.poiEditorLabel}>Gestisci POI · V2</Text>
          </TouchableOpacity>
        ) : null}
      </View>
      <View
        style={styles.mapArea}
        onLayout={(event) => {
          const nextHeight = Math.round(event.nativeEvent.layout.height);
          setMapHeight((current) => (current === nextHeight ? current : nextHeight));
        }}
      >
        <TavolaraMap
          pois={visiblePois}
          userLocation={userLocation}
          showUserLocation={showUserLocation}
          route={route}
          onSelectPoi={(poi) => {
            setSelectedVessel(null);
            selectPoi(poi);
          }}
          viewportHeight={mapHeight}
          cadastral={cadastral}
          showCadastral={showCadastral}
          vessels={displayedVessels}
          showAis={showAis}
          onSelectVessel={(vessel) => {
            setSelectedPoi(null);
            setRoute([]);
            setSelectedVessel(vessel);
          }}
          showBathymetry={showBathymetry}
          showCurrents={showCurrents}
          marine={marine}
        />

        <View style={styles.filters} pointerEvents="box-none">
          <View style={styles.filterCard} pointerEvents="auto">
            <CategoryFilters selected={selectedCategories} onToggle={toggleCategory} />
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityState={{ selected: showAis }}
              style={[styles.aisButton, showAis ? styles.aisButtonOn : null]}
              onPress={() => {
                setShowAis((v) => !v);
                if (showAis) setSelectedVessel(null);
              }}
            >
              <Text style={[styles.aisText, showAis ? styles.aisTextOn : null]}>
                {aisVessels.length > 0 ? `🚢 AIS (${aisVessels.length})` : '🚢 AIS'}
              </Text>
            </TouchableOpacity>
            {Platform.OS === 'web' ? (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityState={{ selected: showBathymetry }}
                style={[styles.aisButton, showBathymetry ? styles.marineButtonOn : null]}
                onPress={() => setShowBathymetry((v) => !v)}
              >
                <Text style={[styles.aisText, showBathymetry ? styles.aisTextOn : null]}>
                  🌊 Fondali
                </Text>
              </TouchableOpacity>
            ) : null}
            {Platform.OS === 'web' ? (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityState={{ selected: showCurrents }}
                style={[styles.aisButton, showCurrents ? styles.marineButtonOn : null]}
                onPress={() => setShowCurrents((v) => !v)}
              >
                <Text style={[styles.aisText, showCurrents ? styles.aisTextOn : null]}>
                  🌀 Correnti
                </Text>
              </TouchableOpacity>
            ) : null}
            {isV2Channel && showAis && aisVessels.length === 0 ? (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityState={{ selected: demoAis }}
                style={[styles.cadastralButton, demoAis ? styles.demoButtonOn : null]}
                onPress={() => setDemoAis((v) => !v)}
              >
                <Text style={[styles.cadastralText, demoAis ? styles.cadastralTextOn : null]}>
                  {demoAis ? 'Demo AIS: On' : 'Demo AIS'}
                </Text>
              </TouchableOpacity>
            ) : null}
            {isV2Channel && Platform.OS === 'web' ? (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityState={{ selected: showCadastral }}
                style={[styles.cadastralButton, showCadastral ? styles.cadastralButtonOn : null]}
                onPress={toggleCadastral}
              >
                <Text style={[styles.cadastralText, showCadastral ? styles.cadastralTextOn : null]}>
                  Catasto
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>
          {cadastralError ? <Text style={styles.cadastralError}>{cadastralError}</Text> : null}
        </View>

        {!selectedPoi && !selectedVessel && (showCurrents || showBathymetry) && marine ? (
          <View style={styles.routeCard} pointerEvents="auto">
            <Text style={styles.routeTitle}>
              {showBathymetry && showCurrents
                ? '🌊 Fondali, Correnti e Marea'
                : showBathymetry
                  ? '🌊 Fondali EMODnet e Mare'
                  : '🌀 Correnti e Marea dal vivo'}
            </Text>
            <Text style={styles.vesselMeta}>
              {[
                marine.currentSpeedKn != null
                  ? `Corrente: ${marine.currentSpeedKn.toLocaleString('it-IT', { maximumFractionDigits: 1 })} kn → ${marine.currentDirectionCardinal}`
                  : null,
                marine.tideRelativeCm != null
                  ? `Marea: ${marine.tideRelativeCm >= 0 ? '+' : ''}${marine.tideRelativeCm} cm (${marine.tideTrend === 'rising' ? 'in salita ↑' : marine.tideTrend === 'falling' ? 'in discesa ↓' : 'stabile'})`
                  : null,
                marine.seaTempC != null
                  ? `Acqua: ${marine.seaTempC.toLocaleString('it-IT', { maximumFractionDigits: 1 })}°C`
                  : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
            {marine.nextHighTide || marine.nextLowTide ? (
              <Text style={styles.routeText}>
                {marine.nextHighTide ? `Alta marea ${marine.nextHighTide.timeLabel}` : ''}
                {marine.nextHighTide && marine.nextLowTide ? ' · ' : ''}
                {marine.nextLowTide ? `Bassa marea ${marine.nextLowTide.timeLabel}` : ''}
              </Text>
            ) : null}
            <Text style={styles.marineCredit}>{marine.attribution}</Text>
          </View>
        ) : null}

        {selectedVessel ? (
          <View style={styles.routeCard} pointerEvents="auto">
            <View style={styles.vesselHeaderRow}>
              <Text style={styles.routeTitle}>
                {VESSEL_CLASS_META[selectedVessel.vessel_class].glyph} {selectedVessel.name}
              </Text>
              {selectedVessel.is_line_ferry ? (
                <Text style={styles.ferryBadge}>Linea Porto San Paolo - Tavolara</Text>
              ) : null}
            </View>
            <Text style={styles.routeText}>
              {VESSEL_CLASS_META[selectedVessel.vessel_class].label} ·{' '}
              {ROUTE_DIRECTION_LABELS[selectedVessel.route_direction]}
            </Text>
            <Text style={styles.vesselMeta}>
              {[
                selectedVessel.sog_kn != null
                  ? `Velocità: ${selectedVessel.sog_kn.toLocaleString('it-IT', { maximumFractionDigits: 1 })} nodi`
                  : null,
                selectedVessel.heading_deg != null
                  ? `Rotta: ${Math.round(selectedVessel.heading_deg)}°`
                  : selectedVessel.cog_deg != null
                    ? `Rotta: ${Math.round(selectedVessel.cog_deg)}°`
                    : null,
                selectedVessel.distance_tavolara_m != null
                  ? `Da Tavolara: ${formatDistanceM(selectedVessel.distance_tavolara_m)}`
                  : null,
                `MMSI: ${selectedVessel.mmsi}`,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
            {selectedVessel.is_demo ? (
              <Text style={styles.demoNotice}>
                Anteprima dimostrativa (non è un segnale AIS dal vivo).
              </Text>
            ) : null}
            <View style={styles.routeActions}>
              <TouchableOpacity onPress={() => navigation.navigate('Scene')}>
                <Text style={styles.routePrimary}>Vedi nel modello 3D</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setSelectedVessel(null)}>
                <Text style={styles.routeClose}>Chiudi</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}

        {selectedPoi ? (
          <View style={styles.routeCard} pointerEvents="auto">
            <Text style={styles.routeTitle}>{selectedPoi.name}</Text>
            <IdentityBadges identities={selectedPoi.identities} compact />
            {selectedPoi.area_m2 ? (
              <Text style={styles.areaBadge}>Area mappata: {formatAreaM2(selectedPoi.area_m2)}</Text>
            ) : null}
            <Text style={styles.routeText}>
              {route.length > 1 && userLocation
                ? `Distanza in linea d'aria: ${formatDistanceM(
                    haversineDistanceM(
                      { latitude: userLocation.latitude, longitude: userLocation.longitude },
                      { latitude: selectedPoi.latitude, longitude: selectedPoi.longitude }
                    )
                  )}. Non è un percorso stradale.`
                : 'Attiva la posizione per vedere la distanza in linea d’aria.'}
            </Text>
            <View style={styles.routeActions}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Apri scheda completa del luogo"
                onPress={() => {
                  const fullPoi = pois.find((p) => p.id === selectedPoi.id);
                  navigation.navigate('PoiDetail', {
                    poiId: selectedPoi.id,
                    initialPoi: fullPoi,
                  });
                }}
              >
                <Text style={styles.routePrimary}>Scheda completa</Text>
              </TouchableOpacity>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Chiudi il percorso"
                onPress={() => {
                  setSelectedPoi(null);
                  setRoute([]);
                }}
              >
                <Text style={styles.routeClose}>Chiudi</Text>
              </TouchableOpacity>
              {isV2Channel && isEditor && source === 'supabase' ? (
                <TouchableOpacity
                  accessibilityRole="button"
                  onPress={() => navigation.navigate('PoiEditor', { poiId: selectedPoi.id })}
                >
                  <Text style={styles.routeClose}>Modifica</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  topActions: {
    flexDirection: 'row',
    gap: 8,
    marginHorizontal: 12,
    marginTop: 8,
    marginBottom: 4,
  },
  webcamButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#c0392b',
    borderRadius: 12,
    minHeight: 48,
    paddingHorizontal: 14,
  },
  webcamLabel: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '700',
  },
  poiEditorButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#0066cc',
    borderRadius: 12,
    minHeight: 48,
    paddingHorizontal: 14,
  },
  memoryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#9a3412',
    borderRadius: 12,
    minHeight: 48,
    paddingHorizontal: 12,
  },
  poiEditorLabel: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
  },
  mapArea: {
    flex: 1,
    position: 'relative',
  },
  filters: {
    position: 'absolute',
    top: 12,
    left: 12,
    right: 72,
    zIndex: 2,
  },
  cadastralButton: {
    marginLeft: 8,
    paddingHorizontal: 12,
    minHeight: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f0f0f0',
  },
  cadastralButtonOn: {
    backgroundColor: '#6b4f1d',
  },
  cadastralText: {
    color: '#333',
    fontWeight: '700',
  },
  cadastralTextOn: {
    color: '#ffffff',
  },
  aisButton: {
    marginLeft: 6,
    paddingHorizontal: 12,
    minHeight: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f0f0f0',
  },
  aisButtonOn: {
    backgroundColor: '#b91c1c',
  },
  aisText: {
    color: '#333',
    fontWeight: '700',
    fontSize: 13,
  },
  aisTextOn: {
    color: '#ffffff',
  },
  demoButtonOn: {
    backgroundColor: '#b45309',
  },
  marineButtonOn: {
    backgroundColor: '#0e7490',
  },
  marineCredit: {
    fontSize: 11,
    color: '#64748b',
  },
  vesselHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 4,
  },
  ferryBadge: {
    fontSize: 11,
    fontWeight: '700',
    color: '#991b1b',
    backgroundColor: '#fee2e2',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 99,
    overflow: 'hidden',
  },
  vesselMeta: {
    fontSize: 12,
    color: '#475569',
    marginBottom: 6,
    fontWeight: '600',
  },
  demoNotice: {
    fontSize: 11,
    color: '#9a3412',
    marginBottom: 6,
    fontWeight: '600',
  },
  cadastralError: {
    marginTop: 8,
    backgroundColor: '#fff8e8',
    padding: 8,
    borderRadius: 8,
  },
  filterCard: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    backgroundColor: '#ffffff',
    borderRadius: 28,
    paddingVertical: 4,
    paddingHorizontal: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 6,
    elevation: 4,
  },
  routeCard: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 28,
    maxWidth: 420,
    zIndex: 2,
    backgroundColor: '#ffffff',
    borderRadius: 12,
    padding: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 6,
    elevation: 4,
  },
  routeTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 4,
  },
  areaBadge: {
    fontSize: 12,
    color: '#2e7d32',
    fontWeight: '600',
    marginBottom: 4,
  },
  routeText: {
    color: '#444',
    marginBottom: 8,
  },
  routeActions: {
    flexDirection: 'row',
    gap: 16,
  },
  routeClose: {
    color: '#0066cc',
    fontWeight: '700',
  },
  routePrimary: {
    color: '#0f766e',
    fontWeight: '800',
  },
});
