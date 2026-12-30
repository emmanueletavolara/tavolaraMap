import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { NavigationProp, useFocusEffect, useNavigation } from '@react-navigation/native';
import PoiAreaEditorMap from '../components/PoiAreaEditorMap';
import { CATEGORY_ICONS } from '../constants/categories';
import { isV2Channel } from '../config/env';
import {
  MEMORY_CERTAINTY_META,
  MEMORY_CERTAINTY_ORDER,
} from '../constants/scenarios';
import { useAuth } from '../contexts/AuthContext';
import { CadastralCollection, loadCadastralParcels } from '../data/cadastral';
import { loadPois } from '../data/pois';
import { deletePastMemory, loadPastMemories, savePastMemory } from '../data/scenarios';
import { MapCoordinate, MapPoi } from '../types/map';
import { RootStackParamList } from '../types/navigation';
import { POI } from '../types/poi';
import { MemoryCertainty, PastMemory } from '../types/scenario';
import { formatDistanceM, haversineDistanceM } from '../utils/geometry';
import { INITIAL_REGION } from '../utils/LocationFilter';

function confirmDeleteMemory(title: string): Promise<boolean> {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.confirm === 'function') {
    return Promise.resolve(window.confirm(`Vuoi eliminare il ricordo "${title}" dalla tua mappa?`));
  }
  return new Promise((resolve) => {
    Alert.alert('Elimina ricordo', `Vuoi eliminare "${title}" dalla tua mappa?`, [
      { text: 'Annulla', style: 'cancel', onPress: () => resolve(false) },
      { text: 'Elimina', style: 'destructive', onPress: () => resolve(true) },
    ]);
  });
}

function resizeWebImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Impossibile leggere il file immagine.'));
    reader.onload = () => {
      const img = new window.Image();
      img.onerror = () => reject(new Error('Formato immagine non valido.'));
      img.onload = () => {
        const maxSide = 640;
        const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Anteprima immagine non disponibile sul browser.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.72));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export default function MemoryMapScreen() {
  const navigation = useNavigation<NavigationProp<RootStackParamList>>();
  const { user } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [storageMode, setStorageMode] = useState<'supabase' | 'local'>('local');
  const [pois, setPois] = useState<POI[]>([]);
  const [memories, setMemories] = useState<PastMemory[]>([]);

  // Stato form ricordo corrente
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [placeLabel, setPlaceLabel] = useState('');
  const [linkedPoiId, setLinkedPoiId] = useState<string | null>(null);
  const [yearText, setYearText] = useState('');
  const [periodLabel, setPeriodLabel] = useState('');
  const [certainty, setCertainty] = useState<MemoryCertainty>('approx');
  const [memoryText, setMemoryText] = useState('');
  const [photoNotes, setPhotoNotes] = useState('');
  const [photoUrls, setPhotoUrls] = useState<string[]>([]);
  const [point, setPoint] = useState<MapCoordinate>({
    latitude: INITIAL_REGION.latitude,
    longitude: INITIAL_REGION.longitude,
  });

  const [showCadastral, setShowCadastral] = useState(false);
  const [cadastral, setCadastral] = useState<CadastralCollection | null>(null);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true);
    const [poisRes, memRes] = await Promise.all([
      loadPois({ includeDrafts: false }),
      loadPastMemories(user?.id),
    ]);
    setPois(poisRes.pois);
    setMemories(memRes.memories);
    setStorageMode(memRes.storage);
    setLoading(false);
  }, [user?.id]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh])
  );

  useEffect(() => {
    navigation.setOptions({ title: 'Mappa dei miei ricordi' });
  }, [navigation]);

  const mapPins = useMemo<MapPoi[]>(() => {
    const poiPins: MapPoi[] = pois.map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      category: p.category,
      latitude: p.latitude,
      longitude: p.longitude,
      identities: p.identities,
      area_geojson: p.area_geojson,
      area_m2: p.area_m2,
    }));

    const memoryPins: MapPoi[] = memories.map((m) => ({
      id: `mem-${m.id}`,
      name: `📷 ${m.visited_year ? `${m.visited_year} · ` : ''}${m.title}`,
      description: m.memory_text,
      category: 'landmark',
      latitude: m.latitude,
      longitude: m.longitude,
    }));

    return [...poiPins, ...memoryPins];
  }, [memories, pois]);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setPlaceLabel('');
    setLinkedPoiId(null);
    setYearText('');
    setPeriodLabel('');
    setCertainty('approx');
    setMemoryText('');
    setPhotoNotes('');
    setPhotoUrls([]);
    setPoint({
      latitude: INITIAL_REGION.latitude,
      longitude: INITIAL_REGION.longitude,
    });
    setStatusMessage('');
    setErrorMessage('');
  };

  const loadMemoryIntoForm = (mem: PastMemory) => {
    setEditingId(mem.id);
    setTitle(mem.title);
    setPlaceLabel(mem.place_label);
    setLinkedPoiId(mem.poi_id);
    setYearText(mem.visited_year != null ? String(mem.visited_year) : '');
    setPeriodLabel(mem.period_label);
    setCertainty(mem.certainty);
    setMemoryText(mem.memory_text);
    setPhotoNotes(mem.photo_notes);
    setPhotoUrls(mem.photo_urls);
    setPoint({ latitude: mem.latitude, longitude: mem.longitude });
    setStatusMessage('');
    setErrorMessage('');
  };

  const handleSelectPoiReference = (poi: POI) => {
    setLinkedPoiId(poi.id);
    setPlaceLabel(poi.name);
    setPoint({ latitude: poi.latitude, longitude: poi.longitude });
    if (!title.trim()) {
      setTitle(`Ricordo a ${poi.name}`);
    }
  };

  const toggleCadastral = () => {
    const next = !showCadastral;
    setShowCadastral(next);
    if (!next || cadastral || Platform.OS !== 'web') return;
    void loadCadastralParcels()
      .then((collection) => setCadastral(collection))
      .catch(() => setShowCadastral(false));
  };

  const handlePickWebPhoto = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setErrorMessage('');
    try {
      const nextUrls: string[] = [];
      for (const file of Array.from(files).slice(0, 3)) {
        const dataUrl = await resizeWebImageToDataUrl(file);
        nextUrls.push(dataUrl);
      }
      setPhotoUrls((prev) => [...prev, ...nextUrls].slice(0, 4));
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Impossibile allegare la foto.');
    }
  };

  const handleSave = async () => {
    setErrorMessage('');
    setStatusMessage('');
    if (!title.trim()) {
      setErrorMessage('Dai un titolo a questo ricordo (es. «Bagno allo Spalmatore»).');
      return;
    }

    let parsedYear: number | null = null;
    if (yearText.trim()) {
      const n = Number(yearText.trim());
      if (!Number.isInteger(n) || n < 1900 || n > 2100) {
        setErrorMessage('Inserisci un anno valido (es. 1998) oppure lascia vuoto.');
        return;
      }
      parsedYear = n;
    }

    setSaving(true);
    try {
      const result = await savePastMemory(
        {
          id: editingId ?? undefined,
          poi_id: linkedPoiId,
          title,
          place_label: placeLabel,
          visited_year: parsedYear,
          period_label: periodLabel,
          memory_text: memoryText,
          photo_notes: photoNotes,
          photo_urls: photoUrls,
          latitude: point.latitude,
          longitude: point.longitude,
          certainty,
        },
        user?.id
      );

      setStorageMode(result.storage);
      setMemories((current) => {
        const exists = current.some((item) => item.id === result.memory.id);
        const updated = exists
          ? current.map((item) => (item.id === result.memory.id ? result.memory : item))
          : [...current, result.memory];
        return updated.sort((a, b) => (a.visited_year ?? 9999) - (b.visited_year ?? 9999));
      });
      setEditingId(result.memory.id);
      setStatusMessage(
        result.storage === 'supabase'
          ? `Ricordo «${result.memory.title}» salvato sul tuo account privato.`
          : `Ricordo «${result.memory.title}» salvato in locale su questo dispositivo.`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Salvataggio ricordo non riuscito.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (mem: PastMemory) => {
    const confirmed = await confirmDeleteMemory(mem.title);
    if (!confirmed) return;

    await deletePastMemory(mem.id, user?.id);
    setMemories((current) => current.filter((item) => item.id !== mem.id));
    if (editingId === mem.id) {
      resetForm();
    }
  };

  const findNearestPoi = (mem: PastMemory): { poi: POI; distanceM: number } | null => {
    if (pois.length === 0) return null;
    if (mem.poi_id) {
      const exact = pois.find((p) => p.id === mem.poi_id);
      if (exact) {
        return {
          poi: exact,
          distanceM: haversineDistanceM(
            { latitude: mem.latitude, longitude: mem.longitude },
            { latitude: exact.latitude, longitude: exact.longitude }
          ),
        };
      }
    }
    let best: { poi: POI; distanceM: number } | null = null;
    for (const p of pois) {
      const dist = haversineDistanceM(
        { latitude: mem.latitude, longitude: mem.longitude },
        { latitude: p.latitude, longitude: p.longitude }
      );
      if (!best || dist < best.distanceM) {
        best = { poi: p, distanceM: dist };
      }
    }
    return best;
  };

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color="#9a3412" accessibilityLabel="Caricamento ricordi" />
      </View>
    );
  }

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.content}>
      {/* Intestazione narrativa */}
      <View style={styles.heroCard}>
        <Text style={styles.heroTitle}>La Tavolara dei tuoi ricordi</Text>
        <Text style={styles.heroSubtitle}>
          Segna sulla mappa i punti dove sei stato anni fa partendo dalle tue foto o dalla memoria:
          costruirai la tua mappa personale di ciò che hai visto e potrai confrontarla con l’isola
          di oggi.
        </Text>
        <View style={styles.storagePill}>
          <MaterialIcons
            name={storageMode === 'supabase' ? 'cloud-done' : 'smartphone'}
            size={15}
            color="#78350f"
          />
          <Text style={styles.storagePillText}>
            {storageMode === 'supabase'
              ? `Sincronizzato in privato sul tuo account (${memories.length} tappe)`
              : `Modalità locale su questo dispositivo (${memories.length} tappe) · accedi per salvare nel cloud`}
          </Text>
        </View>
      </View>

      {/* Mappa per posizionare il ricordo */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.sectionTitle}>1. Dove eri in quella foto o ricordo?</Text>
          {isV2Channel && Platform.OS === 'web' ? (
            <TouchableOpacity
              style={[styles.smallBtn, showCadastral ? styles.cadastralOn : null]}
              onPress={toggleCadastral}
            >
              <Text style={[styles.smallBtnText, showCadastral ? styles.cadastralOnText : null]}>
                Catasto
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>
        <Text style={styles.hint}>
          Tocca sulla mappa il punto (anche approssimativo) oppure scegli uno dei luoghi conosciuti
          qui sotto.
        </Text>

        <PoiAreaEditorMap
          mode="point"
          point={point}
          vertices={[]}
          accentColor="#9a3412"
          existingPois={mapPins}
          editingPoiId={editingId ? `mem-${editingId}` : null}
          cadastral={cadastral}
          showCadastral={showCadastral}
          viewportHeight={Platform.OS === 'web' ? 340 : 270}
          onSetPoint={setPoint}
          onAddVertex={() => {}}
          onMoveVertex={() => {}}
        />

        {pois.length > 0 ? (
          <>
            <Text style={styles.label}>Oppure aggancia a un luogo conosciuto</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={styles.poiStrip}>
                {pois.map((poi) => {
                  const active = linkedPoiId === poi.id;
                  return (
                    <TouchableOpacity
                      key={poi.id}
                      style={[styles.poiRefChip, active ? styles.poiRefChipActive : null]}
                      onPress={() => handleSelectPoiReference(poi)}
                    >
                      <Text
                        style={[styles.poiRefText, active ? styles.poiRefTextActive : null]}
                      >
                        {CATEGORY_ICONS[poi.category]} {poi.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </ScrollView>
          </>
        ) : null}
      </View>

      {/* Scheda ricordo */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.sectionTitle}>
            2. {editingId ? 'Modifica questo ricordo' : 'Racconta ciò che hai visto'}
          </Text>
          {editingId ? (
            <TouchableOpacity style={styles.smallBtn} onPress={resetForm}>
              <Text style={styles.smallBtnText}>+ Nuovo ricordo</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        <Text style={styles.label}>Titolo del ricordo *</Text>
        <TextInput
          style={styles.input}
          value={title}
          onChangeText={setTitle}
          placeholder="Es. Arrivo col traghetto allo Spalmatore, bagno nella caletta..."
        />

        <View style={styles.rowTwo}>
          <View style={styles.col}>
            <Text style={styles.label}>Anno (se lo ricordi)</Text>
            <TextInput
              style={styles.input}
              value={yearText}
              onChangeText={setYearText}
              keyboardType="numeric"
              placeholder="es. 1996"
            />
          </View>
          <View style={styles.col}>
            <Text style={styles.label}>Periodo / stagione</Text>
            <TextInput
              style={styles.input}
              value={periodLabel}
              onChangeText={setPeriodLabel}
              placeholder="es. Estate anni '90"
            />
          </View>
        </View>

        <Text style={styles.label}>Quanto sei sicuro del punto sulla mappa?</Text>
        <View style={styles.chipsWrap}>
          {MEMORY_CERTAINTY_ORDER.map((lvl) => {
            const meta = MEMORY_CERTAINTY_META[lvl];
            const active = certainty === lvl;
            return (
              <TouchableOpacity
                key={lvl}
                style={[
                  styles.certChip,
                  active ? { backgroundColor: meta.bg, borderColor: meta.color } : null,
                ]}
                onPress={() => setCertainty(lvl)}
              >
                <Text
                  style={[
                    styles.certChipText,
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
        <Text style={styles.miniHint}>{MEMORY_CERTAINTY_META[certainty].hint}</Text>

        <Text style={styles.label}>Cosa ricordi di quel luogo?</Text>
        <TextInput
          style={[styles.input, styles.textArea]}
          value={memoryText}
          onChangeText={setMemoryText}
          placeholder="Colori dell'acqua, con chi eri, dettagli della spiaggia o del sentiero..."
          multiline
          numberOfLines={3}
        />

        <Text style={styles.label}>Le tue foto (riferimento album o descrizione)</Text>
        <TextInput
          style={[styles.input, styles.textArea]}
          value={photoNotes}
          onChangeText={setPhotoNotes}
          placeholder="Es. Foto cartacea album Estate '96 con scoglio bianco sullo sfondo"
          multiline
          numberOfLines={2}
        />

        {Platform.OS === 'web' ? (
          <View style={styles.photoUploadBox}>
            <TouchableOpacity
              style={styles.photoBtn}
              onPress={() => fileInputRef.current?.click()}
            >
              <MaterialIcons name="add-a-photo" size={18} color="#78350f" />
              <Text style={styles.photoBtnText}>Allega anteprima foto dal dispositivo</Text>
            </TouchableOpacity>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              style={{ display: 'none' }}
              onChange={(event) => {
                void handlePickWebPhoto(event.target.files);
                event.target.value = '';
              }}
            />
            {photoUrls.length > 0 ? (
              <View style={styles.thumbRow}>
                {photoUrls.map((uri, idx) => (
                  <View key={`${idx}-${uri.slice(0, 24)}`} style={styles.thumbWrap}>
                    <Image source={{ uri }} style={styles.thumb} />
                    <TouchableOpacity
                      style={styles.thumbRemove}
                      onPress={() =>
                        setPhotoUrls((prev) => prev.filter((_, i) => i !== idx))
                      }
                    >
                      <Text style={styles.thumbRemoveText}>✕</Text>
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            ) : null}
          </View>
        ) : null}

        {errorMessage ? <Text style={styles.errorText}>{errorMessage}</Text> : null}
        {statusMessage ? <Text style={styles.okText}>{statusMessage}</Text> : null}

        <TouchableOpacity
          style={[styles.saveBtn, saving ? styles.disabled : null]}
          disabled={saving}
          onPress={() => {
            void handleSave();
          }}
        >
          <Text style={styles.saveBtnText}>
            {saving
              ? 'Salvataggio...'
              : editingId
                ? 'Aggiorna questo ricordo'
                : 'Aggiungi alla mia mappa dei ricordi'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Linea del tempo dei ricordi */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>3. I tuoi luoghi nel tempo ({memories.length})</Text>
        {memories.length === 0 ? (
          <Text style={styles.hint}>
            Nessun ricordo ancora segnato. Tocca la mappa qui sopra per fissare la prima tappa
            della tua storia con Tavolara.
          </Text>
        ) : (
          <View style={styles.timelineList}>
            {memories.map((mem) => {
              const certMeta = MEMORY_CERTAINTY_META[mem.certainty];
              const nearest = findNearestPoi(mem);
              return (
                <View key={mem.id} style={styles.memoryCard}>
                  <View style={styles.memoryHeader}>
                    <View style={styles.yearBadge}>
                      <Text style={styles.yearBadgeText}>
                        {mem.visited_year ?? (mem.period_label || 'Ricordo')}
                      </Text>
                    </View>
                    <View style={[styles.certMini, { backgroundColor: certMeta.bg }]}>
                      <Text style={[styles.certMiniText, { color: certMeta.color }]}>
                        {certMeta.label}
                      </Text>
                    </View>
                  </View>

                  <Text style={styles.memoryTitle}>{mem.title}</Text>
                  {mem.period_label && mem.visited_year ? (
                    <Text style={styles.memoryPeriod}>{mem.period_label}</Text>
                  ) : null}
                  {mem.memory_text ? (
                    <Text style={styles.memoryBody}>{mem.memory_text}</Text>
                  ) : null}
                  {mem.photo_notes ? (
                    <Text style={styles.photoNoteText}>📷 {mem.photo_notes}</Text>
                  ) : null}

                  {mem.photo_urls.length > 0 ? (
                    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                      <View style={styles.thumbRow}>
                        {mem.photo_urls.map((uri, i) => (
                          <Image
                            key={`${mem.id}-p-${i}`}
                            source={{ uri }}
                            style={styles.timelineThumb}
                          />
                        ))}
                      </View>
                    </ScrollView>
                  ) : null}

                  {nearest ? (
                    <Text style={styles.nearestHint}>
                      Luogo di oggi più vicino: {nearest.poi.name} (
                      {formatDistanceM(nearest.distanceM)})
                    </Text>
                  ) : null}

                  <View style={styles.memoryActions}>
                    <TouchableOpacity onPress={() => loadMemoryIntoForm(mem)}>
                      <Text style={styles.actionPrimary}>Mostra / Modifica</Text>
                    </TouchableOpacity>
                    {nearest ? (
                      <TouchableOpacity
                        onPress={() =>
                          navigation.navigate('PoiDetail', {
                            poiId: nearest.poi.id,
                            initialPoi: nearest.poi,
                          })
                        }
                      >
                        <Text style={styles.actionCompare}>Confronta con oggi</Text>
                      </TouchableOpacity>
                    ) : null}
                    <TouchableOpacity
                      onPress={() => {
                        void handleDelete(mem);
                      }}
                    >
                      <Text style={styles.actionDelete}>Elimina</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: '#faf6ef',
  },
  content: {
    padding: 12,
    paddingBottom: 40,
    maxWidth: 880,
    width: '100%',
    alignSelf: 'center',
    gap: 12,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroCard: {
    backgroundColor: '#fffbeb',
    borderWidth: 1,
    borderColor: '#fcd34d',
    borderRadius: 14,
    padding: 14,
    gap: 6,
  },
  heroTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: '#78350f',
  },
  heroSubtitle: {
    fontSize: 13,
    lineHeight: 19,
    color: '#713f12',
  },
  storagePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
    backgroundColor: '#fef3c7',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    alignSelf: 'flex-start',
  },
  storagePillText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#78350f',
  },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#ede4d3',
    gap: 8,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#1e293b',
  },
  hint: {
    fontSize: 13,
    color: '#57534e',
    lineHeight: 19,
  },
  miniHint: {
    fontSize: 12,
    color: '#78716c',
  },
  smallBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#d6d3d1',
    backgroundColor: '#f5f5f4',
  },
  smallBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#44403c',
  },
  cadastralOn: {
    backgroundColor: '#6b4f1d',
    borderColor: '#6b4f1d',
  },
  cadastralOnText: {
    color: '#ffffff',
  },
  poiStrip: {
    flexDirection: 'row',
    gap: 8,
    paddingVertical: 2,
  },
  poiRefChip: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: '#d6d3d1',
    backgroundColor: '#fafaf9',
  },
  poiRefChipActive: {
    backgroundColor: '#9a3412',
    borderColor: '#9a3412',
  },
  poiRefText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#44403c',
  },
  poiRefTextActive: {
    color: '#ffffff',
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
    color: '#44403c',
    marginTop: 6,
  },
  input: {
    borderWidth: 1,
    borderColor: '#d6d3d1',
    borderRadius: 8,
    paddingHorizontal: 11,
    paddingVertical: 9,
    fontSize: 14,
    backgroundColor: '#ffffff',
    color: '#1c1917',
  },
  textArea: {
    minHeight: 72,
    textAlignVertical: 'top',
  },
  rowTwo: {
    flexDirection: 'row',
    gap: 10,
  },
  col: {
    flex: 1,
    gap: 4,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  certChip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 99,
    borderWidth: 1.5,
    borderColor: '#d6d3d1',
    backgroundColor: '#ffffff',
  },
  certChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#44403c',
  },
  photoUploadBox: {
    marginTop: 4,
    gap: 8,
  },
  photoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: '#f59e0b',
    backgroundColor: '#fffbeb',
    borderRadius: 9,
    paddingVertical: 10,
  },
  photoBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#78350f',
  },
  thumbRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  thumbWrap: {
    position: 'relative',
  },
  thumb: {
    width: 84,
    height: 84,
    borderRadius: 8,
  },
  timelineThumb: {
    width: 110,
    height: 82,
    borderRadius: 8,
  },
  thumbRemove: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#dc2626',
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbRemoveText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '800',
  },
  saveBtn: {
    marginTop: 8,
    backgroundColor: '#9a3412',
    paddingVertical: 13,
    borderRadius: 10,
    alignItems: 'center',
  },
  saveBtnText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
  },
  disabled: {
    opacity: 0.6,
  },
  errorText: {
    color: '#b91c1c',
    backgroundColor: '#fef2f2',
    padding: 9,
    borderRadius: 8,
    fontSize: 13,
  },
  okText: {
    color: '#166534',
    backgroundColor: '#f0fdf4',
    padding: 9,
    borderRadius: 8,
    fontSize: 13,
    fontWeight: '600',
  },
  timelineList: {
    gap: 10,
  },
  memoryCard: {
    backgroundColor: '#fffdf7',
    borderWidth: 1,
    borderColor: '#e7dcc8',
    borderRadius: 10,
    padding: 12,
    gap: 5,
  },
  memoryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  yearBadge: {
    backgroundColor: '#78350f',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 99,
  },
  yearBadgeText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '800',
  },
  certMini: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 99,
  },
  certMiniText: {
    fontSize: 11,
    fontWeight: '700',
  },
  memoryTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#1c1917',
  },
  memoryPeriod: {
    fontSize: 12,
    color: '#78716c',
    fontWeight: '600',
  },
  memoryBody: {
    fontSize: 14,
    lineHeight: 20,
    color: '#44403c',
  },
  photoNoteText: {
    fontSize: 13,
    color: '#78350f',
    fontStyle: 'italic',
  },
  nearestHint: {
    fontSize: 12,
    color: '#0f766e',
    fontWeight: '600',
    marginTop: 2,
  },
  memoryActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 14,
    marginTop: 6,
  },
  actionPrimary: {
    fontSize: 13,
    fontWeight: '700',
    color: '#9a3412',
  },
  actionCompare: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0066cc',
  },
  actionDelete: {
    fontSize: 13,
    fontWeight: '700',
    color: '#dc2626',
  },
});
