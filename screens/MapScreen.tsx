import React, { useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import * as Location from 'expo-location';
import CategoryFilters from '../components/CategoryFilters';
import SampleDataNotice from '../components/SampleDataNotice';
import TavolaraMap from '../components/TavolaraMap';
import { loadPois, PoiSource } from '../data/pois';
import { MapCoordinate, MapPoi } from '../types/map';
import { POI, POICategory } from '../types/poi';
import { POI_CATEGORIES } from '../constants/categories';
import { LOCATION_TRACKING_OPTIONS, LocationFilter } from '../utils/LocationFilter';

export default function MapScreen() {
  const [locationFilter] = useState(() => new LocationFilter());
  const [pois, setPois] = useState<POI[]>([]);
  const [source, setSource] = useState<PoiSource>('sample');
  const [selectedCategories, setSelectedCategories] = useState<Set<POICategory>>(
    () => new Set(POI_CATEGORIES)
  );
  const [showUserLocation, setShowUserLocation] = useState(false);
  const [userLocation, setUserLocation] = useState<Location.LocationObjectCoords | null>(null);
  const [selectedPoi, setSelectedPoi] = useState<MapPoi | null>(null);
  const [route, setRoute] = useState<MapCoordinate[]>([]);
  const [mapHeight, setMapHeight] = useState(0);

  useEffect(() => {
    let active = true;

    loadPois().then((result) => {
      if (!active) {
        return;
      }
      setPois(result.pois);
      setSource(result.source);
    });

    return () => {
      active = false;
    };
  }, []);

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
            setUserLocation(locationFilter.addLocation(location.coords));
            setShowUserLocation(true);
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
  }, [locationFilter]);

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

  const visiblePois = pois.filter((poi) => selectedCategories.has(poi.category));

  return (
    <View style={styles.container}>
      <SampleDataNotice visible={source === 'sample'} />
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
        onSelectPoi={selectPoi}
        viewportHeight={mapHeight}
      />

      <View style={styles.filters} pointerEvents="box-none">
        <View style={styles.filterCard} pointerEvents="auto">
          <CategoryFilters selected={selectedCategories} onToggle={toggleCategory} />
        </View>
      </View>

      {selectedPoi ? (
        <View style={styles.routeCard} pointerEvents="auto">
          <Text style={styles.routeTitle}>{selectedPoi.name}</Text>
          <Text style={styles.routeText}>
            {route.length > 1
              ? 'Linea retta dalla tua posizione. Non è un percorso stradale.'
              : 'Attiva la posizione per tracciare la linea verso questo punto.'}
          </Text>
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
  routeText: {
    color: '#444',
    marginBottom: 8,
  },
  routeClose: {
    color: '#0066cc',
    fontWeight: '700',
  },
});
