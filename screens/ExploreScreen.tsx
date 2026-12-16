import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import CategoryFilters from '../components/CategoryFilters';
import SampleDataNotice from '../components/SampleDataNotice';
import { CATEGORY_ICONS, CATEGORY_NAMES, POI_CATEGORIES } from '../constants/categories';
import { isSupabaseConfigured } from '../config/env';
import { loadPois, PoiSource } from '../data/pois';
import { POI, POICategory } from '../types/poi';

export default function ExploreScreen() {
  const [pois, setPois] = useState<POI[]>([]);
  const [source, setSource] = useState<PoiSource>('sample');
  const [loading, setLoading] = useState(true);
  const [selectedCategories, setSelectedCategories] = useState<Set<POICategory>>(
    () => new Set(POI_CATEGORIES)
  );

  const refresh = async () => {
    setLoading(true);
    const result = await loadPois();
    setPois(result.pois);
    setSource(result.source);
    setLoading(false);
  };

  useEffect(() => {
    void refresh();
  }, []);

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

  const filteredPois = pois.filter((poi) => selectedCategories.has(poi.category));

  return (
    <View style={styles.container}>
      <View style={styles.categoryFilter}>
        <CategoryFilters selected={selectedCategories} onToggle={toggleCategory} />
      </View>
      <SampleDataNotice
        mode={source === 'supabase' ? 'hidden' : isSupabaseConfigured ? 'empty' : 'offline'}
      />
      {loading && pois.length === 0 ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color="#0066cc" accessibilityLabel="Caricamento" />
        </View>
      ) : (
        <FlatList
          data={filteredPois}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContainer}
          refreshing={loading}
          onRefresh={() => {
            void refresh();
          }}
          ListEmptyComponent={
            <Text style={styles.empty}>Nessun punto di interesse per i filtri selezionati.</Text>
          }
          renderItem={({ item }) => {
            const imageUrl = item.images_urls[0];
            return (
              <View style={styles.poiCard}>
                {imageUrl ? <Image source={{ uri: imageUrl }} style={styles.poiImage} /> : null}
                <View style={styles.poiContent}>
                  <Text style={styles.poiTitle}>{item.name}</Text>
                  <Text style={styles.poiCategory}>
                    {CATEGORY_ICONS[item.category]} {CATEGORY_NAMES[item.category]}
                  </Text>
                  <Text style={styles.poiDescription}>{item.description}</Text>
                  {item.opening_hours ? <Text style={styles.poiInfo}>Orari: {item.opening_hours}</Text> : null}
                  {item.price_info ? <Text style={styles.poiInfo}>Prezzi: {item.price_info}</Text> : null}
                  {item.booking_required ? (
                    <Text style={styles.poiInfo}>Prenotazione necessaria</Text>
                  ) : null}
                  {item.contact_info ? <Text style={styles.poiInfo}>Contatto: {item.contact_info}</Text> : null}
                  {item.accessibility_info ? (
                    <Text style={styles.poiInfo}>Accesso: {item.accessibility_info}</Text>
                  ) : null}
                </View>
              </View>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  categoryFilter: {
    paddingVertical: 8,
    paddingHorizontal: 6,
    backgroundColor: '#ffffff',
  },
  listContainer: {
    padding: 10,
    flexGrow: 1,
  },
  empty: {
    textAlign: 'center',
    color: '#666',
    marginTop: 32,
    paddingHorizontal: 24,
  },
  poiCard: {
    backgroundColor: '#ffffff',
    borderRadius: 10,
    marginBottom: 10,
    overflow: 'hidden',
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  poiContent: {
    padding: 15,
  },
  poiTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 5,
  },
  poiCategory: {
    fontSize: 14,
    color: '#666',
    marginBottom: 5,
  },
  poiDescription: {
    fontSize: 14,
    color: '#444',
  },
  poiImage: {
    width: '100%',
    height: 200,
  },
  poiInfo: {
    fontSize: 14,
    color: '#666',
    marginTop: 5,
  },
});
