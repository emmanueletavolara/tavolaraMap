import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { NavigationProp, useFocusEffect, useNavigation } from '@react-navigation/native';
import V2ScenarioSimulator from '../components/V2ScenarioSimulator';
import { isSupabaseConfigured, isV2Channel } from '../config/env';
import { CATEGORY_ICONS, CATEGORY_NAMES } from '../constants/categories';
import {
  evaluatePoiWeatherMatch,
  TERRAIN_LABEL_BY_SLUG,
  WIND_NAME_BY_CODE,
} from '../constants/poiRich';
import {
  MACRO_ZONE_META,
  MACRO_ZONE_ORDER,
  RECURRENCE_META,
  RECURRENCE_ORDER,
  SCENARIO_BLOCK_LABELS,
} from '../constants/scenarios';
import { useAuth } from '../contexts/AuthContext';
import { useScenario } from '../contexts/ScenarioContext';
import { loadAisSnapshot } from '../data/ais';
import { loadOcchio, OcchioSnapshot, seaLabel, skyLabel, windCardinal } from '../data/occhio';
import { checkIsPoiEditor, loadPois } from '../data/pois';
import { loadPastMemories } from '../data/scenarios';
import { AisSnapshot } from '../types/ais';
import { MainTabParamList, RootStackParamList } from '../types/navigation';
import { POI, WindDirection } from '../types/poi';
import { PastMemory } from '../types/scenario';
import { computeAstronomy, formatRomeTime } from '../utils/astronomy';
import {
  buildSeasonalInvite,
  evaluateCrossingVerdict,
  getTavolaraAtmosphere,
} from '../utils/atmosphere';
import { formatDistanceM, haversineDistanceM } from '../utils/geometry';

const SPALMATORE_COORD = { latitude: 40.89398, longitude: 9.68316 };
const QUICK_ANSWER_STORAGE_KEY = '@tavolaramap/progressive_answers_v1';

const QUICK_ANSWERS_BY_ZONE = {
  far: ['Maggio - Giugno', 'Luglio - Agosto', 'Settembre - Ottobre', 'Weekend invernale'],
  sardinia: ['Da solo', 'In coppia', 'In famiglia', 'Con amici'],
  island: ['Mezza giornata', 'Tutta la giornata', 'Fino al tramonto', 'In barca'],
} as const;

export default function TavolaraHomeScreen() {
  const navigation = useNavigation<NavigationProp<RootStackParamList & MainTabParamList>>();
  const { user } = useAuth();
  const {
    macroZone,
    recurrence,
    isSimulating,
    activeFlow,
    setManualZone,
    setUserRecurrence,
  } = useScenario();

  const [loading, setLoading] = useState(true);
  const [isEditor, setIsEditor] = useState(false);
  const [pois, setPois] = useState<POI[]>([]);
  const [memories, setMemories] = useState<PastMemory[]>([]);
  const [occhio, setOcchio] = useState<OcchioSnapshot | null>(null);
  const [ais, setAis] = useState<AisSnapshot | null>(null);
  const [quickAnswers, setQuickAnswers] = useState<Record<string, string>>({});

  const refresh = useCallback(async () => {
    const editorAllowed = user ? await checkIsPoiEditor() : false;
    setIsEditor(editorAllowed);

    const [poisRes, memRes, occhioRes, aisRes, storedAnswers] = await Promise.all([
      loadPois({ includeDrafts: isV2Channel }),
      loadPastMemories(user?.id),
      loadOcchio().catch(() => ({ snapshot: null, history: [] })),
      loadAisSnapshot(45).catch(() => null),
      AsyncStorage.getItem(QUICK_ANSWER_STORAGE_KEY).catch(() => null),
    ]);

    setPois(poisRes.pois);
    setMemories(memRes.memories);
    setOcchio(occhioRes.snapshot);
    setAis(aisRes);
    if (storedAnswers) {
      try {
        const parsed = JSON.parse(storedAnswers) as Record<string, string>;
        if (parsed && typeof parsed === 'object') {
          setQuickAnswers(parsed);
        }
      } catch {
        // Ignora formato non valido.
      }
    }
    setLoading(false);
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh])
  );

  const astro = useMemo(() => computeAstronomy(new Date()), []);
  const atmosphere = useMemo(
    () => getTavolaraAtmosphere(astro, recurrence),
    [astro, recurrence]
  );
  const crossing = useMemo(() => evaluateCrossingVerdict(occhio), [occhio]);
  const seasonalInvite = useMemo(
    () => buildSeasonalInvite(astro.date, occhio),
    [astro.date, occhio]
  );

  const liveWindDir = occhio?.state.wind_dir_deg ?? null;
  const liveWindKn = occhio?.state.wind_speed_kn ?? null;
  const liveWindCard = windCardinal(liveWindDir) as WindDirection | '';
  const liveWindName = liveWindCard ? WIND_NAME_BY_CODE[liveWindCard] ?? liveWindCard : '';

  const rankedPois = useMemo(() => {
    return pois
      .map((poi) => {
        const weatherMatch = evaluatePoiWeatherMatch(poi.weather_profile, liveWindDir, liveWindKn);
        const distanceFromSpalmatoreM = haversineDistanceM(SPALMATORE_COORD, {
          latitude: poi.latitude,
          longitude: poi.longitude,
        });
        return {
          poi,
          weatherMatch,
          distanceFromSpalmatoreM,
        };
      })
      .sort((a, b) => {
        if (macroZone === 'sardinia') {
          const score = (s?: string) => (s === 'sheltered' ? 0 : s === 'neutral' ? 1 : s === 'exposed' ? 3 : 2);
          const diff = score(a.weatherMatch?.status) - score(b.weatherMatch?.status);
          if (diff !== 0) return diff;
        }
        if (macroZone === 'island') {
          return a.distanceFromSpalmatoreM - b.distanceFromSpalmatoreM;
        }
        const aNarrative = (a.poi.history ? 1 : 0) + (a.poi.curiosities ? 1 : 0);
        const bNarrative = (b.poi.history ? 1 : 0) + (b.poi.curiosities ? 1 : 0);
        if (bNarrative !== aNarrative) return bNarrative - aNarrative;
        return a.poi.name.localeCompare(b.poi.name, 'it');
      });
  }, [liveWindDir, liveWindKn, macroZone, pois]);

  const shelteredPois = useMemo(
    () => rankedPois.filter((item) => item.weatherMatch?.status === 'sheltered'),
    [rankedPois]
  );

  const visiblePlanets = useMemo(
    () => astro.planets.filter((p) => p.visibleNow),
    [astro.planets]
  );

  const answerKey = `${macroZone}:${recurrence}`;
  const selectedQuickAnswer = quickAnswers[answerKey] ?? '';

  const handleSelectQuickAnswer = (value: string) => {
    const next = { ...quickAnswers, [answerKey]: value };
    setQuickAnswers(next);
    void AsyncStorage.setItem(QUICK_ANSWER_STORAGE_KEY, JSON.stringify(next)).catch(() => {
      // Ignora errori storage locale.
    });
  };

  const romeClock = formatRomeTime(astro.date);
  const sunsetTime = formatRomeTime(astro.solarTimes.sunset);
  const sunriseTime = formatRomeTime(astro.solarTimes.sunrise);
  const tempText =
    occhio?.state.temperature_c != null
      ? `${Math.round(occhio.state.temperature_c)}°C`
      : null;

  return (
    <ScrollView
      style={[styles.page, { backgroundColor: atmosphere.pageBg }]}
      contentContainerStyle={styles.content}
    >
      {/* Solo in V2: Simulatore di scenario */}
      {isV2Channel ? (
        <V2ScenarioSimulator
          canPersistToDb={isEditor && isSupabaseConfigured}
          onOpenMemoryMap={() => navigation.navigate('MemoryMap')}
        />
      ) : null}

      {/* HERO ATMOSFERICO ADATTIVO */}
      <View
        style={[
          styles.heroCard,
          { backgroundColor: atmosphere.heroBg, borderColor: atmosphere.heroBorder },
        ]}
      >
        <View style={styles.heroTopRow}>
          <View style={styles.atmosphereBadge}>
            <MaterialIcons
              name={
                atmosphere.period === 'night'
                  ? 'nights-stay'
                  : atmosphere.period === 'sunset' || atmosphere.period === 'dawn'
                    ? 'wb-twilight'
                    : 'wb-sunny'
              }
              size={15}
              color={atmosphere.heroMuted}
            />
            <Text style={[styles.atmosphereBadgeText, { color: atmosphere.heroMuted }]}>
              {atmosphere.periodLabel} · {romeClock}
            </Text>
          </View>
          {tempText ? (
            <Text style={[styles.liveTemp, { color: atmosphere.heroText }]}>
              {tempText} · {seaLabel(occhio?.state.sea_state)}
            </Text>
          ) : null}
        </View>

        <Text style={[styles.heroHeadline, { color: atmosphere.heroText }]}>
          {activeFlow.headline}
        </Text>
        <Text style={[styles.heroSubtitle, { color: atmosphere.heroMuted }]}>
          {activeFlow.subtitle}
        </Text>

        {/* Due domande leggere, senza muri */}
        <View style={styles.selectorGroup}>
          <Text style={[styles.selectorLabel, { color: atmosphere.heroMuted }]}>
            Dove ti trovi{isSimulating ? ' (simulazione V2)' : ''}
          </Text>
          <View style={styles.pillRow}>
            {MACRO_ZONE_ORDER.map((zone) => {
              const active = macroZone === zone;
              const label =
                zone === 'far'
                  ? 'Lontano'
                  : zone === 'sardinia'
                    ? 'In prossimità'
                    : 'Sull’isola';
              return (
                <TouchableOpacity
                  key={zone}
                  style={[styles.heroPill, active ? styles.heroPillActive : null]}
                  onPress={() => setManualZone(zone)}
                  accessibilityRole="button"
                >
                  <Text
                    style={[styles.heroPillText, active ? styles.heroPillTextActive : null]}
                  >
                    {label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={[styles.selectorLabel, { color: atmosphere.heroMuted }]}>
            La tua storia con Tavolara
          </Text>
          <View style={styles.pillRow}>
            {RECURRENCE_ORDER.map((rec) => {
              const active = recurrence === rec;
              return (
                <TouchableOpacity
                  key={rec}
                  style={[styles.heroPill, active ? styles.heroPillActive : null]}
                  onPress={() => setUserRecurrence(rec)}
                  accessibilityRole="button"
                >
                  <Text
                    style={[styles.heroPillText, active ? styles.heroPillTextActive : null]}
                  >
                    {RECURRENCE_META[rec].shortLabel}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </View>

      {/* ESPERIENZA 1: LONTANO DALLA SARDEGNA */}
      {macroZone === 'far' ? (
        <>
          <View style={styles.dualGrid}>
            <TouchableOpacity
              style={[styles.portalCard, styles.portal3D]}
              onPress={() => navigation.navigate('Scene')}
              accessibilityRole="button"
            >
              <MaterialIcons name="terrain" size={26} color="#ffffff" />
              <Text style={styles.portalTitle}>Sorvola Tavolara in 3D</Text>
              <Text style={styles.portalSub}>
                {atmosphere.period === 'night'
                  ? `${astro.moon.emoji} ${astro.moon.phaseName} e cielo stellato live`
                  : `Luce reale sull’isola · Tramonto ${sunsetTime}`}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.portalCard, styles.portalWebcam]}
              onPress={() => navigation.navigate('WebcamLive')}
              accessibilityRole="button"
            >
              <MaterialIcons name="videocam" size={26} color="#ffffff" />
              <Text style={styles.portalTitle}>Il mare adesso</Text>
              <Text style={styles.portalSub}>
                Webcam Live AMP su Cala Tramontana ·{' '}
                {occhio ? skyLabel(occhio.state.sky_class) : 'in diretta'}
              </Text>
            </TouchableOpacity>
          </View>

          <View
            style={[
              styles.card,
              { backgroundColor: atmosphere.cardBg, borderColor: atmosphere.cardBorder },
            ]}
          >
            <View style={styles.cardTagRow}>
              <View style={[styles.tagPill, { backgroundColor: atmosphere.accentSoft }]}>
                <Text style={[styles.tagPillText, { color: atmosphere.accent }]}>
                  {seasonalInvite.badge}
                </Text>
              </View>
            </View>
            <Text style={styles.cardTitle}>{seasonalInvite.title}</Text>
            <Text style={styles.cardBody}>{seasonalInvite.body}</Text>
            <View style={styles.inlineActions}>
              <TouchableOpacity
                style={styles.outlineBtn}
                onPress={() => navigation.navigate('Weather')}
              >
                <Text style={styles.outlineBtnText}>Meteo e cielo di Tavolara</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.outlineBtn}
                onPress={() => navigation.navigate('Map')}
              >
                <Text style={styles.outlineBtnText}>Esplora la mappa</Text>
              </TouchableOpacity>
            </View>
          </View>
        </>
      ) : null}

      {/* ESPERIENZA 2: IN PROSSIMITÀ (SARDEGNA / COSTA NORD) */}
      {macroZone === 'sardinia' ? (
        <>
          <View style={[styles.verdictCard, { backgroundColor: crossing.bg }]}>
            <View style={styles.verdictHeader}>
              <MaterialIcons
                name={
                  crossing.level === 'go'
                    ? 'verified'
                    : crossing.level === 'hold'
                      ? 'warning-amber'
                      : 'directions-boat'
                }
                size={24}
                color={crossing.color}
              />
              <Text style={[styles.verdictTitle, { color: crossing.color }]}>
                {crossing.title}
              </Text>
            </View>
            <Text style={styles.verdictBody}>{crossing.subtitle}</Text>
            <View style={styles.metricsPills}>
              <View style={styles.metricPill}>
                <Text style={styles.metricPillText}>💨 {crossing.windSummary}</Text>
              </View>
              <View style={styles.metricPill}>
                <Text style={styles.metricPillText}>🌊 {crossing.seaSummary}</Text>
              </View>
              <View style={styles.metricPill}>
                <Text style={styles.metricPillText}>🌅 Tramonto {sunsetTime}</Text>
              </View>
            </View>
            <View style={styles.inlineActions}>
              <TouchableOpacity
                style={styles.webcamActionBtn}
                onPress={() => navigation.navigate('WebcamLive')}
              >
                <MaterialIcons name="videocam" size={18} color="#ffffff" />
                <Text style={styles.solidBtnText}>Guarda Cala Tramontana</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.outlineBtn}
                onPress={() => navigation.navigate('Weather')}
              >
                <Text style={styles.outlineBtnText}>Dettaglio meteo</Text>
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Traghetti Porto San Paolo - Tavolara (AIS)</Text>
            <Text style={styles.cardBody}>
              {ais && ais.vessels.length > 0
                ? `In questo momento rilevate ${ais.vessels.length} imbarcazioni AIS nel raggio di Tavolara (${ais.vessels.filter((v) => v.is_line_ferry).length} traghetti di linea).`
                : `Imbarco da Porto San Paolo verso lo Spalmatore di Terra (4,3 km, ~20 min). Flotta monitorata: ${(ais?.fleet ?? []).map((f) => f.name).join(', ') || "L'Invincibile, Il Falcone, Il Sir Lawrence, L'Onda II"}.`}
            </Text>
            <View style={styles.inlineActions}>
              <TouchableOpacity
                style={styles.outlineBtn}
                onPress={() => navigation.navigate('Map')}
              >
                <Text style={styles.outlineBtnText}>Apri Mappa AIS</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.outlineBtn}
                onPress={() => navigation.navigate('Scene')}
              >
                <Text style={styles.outlineBtnText}>Vedi barche in 3D</Text>
              </TouchableOpacity>
            </View>
            {shelteredPois.length > 0 ? (
              <View style={styles.shelteredBox}>
                <Text style={styles.shelteredTitle}>
                  Riparati dal {liveWindName || 'vento di oggi'}:
                </Text>
                <View style={styles.inlineActions}>
                  {shelteredPois.slice(0, 3).map(({ poi }) => (
                    <TouchableOpacity
                      key={poi.id}
                      style={styles.shelteredChip}
                      onPress={() =>
                        navigation.navigate('PoiDetail', { poiId: poi.id, initialPoi: poi })
                      }
                    >
                      <Text style={styles.shelteredChipText}>
                        ✓ {poi.name}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            ) : null}
          </View>
        </>
      ) : null}

      {/* ESPERIENZA 3: SULL'ISOLA */}
      {macroZone === 'island' ? (
        <>
          <View style={styles.islandCompassCard}>
            <View style={styles.compassRow}>
              <View style={styles.compassItem}>
                <Text style={styles.compassLabel}>Vento ora</Text>
                <Text style={styles.compassValue}>{crossing.windSummary}</Text>
              </View>
              <View style={styles.compassItem}>
                <Text style={styles.compassLabel}>Mare</Text>
                <Text style={styles.compassValue}>{seaLabel(occhio?.state.sea_state)}</Text>
              </View>
              <View style={styles.compassItem}>
                <Text style={styles.compassLabel}>Tramonto</Text>
                <Text style={styles.compassValue}>{sunsetTime}</Text>
              </View>
            </View>
            <View style={styles.inlineActions}>
              <TouchableOpacity
                style={styles.solidPrimaryBtn}
                onPress={() => navigation.navigate('Map')}
              >
                <MaterialIcons name="my-location" size={18} color="#ffffff" />
                <Text style={styles.solidBtnText}>Apri Mappa GPS</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.webcamActionBtn}
                onPress={() => navigation.navigate('WebcamLive')}
              >
                <MaterialIcons name="videocam" size={18} color="#ffffff" />
                <Text style={styles.solidBtnText}>Webcam Live</Text>
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Bussola AMP e rientro</Text>
            <Text style={styles.cardBody}>
              Sei dentro l’Area Marina Protetta di Tavolara: resta sui sentieri tracciati, rispetta
              le zone a tutela integrale e l’area militare a nord-est, e tieni d’occhio l’orario
              dell’ultimo traghetto di rientro (luce fino alle {sunsetTime}).
            </Text>
          </View>
        </>
      ) : null}

      {/* BLOCCO SPECIALE RICORDI PASSATI (presente in tutte e 3 le macro-zone quando selezionato) */}
      {recurrence === 'past_memories' ? (
        <View style={styles.memoriesCard}>
          <View style={styles.memoriesHeader}>
            <MaterialIcons name="photo-album" size={22} color="#9a3412" />
            <Text style={styles.memoriesTitle}>
              Mappa dei tuoi ricordi di Tavolara ({memories.length})
            </Text>
          </View>
          <Text style={styles.memoriesBody}>
            {memories.length > 0
              ? `Hai già ricostruito ${memories.length} tappe sulla mappa di Tavolara. Aggiungi altre vecchie foto o confronta i luoghi dei tuoi ricordi con l'isola di oggi.`
              : 'Segna sulla mappa le spiagge, i sentieri o gli scogli delle tue vecchie foto: l’app ti aiuta a ritrovare i punti esatti e a confrontarli con la Tavolara di oggi.'}
          </Text>
          <TouchableOpacity
            style={styles.memoriesBtn}
            onPress={() => navigation.navigate('MemoryMap')}
            accessibilityRole="button"
          >
            <MaterialIcons name="add-location-alt" size={18} color="#ffffff" />
            <Text style={styles.solidBtnText}>
              {memories.length > 0 ? 'Apri la mia mappa ricordi' : 'Inizia la mappa dei miei ricordi'}
            </Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {/* CIELO NOTTURNO LIVE (se crepuscolo/notte) */}
      {atmosphere.period === 'night' || atmosphere.period === 'sunset' ? (
        <TouchableOpacity
          style={styles.nightCard}
          onPress={() => navigation.navigate('Scene')}
          accessibilityRole="button"
        >
          <View style={styles.nightTop}>
            <Text style={styles.nightTitle}>
              {astro.moon.emoji} Cielo sopra Tavolara stasera
            </Text>
            <Text style={styles.nightLink}>Apri in 3D →</Text>
          </View>
          <Text style={styles.nightBody}>
            {astro.moon.phaseName} ({Math.round(astro.moon.illumination * 100)}%)
            {visiblePlanets.length > 0
              ? ` · Pianeti visibili: ${visiblePlanets.map((p) => p.name).join(', ')}`
              : ''}
            {astro.activeShowers.length > 0
              ? ` · Stelle cadenti: ${astro.activeShowers[0].name}`
              : ''}
            {` · Alba domani alle ${sunriseTime}`}
          </Text>
        </TouchableOpacity>
      ) : null}

      {/* MICRO-DOMANDA PROGRESSIVA DEL PROFILO */}
      {activeFlow.contextual_question ? (
        <View style={styles.card}>
          <Text style={styles.microLabel}>Personalizza la tua guida (1 tocco)</Text>
          <Text style={styles.cardTitle}>{activeFlow.contextual_question}</Text>
          <View style={styles.pillRow}>
            {QUICK_ANSWERS_BY_ZONE[macroZone].map((option) => {
              const active = selectedQuickAnswer === option;
              return (
                <TouchableOpacity
                  key={option}
                  style={[styles.answerChip, active ? styles.answerChipActive : null]}
                  onPress={() => handleSelectQuickAnswer(option)}
                >
                  <Text
                    style={[styles.answerChipText, active ? styles.answerChipTextActive : null]}
                  >
                    {active ? '✓ ' : ''}
                    {option}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      ) : null}

      {/* LUOGHI IN EVIDENZA ADATTATI ALLA MACRO-POSIZIONE */}
      <View style={styles.card}>
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.cardTitle}>
            {macroZone === 'island'
              ? 'Luoghi vicini sullo Spalmatore e dintorni'
              : macroZone === 'sardinia'
                ? 'Luoghi scelti per il meteo di oggi'
                : 'Storie e luoghi da conoscere'}
          </Text>
          <TouchableOpacity onPress={() => navigation.navigate('ExploreCatalog')}>
            <Text style={styles.sectionLink}>Tutti i luoghi →</Text>
          </TouchableOpacity>
        </View>

        {loading && pois.length === 0 ? (
          <ActivityIndicator size="small" color="#0066cc" />
        ) : (
          <View style={styles.poiList}>
            {rankedPois.slice(0, 6).map(({ poi, weatherMatch, distanceFromSpalmatoreM }) => (
              <TouchableOpacity
                key={poi.id}
                style={styles.poiRow}
                onPress={() =>
                  navigation.navigate('PoiDetail', { poiId: poi.id, initialPoi: poi })
                }
                accessibilityRole="button"
              >
                <View style={styles.poiRowContent}>
                  <Text style={styles.poiRowTitle}>
                    {CATEGORY_ICONS[poi.category]} {poi.name}
                  </Text>
                  <Text style={styles.poiRowMeta}>
                    {CATEGORY_NAMES[poi.category]}
                    {macroZone === 'island'
                      ? ` · ${formatDistanceM(distanceFromSpalmatoreM)} dallo Spalmatore`
                      : poi.elevation_m != null
                        ? ` · ${Math.round(poi.elevation_m)} m`
                        : ''}
                    {poi.terrain_types.length > 0
                      ? ` · ${TERRAIN_LABEL_BY_SLUG[poi.terrain_types[0]] ?? poi.terrain_types[0]}`
                      : ''}
                  </Text>
                  {weatherMatch ? (
                    <Text
                      style={[
                        styles.poiWindNote,
                        weatherMatch.status === 'sheltered'
                          ? styles.windGood
                          : weatherMatch.status === 'exposed'
                            ? styles.windWarn
                            : null,
                      ]}
                    >
                      {weatherMatch.headline}
                    </Text>
                  ) : poi.description ? (
                    <Text style={styles.poiRowDesc} numberOfLines={2}>
                      {poi.description}
                    </Text>
                  ) : null}
                </View>
                <MaterialIcons name="chevron-right" size={20} color="#94a3b8" />
              </TouchableOpacity>
            ))}
          </View>
        )}
      </View>

      {/* Solo su V2: mostra la sequenza attiva dei blocchi della regia manuale */}
      {isV2Channel && activeFlow.priority_blocks.length > 0 ? (
        <View style={styles.v2DebugStrip}>
          <Text style={styles.v2DebugTitle}>
            Regia attiva V2 ({MACRO_ZONE_META[macroZone].shortLabel} ×{' '}
            {RECURRENCE_META[recurrence].shortLabel})
          </Text>
          <View style={styles.pillRow}>
            {activeFlow.priority_blocks.map((blockId, idx) => (
              <View key={blockId} style={styles.v2DebugChip}>
                <Text style={styles.v2DebugChipText}>
                  {idx + 1}. {SCENARIO_BLOCK_LABELS[blockId] ?? blockId}
                </Text>
              </View>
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
  },
  content: {
    padding: 12,
    paddingBottom: 36,
    maxWidth: 880,
    width: '100%',
    alignSelf: 'center',
    gap: 12,
  },
  heroCard: {
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    gap: 8,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  atmosphereBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255,255,255,0.12)',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 99,
  },
  atmosphereBadgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  liveTemp: {
    fontSize: 12,
    fontWeight: '700',
  },
  heroHeadline: {
    fontSize: 22,
    fontWeight: '800',
    lineHeight: 28,
    marginTop: 2,
  },
  heroSubtitle: {
    fontSize: 14,
    lineHeight: 20,
  },
  selectorGroup: {
    marginTop: 6,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.16)',
    gap: 6,
  },
  selectorLabel: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  pillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  heroPill: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 99,
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  heroPillActive: {
    backgroundColor: '#ffffff',
    borderColor: '#ffffff',
  },
  heroPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#ffffff',
  },
  heroPillTextActive: {
    color: '#0f172a',
  },
  dualGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  portalCard: {
    flex: 1,
    minWidth: 160,
    borderRadius: 14,
    padding: 14,
    gap: 6,
  },
  portal3D: {
    backgroundColor: '#0f4c5c',
  },
  portalWebcam: {
    backgroundColor: '#b91c1c',
  },
  portalTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#ffffff',
  },
  portalSub: {
    fontSize: 12,
    lineHeight: 17,
    color: '#f1f5f9',
  },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    gap: 8,
  },
  cardTagRow: {
    flexDirection: 'row',
  },
  tagPill: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 99,
  },
  tagPillText: {
    fontSize: 11,
    fontWeight: '800',
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0f172a',
  },
  cardBody: {
    fontSize: 14,
    lineHeight: 20,
    color: '#475569',
  },
  inlineActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 2,
  },
  outlineBtn: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: '#f8fafc',
  },
  outlineBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1e293b',
  },
  verdictCard: {
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    gap: 8,
  },
  verdictHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  verdictTitle: {
    fontSize: 16,
    fontWeight: '800',
    flex: 1,
  },
  verdictBody: {
    fontSize: 14,
    lineHeight: 20,
    color: '#334155',
  },
  metricsPills: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  metricPill: {
    backgroundColor: '#ffffff',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  metricPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1e293b',
  },
  webcamActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#c0392b',
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 10,
  },
  solidPrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#0f766e',
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 10,
  },
  solidBtnText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '700',
  },
  shelteredBox: {
    marginTop: 4,
    padding: 10,
    borderRadius: 10,
    backgroundColor: '#ecfdf5',
    borderWidth: 1,
    borderColor: '#a7f3d0',
    gap: 6,
  },
  shelteredTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#166534',
  },
  shelteredChip: {
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#86efac',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 99,
  },
  shelteredChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#166534',
  },
  islandCompassCard: {
    backgroundColor: '#ffffff',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#a7f3d0',
    gap: 10,
  },
  compassRow: {
    flexDirection: 'row',
    gap: 8,
  },
  compassItem: {
    flex: 1,
    backgroundColor: '#f0fdf4',
    padding: 10,
    borderRadius: 10,
  },
  compassLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#166534',
    textTransform: 'uppercase',
  },
  compassValue: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0f172a',
    marginTop: 2,
  },
  memoriesCard: {
    backgroundColor: '#fffbeb',
    borderWidth: 1,
    borderColor: '#fcd34d',
    borderRadius: 14,
    padding: 14,
    gap: 8,
  },
  memoriesHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  memoriesTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#78350f',
    flex: 1,
  },
  memoriesBody: {
    fontSize: 14,
    lineHeight: 20,
    color: '#713f12',
  },
  memoriesBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#9a3412',
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: 10,
    alignSelf: 'flex-start',
  },
  nightCard: {
    backgroundColor: '#0f172a',
    borderRadius: 14,
    padding: 14,
    gap: 6,
  },
  nightTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  nightTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#f8fafc',
  },
  nightLink: {
    fontSize: 12,
    fontWeight: '700',
    color: '#7dd3fc',
  },
  nightBody: {
    fontSize: 13,
    lineHeight: 19,
    color: '#cbd5e1',
  },
  microLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: '#0284c7',
    textTransform: 'uppercase',
  },
  answerChip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: '#f8fafc',
  },
  answerChipActive: {
    backgroundColor: '#0f172a',
    borderColor: '#0f172a',
  },
  answerChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
  },
  answerChipTextActive: {
    color: '#ffffff',
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionLink: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0066cc',
  },
  poiList: {
    gap: 8,
  },
  poiRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 11,
    padding: 11,
    gap: 8,
  },
  poiRowContent: {
    flex: 1,
    gap: 2,
  },
  poiRowTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0f172a',
  },
  poiRowMeta: {
    fontSize: 12,
    color: '#64748b',
    fontWeight: '600',
  },
  poiRowDesc: {
    fontSize: 13,
    color: '#475569',
    marginTop: 2,
  },
  poiWindNote: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
    marginTop: 2,
  },
  windGood: {
    color: '#166534',
  },
  windWarn: {
    color: '#9a3412',
  },
  v2DebugStrip: {
    backgroundColor: '#fff7ed',
    borderWidth: 1,
    borderColor: '#fdba74',
    borderRadius: 12,
    padding: 11,
    gap: 6,
  },
  v2DebugTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#9a3412',
  },
  v2DebugChip: {
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#fed7aa',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 99,
  },
  v2DebugChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#7c2d12',
  },
});
