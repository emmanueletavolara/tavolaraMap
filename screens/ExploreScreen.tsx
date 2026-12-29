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
import { NavigationProp, useFocusEffect, useNavigation } from '@react-navigation/native';
import CategoryFilters from '../components/CategoryFilters';
import IdentityBadges from '../components/IdentityBadges';
import SampleDataNotice from '../components/SampleDataNotice';
import ScenarioContextCard from '../components/ScenarioContextCard';
import V2ScenarioSimulator from '../components/V2ScenarioSimulator';
import { isSupabaseConfigured, isV2Channel } from '../config/env';
import { CATEGORY_ICONS, CATEGORY_NAMES, POI_CATEGORIES } from '../constants/categories';
import { POI_STATUS_META, TERRAIN_LABEL_BY_SLUG, WIND_NAME_BY_CODE } from '../constants/poiRich';
import { useAuth } from '../contexts/AuthContext';
import { checkIsPoiEditor, loadIdentities, loadPois, PoiSource } from '../data/pois';
import { loadPastMemories } from '../data/scenarios';
import { MainTabParamList, RootStackParamList } from '../types/navigation';
import { POI, POICategory, PoiIdentity } from '../types/poi';
import { formatAreaM2 } from '../utils/geometry';

export default function ExploreScreen() {
  const navigation = useNavigation<NavigationProp<RootStackParamList & MainTabParamList>>();
  const { user } = useAuth();
  const [pois, setPois] = useState<POI[]>([]);
  const [identities, setIdentities] = useState<PoiIdentity[]>([]);
  const [source, setSource] = useState<PoiSource>('sample');
  const [isEditor, setIsEditor] = useState(false);
  const [memoryCount, setMemoryCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [selectedCategories, setSelectedCategories] = useState<Set<POICategory>>(
    () => new Set(POI_CATEGORIES)
  );
  const [selectedIdentitySlug, setSelectedIdentitySlug] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    const editorAllowed = user ? await checkIsPoiEditor() : false;
    setIsEditor(editorAllowed);
    const [poisResult, identitiesResult, memoriesResult] = await Promise.all([
      loadPois({ includeDrafts: editorAllowed || isV2Channel }),
      loadIdentities(),
      loadPastMemories(user?.id),
    ]);
    setPois(poisResult.pois);
    setSource(poisResult.source);
    setIdentities(identitiesResult.identities);
    setMemoryCount(memoriesResult.memories.length);
    setLoading(false);
  }, [user]);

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
      {isV2Channel || isEditor ? (
        <V2ScenarioSimulator
          canPersistToDb={isEditor && isSupabaseConfigured}
          onOpenMemoryMap={() => navigation.navigate('MemoryMap')}
        />
      ) : null}
      <ScenarioContextCard
        memoryCount={memoryCount}
        onOpenMemoryMap={() => navigation.navigate('MemoryMap')}
        onOpenScene3D={() => navigation.navigate('Scene')}
        onOpenWeather={() => navigation.navigate('Weather')}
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
            const statusMeta = POI_STATUS_META[item.status];
            const sheltered = item.weather_profile.sheltered_from ?? [];
            return (
              <TouchableOpacity
                style={styles.poiCard}
                activeOpacity={0.85}
                onPress={() =>
                  navigation.navigate('PoiDetail', { poiId: item.id, initialPoi: item })
                }
                accessibilityRole="button"
              >
                {imageUrl ? <Image source={{ uri: imageUrl }} style={styles.poiImage} /> : null}
                <View style={styles.poiContent}>
                  <View style={styles.cardTitleRow}>
                    <Text style={styles.poiTitle}>{item.name}</Text>
                    {item.status !== 'published' ? (
                      <View style={[styles.statusBadge, { backgroundColor: statusMeta.bg }]}>
                        <Text style={[styles.statusBadgeText, { color: statusMeta.color }]}>
                          {statusMeta.label}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.poiCategory}>
                    {CATEGORY_ICONS[item.category]} {CATEGORY_NAMES[item.category]}
                    {item.elevation_m != null ? ` · ${Math.round(item.elevation_m)} m` : ''}
                  </Text>
                  <IdentityBadges identities={item.identities} />
                  {item.area_m2 ? (
                    <Text style={styles.areaInfo}>Area mappata: {formatAreaM2(item.area_m2)}</Text>
                  ) : null}
                  <Text style={styles.poiDescription}>{item.description}</Text>
                  {item.terrain_types.length > 0 ? (
                    <Text style={styles.poiInfo}>
                      Terreno:{' '}
                      {item.terrain_types
                        .slice(0, 3)
                        .map((slug) => TERRAIN_LABEL_BY_SLUG[slug] ?? slug)
                        .join(', ')}
                    </Text>
                  ) : null}
                  {sheltered.length > 0 ? (
                    <Text style={styles.poiInfo}>
                      Riparato da: {sheltered.map((w) => WIND_NAME_BY_CODE[w]).join(', ')}
                    </Text>
                  ) : null}
                  {item.opening_hours ? (
                    <Text style={styles.poiInfo}>Orari: {item.opening_hours}</Text>
                  ) : null}
                  {item.accessibility_info ? (
                    <Text style={styles.poiInfo}>Accesso: {item.accessibility_info}</Text>
                  ) : null}
                  <Text style={styles.openDetailLink}>Apri scheda completa →</Text>
                </View>
              </TouchableOpacity>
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
    flex: 1,
  },
  cardTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 99,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  openDetailLink: {
    marginTop: 8,
    fontSize: 13,
    fontWeight: '700',
    color: '#0066cc',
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
