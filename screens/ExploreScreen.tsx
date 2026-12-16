import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import CategoryFilters from '../components/CategoryFilters';
import IdentityBadges from '../components/IdentityBadges';
import SampleDataNotice from '../components/SampleDataNotice';
import { isSupabaseConfigured } from '../config/env';
import { CATEGORY_ICONS, CATEGORY_NAMES, POI_CATEGORIES } from '../constants/categories';
import { loadIdentities, loadPois, PoiSource } from '../data/pois';
import { POI, POICategory, PoiIdentity } from '../types/poi';
import { formatAreaM2 } from '../utils/geometry';

export default function ExploreScreen() {
  const [pois, setPois] = useState<POI[]>([]);
  const [identities, setIdentities] = useState<PoiIdentity[]>([]);
  const [source, setSource] = useState<PoiSource>('sample');
  const [loading, setLoading] = useState(true);
  const [selectedCategories, setSelectedCategories] = useState<Set<POICategory>>(
    () => new Set(POI_CATEGORIES)
  );
  const [selectedIdentitySlug, setSelectedIdentitySlug] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    const [poisResult, identitiesResult] = await Promise.all([loadPois(), loadIdentities()]);
    setPois(poisResult.pois);
    setSource(poisResult.source);
    setIdentities(identitiesResult.identities);
    setLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh])
  );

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

  const filteredPois = useMemo(
    () =>
      pois.filter((poi) => {
        if (!selectedCategories.has(poi.category)) {
          return false;
        }
        if (selectedIdentitySlug) {
          return poi.identities.some((item) => item.slug === selectedIdentitySlug);
        }
        return true;
      }),
    [pois, selectedCategories, selectedIdentitySlug]
  );

  return (
    <View style={styles.container}>
      <View style={styles.categoryFilter}>
        <CategoryFilters selected={selectedCategories} onToggle={toggleCategory} />
        {identities.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.identityFilterRow}
          >
            <TouchableOpacity
              style={[
                styles.identityFilterChip,
                selectedIdentitySlug === null ? styles.identityFilterChipActive : null,
              ]}
              onPress={() => setSelectedIdentitySlug(null)}
              accessibilityRole="button"
            >
              <Text
                style={[
                  styles.identityFilterText,
                  selectedIdentitySlug === null ? styles.identityFilterTextActive : null,
                ]}
              >
                Tutte le identità
              </Text>
            </TouchableOpacity>
            {identities.map((identity) => {
              const active = selectedIdentitySlug === identity.slug;
              return (
                <TouchableOpacity
                  key={identity.id}
                  style={[
                    styles.identityFilterChip,
                    { borderColor: identity.color },
                    active ? { backgroundColor: identity.color } : null,
                  ]}
                  onPress={() => setSelectedIdentitySlug(active ? null : identity.slug)}
                  accessibilityRole="button"
                >
                  <Text
                    style={[
                      styles.identityFilterText,
                      { color: active ? '#ffffff' : identity.color },
                    ]}
                  >
                    {identity.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        ) : null}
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
                  <IdentityBadges identities={item.identities} />
                  {item.area_m2 ? (
                    <Text style={styles.areaInfo}>Area mappata: {formatAreaM2(item.area_m2)}</Text>
                  ) : null}
                  <Text style={styles.poiDescription}>{item.description}</Text>
                  {item.opening_hours ? (
                    <Text style={styles.poiInfo}>Orari: {item.opening_hours}</Text>
                  ) : null}
                  {item.price_info ? (
                    <Text style={styles.poiInfo}>Prezzi: {item.price_info}</Text>
                  ) : null}
                  {item.booking_required ? (
                    <Text style={styles.poiInfo}>Prenotazione necessaria</Text>
                  ) : null}
                  {item.contact_info ? (
                    <Text style={styles.poiInfo}>Contatto: {item.contact_info}</Text>
                  ) : null}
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
  identityFilterRow: {
    paddingHorizontal: 6,
    paddingTop: 8,
    gap: 8,
  },
  identityFilterChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: '#ffffff',
  },
  identityFilterChipActive: {
    backgroundColor: '#1f2937',
    borderColor: '#1f2937',
  },
  identityFilterText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#374151',
  },
  identityFilterTextActive: {
    color: '#ffffff',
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
    marginBottom: 4,
  },
  areaInfo: {
    fontSize: 13,
    color: '#2e7d32',
    fontWeight: '600',
    marginBottom: 4,
  },
  poiDescription: {
    fontSize: 14,
    color: '#444',
    marginTop: 4,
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
