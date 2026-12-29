import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { NavigationProp, RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import IdentityBadges from '../components/IdentityBadges';
import PoiAreaEditorMap from '../components/PoiAreaEditorMap';
import PoiCompletenessBar from '../components/PoiCompletenessBar';
import PoiRelationsAndVoicePanel from '../components/PoiRelationsAndVoicePanel';
import PoiRichFieldsEditor from '../components/PoiRichFieldsEditor';
import { isSupabaseConfigured } from '../config/env';
import { CATEGORY_ICONS, CATEGORY_NAMES, POI_CATEGORIES } from '../constants/categories';
import {
  DEFAULT_IDENTITIES,
  IDENTITY_COLOR_PRESETS,
  IDENTITY_KIND_LABELS,
} from '../constants/identities';
import {
  computePoiCompleteness,
  POI_STATUS_META,
  POI_STATUS_ORDER,
} from '../constants/poiRich';
import { useAuth } from '../contexts/AuthContext';
import { CadastralCollection, loadCadastralParcels } from '../data/cadastral';
import {
  checkIsPoiEditor,
  createIdentity,
  deletePoi,
  deletePoiRelation,
  deletePoiVoiceNote,
  loadIdentities,
  loadPoiRelations,
  loadPois,
  loadPoiVoiceNotes,
  savePoi,
  savePoiRelation,
  savePoiVoiceNote,
} from '../data/pois';
import { MapCoordinate, PoiEditorMode } from '../types/map';
import { RootStackParamList } from '../types/navigation';
import {
  IdentityKind,
  POI,
  POICategory,
  PoiIdentity,
  PoiRelation,
  PoiRelationInput,
  PoiSeasonality,
  PoiStatus,
  PoiVoiceNote,
  PoiVoiceNoteInput,
  PoiWeatherProfile,
} from '../types/poi';
import {
  estimatePolygonAreaM2,
  formatAreaM2,
  geometryToVertices,
  polygonCentroid,
  verticesToPolygon,
} from '../utils/geometry';
import { INITIAL_REGION } from '../utils/LocationFilter';

const IDENTITY_KINDS: IdentityKind[] = ['luogo', 'servizio', 'attivita', 'custom'];

function confirmAction(title: string, message: string): Promise<boolean> {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.confirm === 'function') {
    return Promise.resolve(window.confirm(`${title}\n\n${message}`));
  }
  return new Promise((resolve) => {
    Alert.alert(title, message, [
      { text: 'Annulla', style: 'cancel', onPress: () => resolve(false) },
      { text: 'Elimina', style: 'destructive', onPress: () => resolve(true) },
    ]);
  });
}

export default function PoiEditorScreen() {
  const navigation = useNavigation<NavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, 'PoiEditor'>>();
  const initialPoiId = route.params?.poiId;
  const { user } = useAuth();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [isEditor, setIsEditor] = useState(false);
  const [identitiesFromDb, setIdentitiesFromDb] = useState(false);
  const [pois, setPois] = useState<POI[]>([]);
  const [identities, setIdentities] = useState<PoiIdentity[]>(DEFAULT_IDENTITIES);

  // Stato editor corrente
  const [editingId, setEditingId] = useState<string | null>(null);
  const [mode, setMode] = useState<PoiEditorMode>('point');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<POICategory>('beach');
  const [status, setStatus] = useState<PoiStatus>('draft');
  const [selectedIdentityIds, setSelectedIdentityIds] = useState<string[]>([]);
  const [point, setPoint] = useState<MapCoordinate>({
    latitude: INITIAL_REGION.latitude,
    longitude: INITIAL_REGION.longitude,
  });
  const [latText, setLatText] = useState(String(INITIAL_REGION.latitude));
  const [lonText, setLonText] = useState(String(INITIAL_REGION.longitude));
  const [elevationText, setElevationText] = useState('');
  const [vertices, setVertices] = useState<MapCoordinate[]>([]);
  const [openingHours, setOpeningHours] = useState('');
  const [priceInfo, setPriceInfo] = useState('');
  const [bookingRequired, setBookingRequired] = useState(false);
  const [contactInfo, setContactInfo] = useState('');
  const [accessibilityInfo, setAccessibilityInfo] = useState('');

  // Dimensioni ricche POI
  const [history, setHistory] = useState('');
  const [curiosities, setCuriosities] = useState('');
  const [tips, setTips] = useState('');
  const [terrainTypes, setTerrainTypes] = useState<string[]>([]);
  const [terrainNotes, setTerrainNotes] = useState('');
  const [seasonality, setSeasonality] = useState<PoiSeasonality>({});
  const [weatherProfile, setWeatherProfile] = useState<PoiWeatherProfile>({});

  // Relazioni e note vocali del POI selezionato
  const [relations, setRelations] = useState<PoiRelation[]>([]);
  const [relationsAvailable, setRelationsAvailable] = useState(true);
  const [voiceNotes, setVoiceNotes] = useState<PoiVoiceNote[]>([]);
  const [voiceNotesAvailable, setVoiceNotesAvailable] = useState(true);

  // Creazione rapida nuova identità
  const [showNewIdentityForm, setShowNewIdentityForm] = useState(false);
  const [newIdentityName, setNewIdentityName] = useState('');
  const [newIdentityKind, setNewIdentityKind] = useState<IdentityKind>('servizio');
  const [newIdentityColor, setNewIdentityColor] = useState(IDENTITY_COLOR_PRESETS[1]);
  const [creatingIdentity, setCreatingIdentity] = useState(false);

  // Catasto opzionale sul web
  const [showCadastral, setShowCadastral] = useState(false);
  const [cadastral, setCadastral] = useState<CadastralCollection | null>(null);

  // Messaggi
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  const loadPoiAuxData = useCallback(async (poiId: string | null) => {
    if (!poiId) {
      setRelations([]);
      setVoiceNotes([]);
      return;
    }
    const [relRes, notesRes] = await Promise.all([
      loadPoiRelations(poiId),
      loadPoiVoiceNotes(poiId),
    ]);
    setRelations(relRes.relations);
    setRelationsAvailable(relRes.available);
    setVoiceNotes(notesRes.notes);
    setVoiceNotesAvailable(notesRes.available);
  }, []);

  const applyPoiToForm = useCallback(
    (poi: POI, catalog: PoiIdentity[]) => {
      setEditingId(poi.id);
      setName(poi.name);
      setDescription(poi.description);
      setCategory(poi.category);
      setStatus(poi.status);
      setPoint({ latitude: poi.latitude, longitude: poi.longitude });
      setLatText(String(poi.latitude));
      setLonText(String(poi.longitude));
      setElevationText(
        poi.elevation_m !== null && poi.elevation_m !== undefined ? String(poi.elevation_m) : ''
      );
      setVertices(geometryToVertices(poi.area_geojson));
      setOpeningHours(poi.opening_hours ?? '');
      setPriceInfo(poi.price_info ?? '');
      setBookingRequired(poi.booking_required === true);
      setContactInfo(poi.contact_info ?? '');
      setAccessibilityInfo(poi.accessibility_info ?? '');
      setHistory(poi.history ?? '');
      setCuriosities(poi.curiosities ?? '');
      setTips(poi.tips ?? '');
      setTerrainTypes(poi.terrain_types ?? []);
      setTerrainNotes(poi.terrain_notes ?? '');
      setSeasonality(poi.seasonality ?? {});
      setWeatherProfile(poi.weather_profile ?? {});

      const matchedIds = poi.identities
        .map((idObj) => {
          const exact = catalog.find((item) => item.id === idObj.id || item.slug === idObj.slug);
          return exact?.id;
        })
        .filter((id): id is string => typeof id === 'string');

      setSelectedIdentityIds(
        matchedIds.length > 0 ? matchedIds : catalog[0] ? [catalog[0].id] : []
      );
      setStatusMessage('');
      setErrorMessage('');
      void loadPoiAuxData(poi.id);
    },
    [loadPoiAuxData]
  );

  const resetFormForNew = useCallback((catalog: PoiIdentity[]) => {
    setEditingId(null);
    setMode('point');
    setName('');
    setDescription('');
    setCategory('beach');
    setStatus('draft');
    setSelectedIdentityIds(catalog[0] ? [catalog[0].id] : []);
    const defaultCoord = {
      latitude: Number(INITIAL_REGION.latitude.toFixed(6)),
      longitude: Number(INITIAL_REGION.longitude.toFixed(6)),
    };
    setPoint(defaultCoord);
    setLatText(String(defaultCoord.latitude));
    setLonText(String(defaultCoord.longitude));
    setElevationText('');
    setVertices([]);
    setOpeningHours('');
    setPriceInfo('');
    setBookingRequired(false);
    setContactInfo('');
    setAccessibilityInfo('');
    setHistory('');
    setCuriosities('');
    setTips('');
    setTerrainTypes([]);
    setTerrainNotes('');
    setSeasonality({});
    setWeatherProfile({});
    setRelations([]);
    setVoiceNotes([]);
    setStatusMessage('');
    setErrorMessage('');
  }, []);

  const refreshAll = useCallback(
    async (selectId?: string | null) => {
      setLoading(true);
      const [poisResult, identitiesResult, editorAllowed] = await Promise.all([
        loadPois({ includeSamplesWhenEmpty: false, includeDrafts: true }),
        loadIdentities(),
        user ? checkIsPoiEditor() : Promise.resolve(false),
      ]);

      setPois(poisResult.pois);
      setIdentities(identitiesResult.identities);
      setIdentitiesFromDb(identitiesResult.fromDatabase);
      setIsEditor(editorAllowed);

      const targetId = selectId ?? initialPoiId ?? null;
      const targetPoi = targetId ? poisResult.pois.find((p) => p.id === targetId) : undefined;
      if (targetPoi) {
        applyPoiToForm(targetPoi, identitiesResult.identities);
      } else if (!editingId) {
        setSelectedIdentityIds((prev) =>
          prev.length > 0
            ? prev
            : identitiesResult.identities[0]
              ? [identitiesResult.identities[0].id]
              : []
        );
      }
      setLoading(false);
    },
    [applyPoiToForm, editingId, initialPoiId, user]
  );

  useEffect(() => {
    void refreshAll(initialPoiId ?? null);
    // Caricamento iniziale e cambio utente
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, initialPoiId]);

  const accentColor = useMemo(() => {
    const first = identities.find((item) => selectedIdentityIds.includes(item.id));
    return first?.color ?? '#0066cc';
  }, [identities, selectedIdentityIds]);

  const estimatedAreaM2 = useMemo(() => estimatePolygonAreaM2(vertices), [vertices]);

  const completeness = useMemo(
    () =>
      computePoiCompleteness(
        {
          latitude: point.latitude,
          longitude: point.longitude,
          history,
          curiosities,
          tips,
          terrain_types: terrainTypes,
          terrain_notes: terrainNotes,
          seasonality,
          weather_profile: weatherProfile,
        },
        relations.length,
        Math.max(0, pois.filter((p) => p.id !== editingId).length)
      ),
    [
      curiosities,
      editingId,
      history,
      point.latitude,
      point.longitude,
      pois,
      relations.length,
      seasonality,
      terrainNotes,
      terrainTypes,
      tips,
      weatherProfile,
    ]
  );

  const handleAddRelation = useCallback(async (input: PoiRelationInput) => {
    const created = await savePoiRelation(input);
    setRelations((current) => [created, ...current]);
  }, []);

  const handleDeleteRelation = useCallback(async (relationId: string) => {
    await deletePoiRelation(relationId);
    setRelations((current) => current.filter((item) => item.id !== relationId));
  }, []);

  const handleAddVoiceNote = useCallback(async (input: PoiVoiceNoteInput) => {
    const created = await savePoiVoiceNote(input);
    setVoiceNotes((current) => [created, ...current]);
  }, []);

  const handleDeleteVoiceNote = useCallback(async (noteId: string) => {
    await deletePoiVoiceNote(noteId);
    setVoiceNotes((current) => current.filter((item) => item.id !== noteId));
  }, []);

  const handleSetPoint = useCallback((coord: MapCoordinate) => {
    setPoint(coord);
    setLatText(String(coord.latitude));
    setLonText(String(coord.longitude));
  }, []);

  const handleAddVertex = useCallback((coord: MapCoordinate) => {
    setVertices((current) => [...current, coord]);
  }, []);

  const handleMoveVertex = useCallback((index: number, coord: MapCoordinate) => {
    setVertices((current) => current.map((v, i) => (i === index ? coord : v)));
  }, []);

  const handleCoordinateInput = (nextLat: string, nextLon: string) => {
    setLatText(nextLat);
    setLonText(nextLon);
    const lat = Number(nextLat.replace(',', '.'));
    const lon = Number(nextLon.replace(',', '.'));
    if (
      Number.isFinite(lat) &&
      Number.isFinite(lon) &&
      lat >= -90 &&
      lat <= 90 &&
      lon >= -180 &&
      lon <= 180
    ) {
      setPoint({ latitude: lat, longitude: lon });
    }
  };

  const toggleIdentity = (identityId: string) => {
    setSelectedIdentityIds((current) => {
      if (current.includes(identityId)) {
        return current.filter((id) => id !== identityId);
      }
      return [...current, identityId];
    });
  };

  const toggleCadastral = () => {
    const next = !showCadastral;
    setShowCadastral(next);
    if (!next || cadastral || Platform.OS !== 'web') return;
    void loadCadastralParcels()
      .then((collection) => setCadastral(collection))
      .catch(() => setShowCadastral(false));
  };

  const handleUseCentroid = () => {
    const center = polygonCentroid(vertices);
    if (center) {
      handleSetPoint(center);
    }
  };

  const handleCreateIdentity = async () => {
    setErrorMessage('');
    setStatusMessage('');
    if (!isEditor) {
      setErrorMessage('Accedi con un account editor per creare nuove identità nel database.');
      return;
    }

    setCreatingIdentity(true);
    try {
      const created = await createIdentity({
        name: newIdentityName,
        kind: newIdentityKind,
        color: newIdentityColor,
      });
      setIdentities((current) => [...current, created]);
      setSelectedIdentityIds((current) => [...current, created.id]);
      setNewIdentityName('');
      setShowNewIdentityForm(false);
      setStatusMessage(`Identità "${created.name}" aggiunta e collegata.`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Creazione identità non riuscita.');
    } finally {
      setCreatingIdentity(false);
    }
  };

  const handleSave = async () => {
    setErrorMessage('');
    setStatusMessage('');

    if (!isSupabaseConfigured) {
      setErrorMessage('Supabase non è configurato in questo ambiente.');
      return;
    }
    if (!user) {
      setErrorMessage('Accedi dalla scheda Profilo prima di salvare i punti nel database.');
      return;
    }
    if (!isEditor) {
      setErrorMessage(
        'Questo account non è ancora abilitato come editor POI. Esegui supabase/manual/enable_poi_editor.sql su Supabase.'
      );
      return;
    }
    if (!identitiesFromDb) {
      setErrorMessage(
        'La migrazione delle aree e delle identità non è ancora applicata su Supabase. Applica 20261216160000_poi_areas_and_identities.sql.'
      );
      return;
    }
    if (!name.trim()) {
      setErrorMessage('Inserisci il nome del punto di interesse.');
      return;
    }
    if (selectedIdentityIds.length === 0) {
      setErrorMessage('Seleziona almeno un’identità (es. Luogo, Servizio o Attività).');
      return;
    }
    if (vertices.length > 0 && vertices.length < 3) {
      setErrorMessage(
        'Per salvare un’area servono almeno 3 vertici sulla mappa, oppure premi "Cancella area".'
      );
      return;
    }

    const lat = Number(latText.replace(',', '.'));
    const lon = Number(lonText.replace(',', '.'));
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      setErrorMessage('Coordinate GPS non valide.');
      return;
    }

    const trimmedElev = elevationText.trim();
    let elevationM: number | null = null;
    if (trimmedElev) {
      const parsedElev = Number(trimmedElev.replace(',', '.'));
      if (!Number.isFinite(parsedElev) || parsedElev < -500 || parsedElev > 2000) {
        setErrorMessage('Quota / altitudine non valida (usa un valore in metri tra -500 e 2000).');
        return;
      }
      elevationM = parsedElev;
    }

    setSaving(true);
    try {
      const saved = await savePoi(
        {
          id: editingId ?? undefined,
          name,
          description,
          category,
          status,
          identityIds: selectedIdentityIds,
          latitude: lat,
          longitude: lon,
          elevation_m: elevationM,
          area_geojson: verticesToPolygon(vertices),
          accessibility_info: accessibilityInfo,
          history,
          curiosities,
          tips,
          terrain_types: terrainTypes,
          terrain_notes: terrainNotes,
          seasonality,
          weather_profile: weatherProfile,
          opening_hours: openingHours,
          price_info: priceInfo,
          booking_required: bookingRequired,
          contact_info: contactInfo,
        },
        identities
      );

      setPois((current) => {
        const exists = current.some((item) => item.id === saved.id);
        const updated = exists
          ? current.map((item) => (item.id === saved.id ? saved : item))
          : [...current, saved];
        return updated.sort((a, b) => a.name.localeCompare(b.name, 'it'));
      });
      setEditingId(saved.id);
      void loadPoiAuxData(saved.id);
      setStatusMessage(
        editingId
          ? `Punto "${saved.name}" aggiornato su Supabase (${POI_STATUS_META[saved.status].label}).`
          : `Punto "${saved.name}" salvato su Supabase (${POI_STATUS_META[saved.status].label}).`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Salvataggio non riuscito.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!editingId) return;
    const confirmed = await confirmAction(
      'Elimina punto',
      `Vuoi eliminare definitivamente "${name || 'questo punto'}" e la sua area?`
    );
    if (!confirmed) return;

    setSaving(true);
    setErrorMessage('');
    setStatusMessage('');
    try {
      await deletePoi(editingId);
      setPois((current) => current.filter((item) => item.id !== editingId));
      resetFormForNew(identities);
      setStatusMessage('Punto eliminato dal database.');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Eliminazione non riuscita.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color="#0066cc" accessibilityLabel="Caricamento editor" />
      </View>
    );
  }

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.content}>
      {/* Banner stato permessi */}
      {!isSupabaseConfigured ? (
        <View style={[styles.banner, styles.bannerWarn]}>
          <Text style={styles.bannerTitle}>Modalità anteprima offline</Text>
          <Text style={styles.bannerText}>
            Puoi provare a posizionare punti e disegnare aree sulla mappa. Per salvare su Supabase
            configura il file .env.
          </Text>
        </View>
      ) : !user ? (
        <View style={[styles.banner, styles.bannerWarn]}>
          <Text style={styles.bannerTitle}>Accesso richiesto per salvare</Text>
          <Text style={styles.bannerText}>
            Puoi provare il disegno qui sotto, ma per salvare i punti nel database devi accedere con
            il tuo account dalla scheda Profilo.
          </Text>
          <TouchableOpacity
            style={styles.bannerButton}
            onPress={() => navigation.goBack()}
            accessibilityRole="button"
          >
            <Text style={styles.bannerButtonText}>Torna all’app</Text>
          </TouchableOpacity>
        </View>
      ) : !isEditor ? (
        <View style={[styles.banner, styles.bannerWarn]}>
          <Text style={styles.bannerTitle}>Account non ancora abilitato come editor</Text>
          <Text style={styles.bannerText}>
            Sei collegato come {user.email}. Esegui lo script supabase/manual/enable_poi_editor.sql
            nel SQL editor di Supabase per abilitare il salvataggio dei POI.
          </Text>
        </View>
      ) : (
        <View style={[styles.banner, styles.bannerOk]}>
          <Text style={styles.bannerTitle}>Modalità gestione POI attiva</Text>
          <Text style={styles.bannerText}>
            Account editor: {user.email}. I punti e le aree salvati appaiono subito in Mappa e in
            Esplora.
          </Text>
        </View>
      )}

      {/* Elenco rapido POI esistenti */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.sectionTitle}>Punti nel database ({pois.length})</Text>
          <TouchableOpacity
            style={styles.newButton}
            onPress={() => resetFormForNew(identities)}
            accessibilityRole="button"
          >
            <MaterialIcons name="add-location-alt" size={18} color="#ffffff" />
            <Text style={styles.newButtonText}>Nuovo punto</Text>
          </TouchableOpacity>
        </View>

        {pois.length === 0 ? (
          <Text style={styles.hint}>
            Nessun punto ancora salvato nel database. Compila la scheda qui sotto per inserire il
            primo punto di Tavolara.
          </Text>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.poiStrip}>
            {pois.map((item) => {
              const active = item.id === editingId;
              const stMeta = POI_STATUS_META[item.status];
              return (
                <TouchableOpacity
                  key={item.id}
                  style={[styles.poiChip, active ? styles.poiChipActive : null]}
                  onPress={() => applyPoiToForm(item, identities)}
                  accessibilityRole="button"
                >
                  <View style={styles.poiChipHeader}>
                    <Text style={[styles.poiChipTitle, active ? styles.poiChipTitleActive : null]}>
                      {CATEGORY_ICONS[item.category]} {item.name}
                    </Text>
                    <View style={[styles.statusMini, { backgroundColor: stMeta.bg }]}>
                      <Text style={[styles.statusMiniText, { color: stMeta.color }]}>
                        {stMeta.label}
                      </Text>
                    </View>
                  </View>
                  <IdentityBadges identities={item.identities} compact />
                  {item.area_m2 ? (
                    <Text style={styles.poiChipMeta}>Area: {formatAreaM2(item.area_m2)}</Text>
                  ) : null}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}
      </View>

      {/* Mappa interattiva per posizione punto e disegno area */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>
          1. Posizione del punto e area sulla mappa
        </Text>
        <Text style={styles.hint}>
          {mode === 'point'
            ? 'Clicca o tocca sulla mappa per fissare il punto principale. Puoi anche trascinare il segnaposto.'
            : 'Clicca o tocca sulla mappa per aggiungere i vertici del perimetro (minimo 3). Puoi trascinare ogni vertice per rifinire l’area.'}
        </Text>

        <View style={styles.toolbar}>
          <TouchableOpacity
            style={[styles.modeButton, mode === 'point' ? styles.modeButtonActive : null]}
            onPress={() => setMode('point')}
            accessibilityRole="button"
          >
            <MaterialIcons
              name="place"
              size={18}
              color={mode === 'point' ? '#ffffff' : '#1f2937'}
            />
            <Text style={[styles.modeText, mode === 'point' ? styles.modeTextActive : null]}>
              Posiziona punto
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.modeButton, mode === 'area' ? styles.modeButtonActive : null]}
            onPress={() => setMode('area')}
            accessibilityRole="button"
          >
            <MaterialIcons
              name="polyline"
              size={18}
              color={mode === 'area' ? '#ffffff' : '#1f2937'}
            />
            <Text style={[styles.modeText, mode === 'area' ? styles.modeTextActive : null]}>
              Disegna area ({vertices.length})
            </Text>
          </TouchableOpacity>

          {Platform.OS === 'web' ? (
            <TouchableOpacity
              style={[styles.smallTool, showCadastral ? styles.cadastralOn : null]}
              onPress={toggleCadastral}
              accessibilityRole="button"
            >
              <Text style={[styles.smallToolText, showCadastral ? styles.cadastralOnText : null]}>
                Catasto
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>

        <PoiAreaEditorMap
          mode={mode}
          point={point}
          vertices={vertices}
          accentColor={accentColor}
          existingPois={pois}
          editingPoiId={editingId}
          cadastral={cadastral}
          showCadastral={showCadastral}
          viewportHeight={Platform.OS === 'web' ? 380 : 300}
          onSetPoint={handleSetPoint}
          onAddVertex={handleAddVertex}
          onMoveVertex={handleMoveVertex}
        />

        <View style={styles.areaControls}>
          <Text style={styles.areaSummary}>
            {vertices.length === 0
              ? 'Nessuna area disegnata (opzionale).'
              : vertices.length < 3
                ? `Vertici inseriti: ${vertices.length} (servono almeno 3 vertici per chiudere l’area).`
                : `Area chiusa con ${vertices.length} vertici • Superficie stimata: ${formatAreaM2(estimatedAreaM2)}`}
          </Text>

          {vertices.length > 0 ? (
            <View style={styles.areaButtonsRow}>
              <TouchableOpacity
                style={styles.smallTool}
                onPress={() => setVertices((current) => current.slice(0, -1))}
                accessibilityRole="button"
              >
                <Text style={styles.smallToolText}>Annulla ultimo vertice</Text>
              </TouchableOpacity>

              {vertices.length >= 3 ? (
                <TouchableOpacity
                  style={styles.smallTool}
                  onPress={handleUseCentroid}
                  accessibilityRole="button"
                >
                  <Text style={styles.smallToolText}>Metti punto al centro</Text>
                </TouchableOpacity>
              ) : null}

              <TouchableOpacity
                style={[styles.smallTool, styles.dangerOutline]}
                onPress={() => setVertices([])}
                accessibilityRole="button"
              >
                <Text style={styles.dangerOutlineText}>Cancella area</Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </View>

        <View style={styles.coordsRow}>
          <View style={styles.coordField}>
            <Text style={styles.label}>Latitudine</Text>
            <TextInput
              style={styles.input}
              value={latText}
              onChangeText={(val) => handleCoordinateInput(val, lonText)}
              keyboardType="numeric"
              placeholder="40.89398"
            />
          </View>
          <View style={styles.coordField}>
            <Text style={styles.label}>Longitudine</Text>
            <TextInput
              style={styles.input}
              value={lonText}
              onChangeText={(val) => handleCoordinateInput(latText, val)}
              keyboardType="numeric"
              placeholder="9.68316"
            />
          </View>
          <View style={styles.coordField}>
            <Text style={styles.label}>Quota (m)</Text>
            <TextInput
              style={styles.input}
              value={elevationText}
              onChangeText={setElevationText}
              keyboardType="numeric"
              placeholder="es. 558"
            />
          </View>
        </View>
      </View>

      {/* Identità specifiche multiple */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.sectionTitle}>2. Identità collegate (una o più)</Text>
          <TouchableOpacity
            style={styles.smallTool}
            onPress={() => setShowNewIdentityForm((v) => !v)}
            accessibilityRole="button"
          >
            <Text style={styles.smallToolText}>
              {showNewIdentityForm ? 'Chiudi' : '+ Nuova identità'}
            </Text>
          </TouchableOpacity>
        </View>
        <Text style={styles.hint}>
          Un singolo punto può avere più identità allo stesso tempo (ad esempio Luogo + Servizio +
          Attività).
        </Text>

        <View style={styles.identitiesWrap}>
          {identities.map((identity) => {
            const selected = selectedIdentityIds.includes(identity.id);
            return (
              <TouchableOpacity
                key={identity.id}
                style={[
                  styles.identityPill,
                  {
                    borderColor: identity.color,
                    backgroundColor: selected ? identity.color : '#ffffff',
                  },
                ]}
                onPress={() => toggleIdentity(identity.id)}
                accessibilityRole="button"
                accessibilityState={{ selected }}
              >
                <Text
                  style={[
                    styles.identityPillText,
                    { color: selected ? '#ffffff' : identity.color },
                  ]}
                >
                  {selected ? '✓ ' : ''}
                  {identity.name}
                </Text>
                <Text
                  style={[
                    styles.identityKindTag,
                    { color: selected ? '#ffffffcc' : '#6b7280' },
                  ]}
                >
                  {IDENTITY_KIND_LABELS[identity.kind]}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {showNewIdentityForm ? (
          <View style={styles.newIdentityBox}>
            <Text style={styles.label}>Nome nuova identità</Text>
            <TextInput
              style={styles.input}
              value={newIdentityName}
              onChangeText={setNewIdentityName}
              placeholder="Es. Traghetto, Diving, Area protetta, Bagni"
            />
            <Text style={styles.label}>Famiglia</Text>
            <View style={styles.rowWrap}>
              {IDENTITY_KINDS.map((kind) => (
                <TouchableOpacity
                  key={kind}
                  style={[
                    styles.smallTool,
                    newIdentityKind === kind ? styles.modeButtonActive : null,
                  ]}
                  onPress={() => setNewIdentityKind(kind)}
                >
                  <Text
                    style={[
                      styles.smallToolText,
                      newIdentityKind === kind ? styles.modeTextActive : null,
                    ]}
                  >
                    {IDENTITY_KIND_LABELS[kind]}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={styles.label}>Colore sulla mappa</Text>
            <View style={styles.colorRow}>
              {IDENTITY_COLOR_PRESETS.map((color) => (
                <TouchableOpacity
                  key={color}
                  style={[
                    styles.colorSwatch,
                    { backgroundColor: color },
                    newIdentityColor === color ? styles.colorSwatchActive : null,
                  ]}
                  onPress={() => setNewIdentityColor(color)}
                  accessibilityLabel={`Colore ${color}`}
                />
              ))}
            </View>
            <TouchableOpacity
              style={[styles.secondaryButton, creatingIdentity ? styles.disabled : null]}
              disabled={creatingIdentity}
              onPress={() => {
                void handleCreateIdentity();
              }}
            >
              <Text style={styles.secondaryButtonText}>
                {creatingIdentity ? 'Salvataggio...' : 'Aggiungi identità al catalogo'}
              </Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </View>

      {/* Dettagli del punto */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.sectionTitle}>3. Scheda del punto</Text>
          {editingId ? (
            <TouchableOpacity
              style={styles.smallTool}
              onPress={() => {
                const currentPoi = pois.find((p) => p.id === editingId);
                navigation.navigate('PoiDetail', { poiId: editingId, initialPoi: currentPoi });
              }}
              accessibilityRole="button"
            >
              <Text style={styles.smallToolText}>Apri anteprima scheda</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        <PoiCompletenessBar completeness={completeness} />

        <Text style={styles.label}>Stato editoriale</Text>
        <View style={styles.rowWrap}>
          {POI_STATUS_ORDER.map((st) => {
            const active = status === st;
            const meta = POI_STATUS_META[st];
            return (
              <TouchableOpacity
                key={st}
                style={[
                  styles.statusOption,
                  active ? { backgroundColor: meta.bg, borderColor: meta.color } : null,
                ]}
                onPress={() => setStatus(st)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <Text
                  style={[
                    styles.statusOptionText,
                    active ? { color: meta.color, fontWeight: '800' } : null,
                  ]}
                >
                  {active ? '✓ ' : ''}
                  {meta.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
        <Text style={styles.statusHint}>{POI_STATUS_META[status].description}</Text>

        <Text style={styles.label}>Nome *</Text>
        <TextInput
          style={styles.input}
          value={name}
          onChangeText={setName}
          placeholder="Es. Spiaggia dello Spalmatore"
        />

        <Text style={styles.label}>Categoria mappa *</Text>
        <View style={styles.rowWrap}>
          {POI_CATEGORIES.map((cat) => {
            const active = category === cat;
            return (
              <TouchableOpacity
                key={cat}
                style={[styles.categoryChip, active ? styles.categoryChipActive : null]}
                onPress={() => setCategory(cat)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.categoryChipText, active ? styles.categoryChipTextActive : null]}>
                  {CATEGORY_ICONS[cat]} {CATEGORY_NAMES[cat]}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <Text style={styles.label}>Descrizione</Text>
        <TextInput
          style={[styles.input, styles.textArea]}
          value={description}
          onChangeText={setDescription}
          placeholder="Descrivi il luogo, il servizio o l’attività..."
          multiline
          numberOfLines={3}
        />

        <Text style={styles.label}>Orari (opzionale)</Text>
        <TextInput
          style={styles.input}
          value={openingHours}
          onChangeText={setOpeningHours}
          placeholder="Es. 09:00 - 18:30 (maggio - ottobre)"
        />

        <Text style={styles.label}>Prezzi / tariffe (opzionale)</Text>
        <TextInput
          style={styles.input}
          value={priceInfo}
          onChangeText={setPriceInfo}
          placeholder="Es. Biglietto A/R 20 €"
        />

        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>Prenotazione necessaria</Text>
          <Switch value={bookingRequired} onValueChange={setBookingRequired} />
        </View>

        <Text style={styles.label}>Contatti (opzionale)</Text>
        <TextInput
          style={styles.input}
          value={contactInfo}
          onChangeText={setContactInfo}
          placeholder="Telefono, sito web o email"
        />

        <Text style={styles.label}>Accessibilità e note d’accesso (opzionale)</Text>
        <TextInput
          style={[styles.input, styles.textArea]}
          value={accessibilityInfo}
          onChangeText={setAccessibilityInfo}
          placeholder="Es. Sentiero pianeggiante vicino al molo"
          multiline
          numberOfLines={2}
        />

        <View style={styles.richDivider}>
          <PoiRichFieldsEditor
            history={history}
            onChangeHistory={setHistory}
            curiosities={curiosities}
            onChangeCuriosities={setCuriosities}
            tips={tips}
            onChangeTips={setTips}
            terrainTypes={terrainTypes}
            onChangeTerrainTypes={setTerrainTypes}
            terrainNotes={terrainNotes}
            onChangeTerrainNotes={setTerrainNotes}
            seasonality={seasonality}
            onChangeSeasonality={setSeasonality}
            weatherProfile={weatherProfile}
            onChangeWeatherProfile={setWeatherProfile}
          />
        </View>

        {errorMessage ? <Text style={styles.errorText}>{errorMessage}</Text> : null}
        {statusMessage ? <Text style={styles.successText}>{statusMessage}</Text> : null}

        <View style={styles.actionsRow}>
          <TouchableOpacity
            style={[styles.saveButton, saving ? styles.disabled : null]}
            disabled={saving}
            onPress={() => {
              void handleSave();
            }}
            accessibilityRole="button"
          >
            <Text style={styles.saveButtonText}>
              {saving
                ? 'Salvataggio...'
                : editingId
                  ? 'Aggiorna scheda e area'
                  : 'Salva nuovo punto'}
            </Text>
          </TouchableOpacity>

          {editingId ? (
            <TouchableOpacity
              style={[styles.deleteButton, saving ? styles.disabled : null]}
              disabled={saving}
              onPress={() => {
                void handleDelete();
              }}
              accessibilityRole="button"
            >
              <Text style={styles.deleteButtonText}>Elimina</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      {/* Percorsi, relazioni e note vocali */}
      <PoiRelationsAndVoicePanel
        poiId={editingId}
        currentCoord={point}
        allPois={pois}
        relations={relations}
        relationsAvailable={relationsAvailable}
        voiceNotes={voiceNotes}
        voiceNotesAvailable={voiceNotesAvailable}
        isEditor={isEditor}
        onAddRelation={handleAddRelation}
        onDeleteRelation={handleDeleteRelation}
        onAddVoiceNote={handleAddVoiceNote}
        onDeleteVoiceNote={handleDeleteVoiceNote}
      />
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
    paddingBottom: 40,
    maxWidth: 920,
    width: '100%',
    alignSelf: 'center',
    gap: 12,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  banner: {
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
  },
  bannerWarn: {
    backgroundColor: '#fff8e8',
    borderColor: '#f0d599',
  },
  bannerOk: {
    backgroundColor: '#eef8f0',
    borderColor: '#b7dfb9',
  },
  bannerTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 4,
    color: '#1f2937',
  },
  bannerText: {
    fontSize: 13,
    lineHeight: 19,
    color: '#374151',
  },
  bannerButton: {
    marginTop: 10,
    alignSelf: 'flex-start',
    backgroundColor: '#0066cc',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
  },
  bannerButtonText: {
    color: '#ffffff',
    fontWeight: '700',
    fontSize: 13,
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
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 6,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#111827',
  },
  hint: {
    fontSize: 13,
    color: '#4b5563',
    lineHeight: 19,
    marginBottom: 10,
  },
  newButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#0066cc',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  newButtonText: {
    color: '#ffffff',
    fontWeight: '700',
    fontSize: 13,
  },
  poiStrip: {
    marginTop: 6,
  },
  poiChip: {
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 10,
    padding: 10,
    marginRight: 10,
    minWidth: 180,
    maxWidth: 250,
    backgroundColor: '#f9fafb',
  },
  poiChipActive: {
    borderColor: '#0066cc',
    backgroundColor: '#eff6ff',
  },
  poiChipTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 2,
    flex: 1,
  },
  poiChipHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  statusMini: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 99,
  },
  statusMiniText: {
    fontSize: 10,
    fontWeight: '800',
  },
  statusOption: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#cbd5e1',
    backgroundColor: '#ffffff',
  },
  statusOptionText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#374151',
  },
  statusHint: {
    fontSize: 12,
    color: '#64748b',
    marginTop: 4,
  },
  richDivider: {
    marginTop: 18,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: '#e5e7eb',
  },
  poiChipTitleActive: {
    color: '#0052a3',
  },
  poiChipMeta: {
    fontSize: 11,
    color: '#4b5563',
    marginTop: 2,
  },
  toolbar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 10,
  },
  modeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: '#f3f4f6',
    borderWidth: 1,
    borderColor: '#d1d5db',
  },
  modeButtonActive: {
    backgroundColor: '#0066cc',
    borderColor: '#0066cc',
  },
  modeText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1f2937',
  },
  modeTextActive: {
    color: '#ffffff',
  },
  smallTool: {
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#f3f4f6',
    borderWidth: 1,
    borderColor: '#d1d5db',
  },
  smallToolText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#1f2937',
  },
  cadastralOn: {
    backgroundColor: '#6b4f1d',
    borderColor: '#6b4f1d',
  },
  cadastralOnText: {
    color: '#ffffff',
  },
  dangerOutline: {
    borderColor: '#dc2626',
    backgroundColor: '#fef2f2',
  },
  dangerOutlineText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#dc2626',
  },
  areaControls: {
    marginTop: 10,
    gap: 8,
  },
  areaSummary: {
    fontSize: 13,
    color: '#374151',
    fontWeight: '500',
  },
  areaButtonsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  coordsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 10,
  },
  coordField: {
    flex: 1,
  },
  identitiesWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  identityPill: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1.5,
  },
  identityPillText: {
    fontSize: 14,
    fontWeight: '700',
  },
  identityKindTag: {
    fontSize: 11,
    marginTop: 1,
  },
  newIdentityBox: {
    marginTop: 14,
    padding: 12,
    borderRadius: 10,
    backgroundColor: '#f9fafb',
    borderWidth: 1,
    borderColor: '#e5e7eb',
    gap: 6,
  },
  colorRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginVertical: 4,
  },
  colorSwatch: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  colorSwatchActive: {
    borderColor: '#111827',
    transform: [{ scale: 1.12 }],
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
    color: '#374151',
    marginTop: 10,
    marginBottom: 4,
  },
  input: {
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    backgroundColor: '#ffffff',
    color: '#111827',
  },
  textArea: {
    minHeight: 74,
    textAlignVertical: 'top',
  },
  rowWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  categoryChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: '#f3f4f6',
    borderWidth: 1,
    borderColor: '#d1d5db',
  },
  categoryChipActive: {
    backgroundColor: '#0066cc',
    borderColor: '#0066cc',
  },
  categoryChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#1f2937',
  },
  categoryChipTextActive: {
    color: '#ffffff',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    paddingVertical: 4,
  },
  switchLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1f2937',
  },
  secondaryButton: {
    marginTop: 8,
    backgroundColor: '#1f2937',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 8,
    alignItems: 'center',
  },
  secondaryButtonText: {
    color: '#ffffff',
    fontWeight: '700',
    fontSize: 14,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 18,
  },
  saveButton: {
    flex: 1,
    backgroundColor: '#0066cc',
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: 'center',
  },
  saveButtonText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '700',
  },
  deleteButton: {
    backgroundColor: '#dc2626',
    paddingVertical: 14,
    paddingHorizontal: 18,
    borderRadius: 10,
    alignItems: 'center',
  },
  deleteButtonText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
  },
  disabled: {
    opacity: 0.6,
  },
  errorText: {
    marginTop: 12,
    color: '#b91c1c',
    backgroundColor: '#fef2f2',
    padding: 10,
    borderRadius: 8,
    fontSize: 13,
  },
  successText: {
    marginTop: 12,
    color: '#166534',
    backgroundColor: '#f0fdf4',
    padding: 10,
    borderRadius: 8,
    fontSize: 13,
    fontWeight: '600',
  },
});
