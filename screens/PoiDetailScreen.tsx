import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import {
  NavigationProp,
  RouteProp,
  useFocusEffect,
  useNavigation,
  useRoute,
} from '@react-navigation/native';
import IdentityBadges from '../components/IdentityBadges';
import PoiCompletenessBar from '../components/PoiCompletenessBar';
import { isV2Channel } from '../config/env';
import { CATEGORY_ICONS, CATEGORY_NAMES } from '../constants/categories';
import {
  computePoiCompleteness,
  DIFFICULTY_META,
  evaluatePoiWeatherMatch,
  MONTH_SHORT_LABELS,
  POI_STATUS_META,
  RELATION_TYPE_META,
  TERRAIN_LABEL_BY_SLUG,
  WIND_NAME_BY_CODE,
} from '../constants/poiRich';
import { useAuth } from '../contexts/AuthContext';
import { AmpReading, loadAmpReading } from '../data/occhio';
import { checkIsPoiEditor, loadPoiRelations, loadPois } from '../data/pois';
import { RootStackParamList } from '../types/navigation';
import { POI, PoiRelation } from '../types/poi';
import { formatAreaM2, formatDistanceM, haversineDistanceM } from '../utils/geometry';

export default function PoiDetailScreen() {
  const navigation = useNavigation<NavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, 'PoiDetail'>>();
  const { poiId, initialPoi } = route.params;
  const { user } = useAuth();

  const [loading, setLoading] = useState(!initialPoi);
  const [poi, setPoi] = useState<POI | null>(initialPoi ?? null);
  const [allPois, setAllPois] = useState<POI[]>(initialPoi ? [initialPoi] : []);
  const [relations, setRelations] = useState<PoiRelation[]>([]);
  const [isEditor, setIsEditor] = useState(false);
  const [liveReading, setLiveReading] = useState<AmpReading | null>(null);

  const refresh = useCallback(async () => {
    const editorAllowed = user ? await checkIsPoiEditor() : false;
    setIsEditor(editorAllowed);

    const [poisResult, relationsResult, reading] = await Promise.all([
      loadPois({ includeDrafts: editorAllowed || isV2Channel }),
      loadPoiRelations(poiId),
      loadAmpReading().catch(() => null),
    ]);

    setAllPois(poisResult.pois);
    const found = poisResult.pois.find((item) => item.id === poiId) ?? initialPoi ?? null;
    setPoi(found);
    setRelations(relationsResult.relations);
    setLiveReading(reading);
    setLoading(false);
  }, [initialPoi, poiId, user]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh])
  );

  useEffect(() => {
    if (poi?.name) {
      navigation.setOptions({ title: poi.name });
    }
  }, [navigation, poi?.name]);

  const poiById = useMemo(() => {
    const map = new Map<string, POI>();
    for (const item of allPois) {
      map.set(item.id, item);
    }
    return map;
  }, [allPois]);

  const linkedItems = useMemo(() => {
    if (!poi) return [];
    return relations
      .map((rel) => {
        const isOutgoing = rel.from_poi_id === poi.id;
        const otherId = isOutgoing ? rel.to_poi_id : rel.from_poi_id;
        const other = poiById.get(otherId);
        if (!other) return null;
        const meta = RELATION_TYPE_META[rel.relation_type];
        const label = isOutgoing ? meta.label : meta.inverseLabel;
        const directDistanceM = haversineDistanceM(
          { latitude: poi.latitude, longitude: poi.longitude },
          { latitude: other.latitude, longitude: other.longitude }
        );
        return {
          relation: rel,
          other,
          label,
          color: meta.color,
          directDistanceM,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
  }, [poi, poiById, relations]);

  const nearbyPois = useMemo(() => {
    if (!poi) return [];
    return allPois
      .filter((other) => other.id !== poi.id)
      .map((other) => ({
        other,
        distanceM: haversineDistanceM(
          { latitude: poi.latitude, longitude: poi.longitude },
          { latitude: other.latitude, longitude: other.longitude }
        ),
      }))
      .sort((a, b) => a.distanceM - b.distanceM)
      .slice(0, 6);
  }, [allPois, poi]);

  const weatherMatch = useMemo(() => {
    if (!poi || !liveReading) return null;
    return evaluatePoiWeatherMatch(poi.weather_profile, liveReading.windDir, liveReading.windKn);
  }, [liveReading, poi]);

  const completeness = useMemo(() => {
    if (!poi) return null;
    return computePoiCompleteness(poi, linkedItems.length, Math.max(0, allPois.length - 1));
  }, [allPois.length, linkedItems.length, poi]);

  if (loading && !poi) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color="#0066cc" accessibilityLabel="Caricamento scheda" />
      </View>
    );
  }

  if (!poi) {
    return (
      <View style={styles.centered}>
        <Text style={styles.emptyTitle}>Punto di interesse non trovato</Text>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Text style={styles.backBtnText}>Torna indietro</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const statusMeta = POI_STATUS_META[poi.status];
  const hasSeasonality =
    (poi.seasonality.best_months?.length ?? 0) > 0 ||
    (poi.seasonality.avoid_months?.length ?? 0) > 0 ||
    Boolean(poi.seasonality.crowd_level) ||
    Boolean(poi.seasonality.notes);
  const hasWeather =
    (poi.weather_profile.sheltered_from?.length ?? 0) > 0 ||
    (poi.weather_profile.exposed_to?.length ?? 0) > 0 ||
    Boolean(poi.weather_profile.ideal_conditions) ||
    Boolean(poi.weather_profile.warnings);
  const hasTerrain = poi.terrain_types.length > 0 || poi.terrain_notes.length > 0;
  const hasServiceDetails =
    Boolean(poi.opening_hours) ||
    Boolean(poi.price_info) ||
    poi.booking_required === true ||
    Boolean(poi.contact_info) ||
    Boolean(poi.accessibility_info);

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.content}>
      {poi.images_urls[0] ? (
        <Image source={{ uri: poi.images_urls[0] }} style={styles.heroImage} />
      ) : null}

      {/* Intestazione */}
      <View style={styles.card}>
        <View style={styles.headerRow}>
          <View style={styles.headerTitleBox}>
            <Text style={styles.title}>{poi.name}</Text>
            <Text style={styles.categoryText}>
              {CATEGORY_ICONS[poi.category]} {CATEGORY_NAMES[poi.category]}
            </Text>
          </View>
          {poi.status !== 'published' ? (
            <View style={[styles.statusBadge, { backgroundColor: statusMeta.bg }]}>
              <Text style={[styles.statusBadgeText, { color: statusMeta.color }]}>
                {statusMeta.label}
              </Text>
            </View>
          ) : null}
        </View>

        <IdentityBadges identities={poi.identities} />

        <View style={styles.metaStrip}>
          <View style={styles.metaPill}>
            <MaterialIcons name="place" size={14} color="#475569" />
            <Text style={styles.metaPillText}>
              {poi.latitude.toFixed(5)}° N, {poi.longitude.toFixed(5)}° E
            </Text>
          </View>
          {poi.elevation_m !== null && poi.elevation_m !== undefined ? (
            <View style={styles.metaPill}>
              <MaterialIcons name="terrain" size={14} color="#475569" />
              <Text style={styles.metaPillText}>
                {poi.elevation_m >= 0
                  ? `Quota ${Math.round(poi.elevation_m)} m`
                  : `Profondità ${Math.abs(Math.round(poi.elevation_m))} m`}
              </Text>
            </View>
          ) : null}
          {poi.area_m2 ? (
            <View style={styles.metaPill}>
              <MaterialIcons name="crop-square" size={14} color="#2e7d32" />
              <Text style={styles.metaPillText}>Area {formatAreaM2(poi.area_m2)}</Text>
            </View>
          ) : null}
        </View>

        {poi.description ? <Text style={styles.bodyText}>{poi.description}</Text> : null}

        {isEditor ? (
          <View style={styles.editorRow}>
            {completeness ? <PoiCompletenessBar completeness={completeness} compact /> : null}
            <TouchableOpacity
              style={styles.editButton}
              onPress={() => navigation.navigate('PoiEditor', { poiId: poi.id })}
              accessibilityRole="button"
            >
              <MaterialIcons name="edit-location-alt" size={18} color="#ffffff" />
              <Text style={styles.editButtonText}>Modifica scheda in Gestisci POI</Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </View>

      {/* Semaforo meteo dal vivo (Occhio Unico x profilo vento POI) */}
      {weatherMatch ? (
        <View
          style={[
            styles.liveWeatherBanner,
            weatherMatch.status === 'sheltered'
              ? styles.liveBannerGood
              : weatherMatch.status === 'exposed'
                ? styles.liveBannerWarn
                : styles.liveBannerNeutral,
          ]}
        >
          <MaterialIcons
            name={
              weatherMatch.status === 'sheltered'
                ? 'verified'
                : weatherMatch.status === 'exposed'
                  ? 'warning-amber'
                  : 'air'
            }
            size={22}
            color={
              weatherMatch.status === 'sheltered'
                ? '#166534'
                : weatherMatch.status === 'exposed'
                  ? '#9a3412'
                  : '#1e3a8a'
            }
          />
          <View style={styles.liveWeatherText}>
            <Text style={styles.liveWeatherTitle}>{weatherMatch.headline}</Text>
            <Text style={styles.liveWeatherDetail}>{weatherMatch.detail}</Text>
          </View>
        </View>
      ) : null}

      {/* Storia */}
      {poi.history ? (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Storia</Text>
          <Text style={styles.bodyText}>{poi.history}</Text>
        </View>
      ) : null}

      {/* Curiosità */}
      {poi.curiosities ? (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Curiosità</Text>
          <Text style={styles.bodyText}>{poi.curiosities}</Text>
        </View>
      ) : null}

      {/* Tipo di terreno */}
      {hasTerrain ? (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Tipo di terreno e fondale</Text>
          {poi.terrain_types.length > 0 ? (
            <View style={styles.tagRow}>
              {poi.terrain_types.map((slug) => (
                <View key={slug} style={styles.terrainChip}>
                  <Text style={styles.terrainChipText}>
                    {TERRAIN_LABEL_BY_SLUG[slug] ?? slug}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
          {poi.terrain_notes ? <Text style={styles.bodyText}>{poi.terrain_notes}</Text> : null}
        </View>
      ) : null}

      {/* Meteo e venti */}
      {hasWeather ? (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Meteo ed esposizione ai venti</Text>
          {(poi.weather_profile.sheltered_from?.length ?? 0) > 0 ? (
            <View style={styles.windBlock}>
              <Text style={styles.subLabel}>Riparato da</Text>
              <View style={styles.tagRow}>
                {poi.weather_profile.sheltered_from!.map((code) => (
                  <View key={`sh-${code}`} style={[styles.windChip, styles.windSheltered]}>
                    <Text style={styles.windShelteredText}>
                      {WIND_NAME_BY_CODE[code]} ({code})
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          {(poi.weather_profile.exposed_to?.length ?? 0) > 0 ? (
            <View style={styles.windBlock}>
              <Text style={styles.subLabel}>Esposto a</Text>
              <View style={styles.tagRow}>
                {poi.weather_profile.exposed_to!.map((code) => (
                  <View key={`ex-${code}`} style={[styles.windChip, styles.windExposed]}>
                    <Text style={styles.windExposedText}>
                      {WIND_NAME_BY_CODE[code]} ({code})
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          {poi.weather_profile.ideal_conditions ? (
            <Text style={styles.bodyText}>
              <Text style={styles.boldLabel}>Condizioni ideali: </Text>
              {poi.weather_profile.ideal_conditions}
            </Text>
          ) : null}
          {poi.weather_profile.warnings ? (
            <Text style={styles.warningText}>
              <Text style={styles.boldLabel}>Attenzione: </Text>
              {poi.weather_profile.warnings}
            </Text>
          ) : null}
        </View>
      ) : null}

      {/* Stagionalità */}
      {hasSeasonality ? (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Stagionalità</Text>
          <View style={styles.monthsGrid}>
            {MONTH_SHORT_LABELS.map((label, index) => {
              const month = index + 1;
              const best = poi.seasonality.best_months?.includes(month);
              const avoid = poi.seasonality.avoid_months?.includes(month);
              return (
                <View
                  key={label}
                  style={[
                    styles.monthCell,
                    best ? styles.monthBest : null,
                    avoid ? styles.monthAvoid : null,
                  ]}
                >
                  <Text
                    style={[
                      styles.monthText,
                      best ? styles.monthBestText : null,
                      avoid ? styles.monthAvoidText : null,
                    ]}
                  >
                    {label}
                  </Text>
                </View>
              );
            })}
          </View>
          {poi.seasonality.crowd_level ? (
            <Text style={styles.bodyText}>
              <Text style={styles.boldLabel}>Affluenza: </Text>
              {poi.seasonality.crowd_level}
            </Text>
          ) : null}
          {poi.seasonality.notes ? <Text style={styles.bodyText}>{poi.seasonality.notes}</Text> : null}
        </View>
      ) : null}

      {/* Consigli e note pratiche */}
      {poi.tips || hasServiceDetails ? (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Consigli e informazioni pratiche</Text>
          {poi.tips ? <Text style={styles.bodyText}>{poi.tips}</Text> : null}
          {poi.accessibility_info ? (
            <Text style={styles.infoLine}>
              <Text style={styles.boldLabel}>Accessibilità: </Text>
              {poi.accessibility_info}
            </Text>
          ) : null}
          {poi.opening_hours ? (
            <Text style={styles.infoLine}>
              <Text style={styles.boldLabel}>Orari: </Text>
              {poi.opening_hours}
            </Text>
          ) : null}
          {poi.price_info ? (
            <Text style={styles.infoLine}>
              <Text style={styles.boldLabel}>Prezzi: </Text>
              {poi.price_info}
            </Text>
          ) : null}
          {poi.booking_required ? (
            <Text style={styles.infoLine}>
              <Text style={styles.boldLabel}>Prenotazione: </Text>
              Consigliata o obbligatoria
            </Text>
          ) : null}
          {poi.contact_info ? (
            <Text style={styles.infoLine}>
              <Text style={styles.boldLabel}>Contatti: </Text>
              {poi.contact_info}
            </Text>
          ) : null}
        </View>
      ) : null}

      {/* Percorsi e luoghi collegati */}
      {linkedItems.length > 0 ? (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Percorsi e luoghi collegati ({linkedItems.length})</Text>
          <View style={styles.listGap}>
            {linkedItems.map(({ relation, other, label, color, directDistanceM }) => {
              const diffMeta = relation.difficulty ? DIFFICULTY_META[relation.difficulty] : null;
              return (
                <TouchableOpacity
                  key={relation.id}
                  style={styles.relationCard}
                  onPress={() =>
                    navigation.navigate('PoiDetail', { poiId: other.id, initialPoi: other })
                  }
                  accessibilityRole="button"
                >
                  <View style={styles.relationHeader}>
                    <View style={[styles.relationBadge, { backgroundColor: `${color}1a` }]}>
                      <Text style={[styles.relationBadgeText, { color }]}>{label}</Text>
                    </View>
                    {diffMeta ? (
                      <View style={[styles.diffBadge, { backgroundColor: diffMeta.bg }]}>
                        <Text style={[styles.diffBadgeText, { color: diffMeta.color }]}>
                          {diffMeta.label}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.relationTarget}>
                    {CATEGORY_ICONS[other.category]} {other.name}
                  </Text>
                  <View style={styles.relationMetrics}>
                    {relation.distance_m != null ? (
                      <Text style={styles.metricText}>
                        Percorso: {formatDistanceM(relation.distance_m)}
                      </Text>
                    ) : (
                      <Text style={styles.metricText}>
                        Linea d’aria: {formatDistanceM(directDistanceM)}
                      </Text>
                    )}
                    {relation.duration_min != null ? (
                      <Text style={styles.metricText}>Tempo: {relation.duration_min} min</Text>
                    ) : null}
                    {relation.elevation_gain_m != null ? (
                      <Text style={styles.metricText}>Dislivello: +{relation.elevation_gain_m} m</Text>
                    ) : null}
                  </View>
                  {relation.notes ? <Text style={styles.relationNotes}>{relation.notes}</Text> : null}
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      ) : null}

      {/* Distanze automatiche dagli altri POI */}
      {nearbyPois.length > 0 ? (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Distanze dagli altri luoghi</Text>
          <Text style={styles.mutedHint}>
            Calcolate in linea d’aria dalle coordinate GPS dei luoghi pubblicati.
          </Text>
          <View style={styles.listGap}>
            {nearbyPois.map(({ other, distanceM }) => (
              <TouchableOpacity
                key={other.id}
                style={styles.nearbyRow}
                onPress={() =>
                  navigation.navigate('PoiDetail', { poiId: other.id, initialPoi: other })
                }
                accessibilityRole="button"
              >
                <Text style={styles.nearbyName}>
                  {CATEGORY_ICONS[other.category]} {other.name}
                </Text>
                <Text style={styles.nearbyDist}>{formatDistanceM(distanceM)}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: '#f3f5f8',
  },
  content: {
    padding: 12,
    paddingBottom: 36,
    maxWidth: 820,
    width: '100%',
    alignSelf: 'center',
    gap: 12,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1f2937',
    marginBottom: 12,
  },
  backBtn: {
    backgroundColor: '#0066cc',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
  },
  backBtnText: {
    color: '#ffffff',
    fontWeight: '700',
  },
  heroImage: {
    width: '100%',
    height: 220,
    borderRadius: 12,
  },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    padding: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 2,
    gap: 8,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  headerTitleBox: {
    flex: 1,
  },
  title: {
    fontSize: 21,
    fontWeight: '800',
    color: '#0f172a',
  },
  categoryText: {
    fontSize: 14,
    color: '#475569',
    marginTop: 2,
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 99,
  },
  statusBadgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  metaStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  metaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#f1f5f9',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  metaPillText: {
    fontSize: 12,
    color: '#334155',
    fontWeight: '600',
  },
  editorRow: {
    marginTop: 6,
    gap: 8,
  },
  editButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#0066cc',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 10,
  },
  editButtonText: {
    color: '#ffffff',
    fontWeight: '700',
    fontSize: 14,
  },
  liveWeatherBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  liveBannerGood: {
    backgroundColor: '#ecfdf5',
    borderColor: '#86efac',
  },
  liveBannerWarn: {
    backgroundColor: '#fff7ed',
    borderColor: '#fdba74',
  },
  liveBannerNeutral: {
    backgroundColor: '#eff6ff',
    borderColor: '#bfdbfe',
  },
  liveWeatherText: {
    flex: 1,
  },
  liveWeatherTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0f172a',
  },
  liveWeatherDetail: {
    fontSize: 13,
    color: '#334155',
    marginTop: 2,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0f172a',
  },
  subLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
    marginBottom: 4,
  },
  bodyText: {
    fontSize: 14,
    lineHeight: 21,
    color: '#334155',
  },
  infoLine: {
    fontSize: 14,
    lineHeight: 20,
    color: '#334155',
  },
  warningText: {
    fontSize: 14,
    lineHeight: 20,
    color: '#9a3412',
    backgroundColor: '#fff7ed',
    padding: 8,
    borderRadius: 8,
  },
  boldLabel: {
    fontWeight: '700',
    color: '#0f172a',
  },
  tagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  terrainChip: {
    backgroundColor: '#f1f5f9',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 99,
  },
  terrainChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
  },
  windBlock: {
    marginBottom: 4,
  },
  windChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 99,
  },
  windSheltered: {
    backgroundColor: '#dcfce7',
  },
  windShelteredText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#166534',
  },
  windExposed: {
    backgroundColor: '#ffedd5',
  },
  windExposedText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#9a3412',
  },
  monthsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  monthCell: {
    width: 48,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#f1f5f9',
    alignItems: 'center',
  },
  monthBest: {
    backgroundColor: '#dcfce7',
    borderWidth: 1,
    borderColor: '#86efac',
  },
  monthAvoid: {
    backgroundColor: '#fee2e2',
    borderWidth: 1,
    borderColor: '#fca5a5',
  },
  monthText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#64748b',
  },
  monthBestText: {
    color: '#166534',
  },
  monthAvoidText: {
    color: '#991b1b',
  },
  listGap: {
    gap: 8,
  },
  relationCard: {
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 10,
    padding: 10,
    gap: 4,
  },
  relationHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  relationBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 99,
  },
  relationBadgeText: {
    fontSize: 11,
    fontWeight: '800',
  },
  diffBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 99,
  },
  diffBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  relationTarget: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0f172a',
  },
  relationMetrics: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  metricText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#475569',
  },
  relationNotes: {
    fontSize: 13,
    color: '#475569',
    marginTop: 2,
  },
  mutedHint: {
    fontSize: 12,
    color: '#64748b',
  },
  nearbyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    paddingHorizontal: 10,
    backgroundColor: '#f8fafc',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  nearbyName: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1e293b',
    flex: 1,
    marginRight: 8,
  },
  nearbyDist: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0066cc',
  },
});
