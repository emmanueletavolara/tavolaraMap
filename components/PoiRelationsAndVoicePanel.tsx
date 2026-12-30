import React, { useMemo, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { CATEGORY_ICONS } from '../constants/categories';
import {
  DIFFICULTY_LEVELS,
  DIFFICULTY_META,
  RELATION_TYPE_META,
  RELATION_TYPES,
} from '../constants/poiRich';
import {
  POI,
  PoiRelation,
  PoiRelationInput,
  PoiRelationType,
  PoiRouteDifficulty,
  PoiVoiceNote,
  PoiVoiceNoteInput,
} from '../types/poi';
import { formatDistanceM, haversineDistanceM } from '../utils/geometry';

type Props = {
  poiId: string | null;
  currentCoord: { latitude: number; longitude: number };
  allPois: POI[];
  relations: PoiRelation[];
  relationsAvailable: boolean;
  voiceNotes: PoiVoiceNote[];
  voiceNotesAvailable: boolean;
  isEditor: boolean;
  onAddRelation: (input: PoiRelationInput) => Promise<void>;
  onDeleteRelation: (relationId: string) => Promise<void>;
  onAddVoiceNote: (input: PoiVoiceNoteInput) => Promise<void>;
  onDeleteVoiceNote: (noteId: string) => Promise<void>;
};

export default function PoiRelationsAndVoicePanel({
  poiId,
  currentCoord,
  allPois,
  relations,
  relationsAvailable,
  voiceNotes,
  voiceNotesAvailable,
  isEditor,
  onAddRelation,
  onDeleteRelation,
  onAddVoiceNote,
  onDeleteVoiceNote,
}: Props) {
  const [targetPoiId, setTargetPoiId] = useState<string>('');
  const [relationType, setRelationType] = useState<PoiRelationType>('percorso_piedi');
  const [distanceText, setDistanceText] = useState('');
  const [durationText, setDurationText] = useState('');
  const [elevationText, setElevationText] = useState('');
  const [difficulty, setDifficulty] = useState<PoiRouteDifficulty | null>(null);
  const [relationNotes, setRelationNotes] = useState('');
  const [savingRelation, setSavingRelation] = useState(false);
  const [relationError, setRelationError] = useState('');

  const [noteTitle, setNoteTitle] = useState('');
  const [noteTranscript, setNoteTranscript] = useState('');
  const [noteSummary, setNoteSummary] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [noteError, setNoteError] = useState('');

  const otherPoisWithDistance = useMemo(() => {
    return allPois
      .filter((item) => item.id !== poiId)
      .map((item) => ({
        poi: item,
        distanceM: haversineDistanceM(currentCoord, {
          latitude: item.latitude,
          longitude: item.longitude,
        }),
      }))
      .sort((a, b) => a.distanceM - b.distanceM);
  }, [allPois, currentCoord, poiId]);

  const poiById = useMemo(() => {
    const map = new Map<string, POI>();
    for (const item of allPois) {
      map.set(item.id, item);
    }
    return map;
  }, [allPois]);

  const handleQuickPickTarget = (id: string, approxDistanceM: number) => {
    setTargetPoiId(id);
    if (!distanceText.trim()) {
      setDistanceText(String(approxDistanceM));
    }
  };

  const handleCreateRelation = async () => {
    setRelationError('');
    if (!poiId) {
      setRelationError('Salva prima questo punto per poterlo collegare agli altri POI.');
      return;
    }
    if (!targetPoiId) {
      setRelationError('Seleziona un altro POI da collegare.');
      return;
    }

    const parseOptionalInt = (val: string): number | null => {
      const cleaned = val.trim();
      if (!cleaned) return null;
      const n = Number(cleaned.replace(',', '.'));
      return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
    };

    setSavingRelation(true);
    try {
      await onAddRelation({
        from_poi_id: poiId,
        to_poi_id: targetPoiId,
        relation_type: relationType,
        distance_m: parseOptionalInt(distanceText),
        duration_min: parseOptionalInt(durationText),
        elevation_gain_m: parseOptionalInt(elevationText),
        difficulty,
        notes: relationNotes,
      });
      setTargetPoiId('');
      setDistanceText('');
      setDurationText('');
      setElevationText('');
      setDifficulty(null);
      setRelationNotes('');
    } catch (err) {
      setRelationError(err instanceof Error ? err.message : 'Impossibile salvare la relazione.');
    } finally {
      setSavingRelation(false);
    }
  };

  const handleCreateVoiceNote = async () => {
    setNoteError('');
    if (!poiId) {
      setNoteError('Salva prima questo punto per collegargli una nota vocale.');
      return;
    }
    if (!noteTranscript.trim()) {
      setNoteError('Scrivi o incolla la trascrizione del vocale.');
      return;
    }

    setSavingNote(true);
    try {
      await onAddVoiceNote({
        poi_id: poiId,
        title: noteTitle,
        transcript: noteTranscript,
        analysis_summary: noteSummary,
        source_channel: 'v2_editor',
      });
      setNoteTitle('');
      setNoteTranscript('');
      setNoteSummary('');
    } catch (err) {
      setNoteError(err instanceof Error ? err.message : 'Impossibile salvare la nota vocale.');
    } finally {
      setSavingNote(false);
    }
  };

  return (
    <View style={styles.container}>
      {/* Percorsi e relazioni */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>5. Percorsi e relazioni con altri POI ({relations.length})</Text>
        <Text style={styles.hint}>
          Le distanze in linea d’aria si calcolano da sole. Qui puoi registrare i percorsi reali a
          piedi o via mare, i servizi collegati e le alternative meteo.
        </Text>

        {!poiId ? (
          <Text style={styles.notice}>
            Salva prima il punto (anche come Bozza), poi potrai collegarlo agli altri luoghi.
          </Text>
        ) : !relationsAvailable ? (
          <Text style={styles.notice}>
            La tabella delle relazioni sarà attiva appena la migrazione della PR verrà applicata su
            Supabase.
          </Text>
        ) : (
          <>
            {relations.length > 0 ? (
              <View style={styles.listGap}>
                {relations.map((rel) => {
                  const isOutgoing = rel.from_poi_id === poiId;
                  const otherId = isOutgoing ? rel.to_poi_id : rel.from_poi_id;
                  const other = poiById.get(otherId);
                  const meta = RELATION_TYPE_META[rel.relation_type];
                  return (
                    <View key={rel.id} style={styles.itemRow}>
                      <View style={styles.itemContent}>
                        <Text style={[styles.itemType, { color: meta.color }]}>
                          {isOutgoing ? meta.label : meta.inverseLabel}
                        </Text>
                        <Text style={styles.itemTitle}>
                          {other ? `${CATEGORY_ICONS[other.category]} ${other.name}` : 'POI collegato'}
                        </Text>
                        <Text style={styles.itemMeta}>
                          {[
                            rel.distance_m != null ? formatDistanceM(rel.distance_m) : null,
                            rel.duration_min != null ? `${rel.duration_min} min` : null,
                            rel.elevation_gain_m != null ? `+${rel.elevation_gain_m} m` : null,
                            rel.difficulty ? DIFFICULTY_META[rel.difficulty].label : null,
                          ]
                            .filter(Boolean)
                            .join(' · ') || 'Collegamento diretto'}
                        </Text>
                        {rel.notes ? <Text style={styles.itemNotes}>{rel.notes}</Text> : null}
                      </View>
                      {isEditor ? (
                        <TouchableOpacity
                          style={styles.deleteMini}
                          onPress={() => {
                            void onDeleteRelation(rel.id);
                          }}
                          accessibilityLabel="Elimina relazione"
                        >
                          <MaterialIcons name="delete-outline" size={20} color="#dc2626" />
                        </TouchableOpacity>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            ) : null}

            {otherPoisWithDistance.length > 0 ? (
              <View style={styles.subBlock}>
                <Text style={styles.label}>POI vicini (tocca per collegare)</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <View style={styles.horizontalRow}>
                    {otherPoisWithDistance.slice(0, 10).map(({ poi, distanceM }) => {
                      const active = targetPoiId === poi.id;
                      return (
                        <TouchableOpacity
                          key={poi.id}
                          style={[styles.targetChip, active ? styles.targetChipActive : null]}
                          onPress={() => handleQuickPickTarget(poi.id, distanceM)}
                        >
                          <Text
                            style={[
                              styles.targetChipTitle,
                              active ? styles.targetChipTitleActive : null,
                            ]}
                          >
                            {CATEGORY_ICONS[poi.category]} {poi.name}
                          </Text>
                          <Text
                            style={[
                              styles.targetChipDist,
                              active ? styles.targetChipTitleActive : null,
                            ]}
                          >
                            ~{formatDistanceM(distanceM)}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </ScrollView>

                <Text style={styles.label}>Tipo di relazione</Text>
                <View style={styles.chipsWrap}>
                  {RELATION_TYPES.map((type) => {
                    const active = relationType === type;
                    const meta = RELATION_TYPE_META[type];
                    return (
                      <TouchableOpacity
                        key={type}
                        style={[
                          styles.chip,
                          active ? { backgroundColor: meta.color, borderColor: meta.color } : null,
                        ]}
                        onPress={() => setRelationType(type)}
                      >
                        <Text style={[styles.chipText, active ? styles.chipTextActive : null]}>
                          {meta.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <View style={styles.metricsRow}>
                  <View style={styles.metricCol}>
                    <Text style={styles.label}>Distanza (m)</Text>
                    <TextInput
                      style={styles.input}
                      value={distanceText}
                      onChangeText={setDistanceText}
                      keyboardType="numeric"
                      placeholder="es. 650"
                    />
                  </View>
                  <View style={styles.metricCol}>
                    <Text style={styles.label}>Tempo (min)</Text>
                    <TextInput
                      style={styles.input}
                      value={durationText}
                      onChangeText={setDurationText}
                      keyboardType="numeric"
                      placeholder="es. 20"
                    />
                  </View>
                  <View style={styles.metricCol}>
                    <Text style={styles.label}>Dislivello (m)</Text>
                    <TextInput
                      style={styles.input}
                      value={elevationText}
                      onChangeText={setElevationText}
                      keyboardType="numeric"
                      placeholder="es. 120"
                    />
                  </View>
                </View>

                <Text style={styles.label}>Difficoltà (opzionale)</Text>
                <View style={styles.chipsWrap}>
                  {DIFFICULTY_LEVELS.map((lvl) => {
                    const active = difficulty === lvl;
                    const meta = DIFFICULTY_META[lvl];
                    return (
                      <TouchableOpacity
                        key={lvl}
                        style={[
                          styles.chip,
                          active ? { backgroundColor: meta.bg, borderColor: meta.color } : null,
                        ]}
                        onPress={() => setDifficulty(active ? null : lvl)}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            active ? { color: meta.color, fontWeight: '700' } : null,
                          ]}
                        >
                          {meta.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <Text style={styles.label}>Note sul percorso o collegamento</Text>
                <TextInput
                  style={styles.input}
                  value={relationNotes}
                  onChangeText={setRelationNotes}
                  placeholder="Es. Sentiero panoramico sul lato nord, scarpe chiuse"
                />

                {relationError ? <Text style={styles.errorText}>{relationError}</Text> : null}

                <TouchableOpacity
                  style={[styles.secondaryBtn, savingRelation ? styles.disabled : null]}
                  disabled={savingRelation}
                  onPress={() => {
                    void handleCreateRelation();
                  }}
                >
                  <Text style={styles.secondaryBtnText}>
                    {savingRelation ? 'Salvataggio...' : '+ Collega POI'}
                  </Text>
                </TouchableOpacity>
              </View>
            ) : (
              <Text style={styles.notice}>
                Inserisci almeno un secondo POI per iniziare a creare percorsi e relazioni.
              </Text>
            )}
          </>
        )}
      </View>

      {/* Archivio privato note vocali (Strategia C) */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>
          6. Racconti vocali e analisi con TavolaraMap ({voiceNotes.length})
        </Text>
        <Text style={styles.hint}>
          Flusso Strategia C: manda una registrazione vocale o detta nella chat di TavolaraMap per
          analizzare insieme i 9 campi. Le trascrizioni restano private (visibili solo a te editor)
          per non perdere nessun dettaglio o aneddoto.
        </Text>

        {!poiId ? (
          <Text style={styles.notice}>
            Salva prima questo punto (anche come Bozza) per archiviare qui le sue trascrizioni vocali.
          </Text>
        ) : !voiceNotesAvailable ? (
          <Text style={styles.notice}>
            L’archivio delle note vocali sarà attivo appena la migrazione della PR verrà applicata su
            Supabase.
          </Text>
        ) : (
          <>
            {voiceNotes.length > 0 ? (
              <View style={styles.listGap}>
                {voiceNotes.map((note) => (
                  <View key={note.id} style={styles.noteCard}>
                    <View style={styles.noteHeader}>
                      <Text style={styles.noteTitle}>
                        {note.title || 'Nota vocale'} ·{' '}
                        {new Date(note.recorded_at).toLocaleDateString('it-IT')}
                      </Text>
                      {isEditor ? (
                        <TouchableOpacity
                          onPress={() => {
                            void onDeleteVoiceNote(note.id);
                          }}
                          accessibilityLabel="Elimina nota vocale"
                        >
                          <MaterialIcons name="delete-outline" size={19} color="#dc2626" />
                        </TouchableOpacity>
                      ) : null}
                    </View>
                    {note.analysis_summary ? (
                      <Text style={styles.noteSummary}>{note.analysis_summary}</Text>
                    ) : null}
                    <Text style={styles.noteTranscript}>{note.transcript}</Text>
                  </View>
                ))}
              </View>
            ) : null}

            <Text style={styles.label}>Titolo nota (opzionale)</Text>
            <TextInput
              style={styles.input}
              value={noteTitle}
              onChangeText={setNoteTitle}
              placeholder="Es. Vocale dallo Spalmatore, note vento Maestrale"
            />

            <Text style={styles.label}>Trascrizione del racconto vocale</Text>
            <TextInput
              style={[styles.input, styles.textArea]}
              value={noteTranscript}
              onChangeText={setNoteTranscript}
              placeholder="Incolla qui la trascrizione del vocale o scrivi gli appunti dettati sul campo..."
              multiline
              numberOfLines={3}
            />

            <Text style={styles.label}>Sintesi dell’analisi condivisa (opzionale)</Text>
            <TextInput
              style={styles.input}
              value={noteSummary}
              onChangeText={setNoteSummary}
              placeholder="Es. Estratti storia, terreno sabbioso, riparo da Maestrale"
            />

            {noteError ? <Text style={styles.errorText}>{noteError}</Text> : null}

            <TouchableOpacity
              style={[styles.secondaryBtn, savingNote ? styles.disabled : null]}
              disabled={savingNote}
              onPress={() => {
                void handleCreateVoiceNote();
              }}
            >
              <Text style={styles.secondaryBtnText}>
                {savingNote ? 'Salvataggio...' : '+ Salva nota vocale privata'}
              </Text>
            </TouchableOpacity>
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 12,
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
  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#111827',
  },
  hint: {
    fontSize: 13,
    color: '#4b5563',
    lineHeight: 19,
  },
  notice: {
    fontSize: 13,
    color: '#64748b',
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 8,
    padding: 10,
  },
  listGap: {
    gap: 8,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 10,
    padding: 10,
    gap: 8,
  },
  itemContent: {
    flex: 1,
    gap: 2,
  },
  itemType: {
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  itemTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0f172a',
  },
  itemMeta: {
    fontSize: 12,
    color: '#475569',
    fontWeight: '600',
  },
  itemNotes: {
    fontSize: 12,
    color: '#64748b',
    marginTop: 2,
  },
  deleteMini: {
    padding: 4,
  },
  subBlock: {
    marginTop: 4,
    gap: 6,
  },
  horizontalRow: {
    flexDirection: 'row',
    gap: 8,
    paddingVertical: 2,
  },
  targetChip: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: '#f8fafc',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  targetChipActive: {
    borderColor: '#0066cc',
    backgroundColor: '#0066cc',
  },
  targetChipTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0f172a',
  },
  targetChipDist: {
    fontSize: 11,
    color: '#64748b',
    marginTop: 2,
  },
  targetChipTitleActive: {
    color: '#ffffff',
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: '#ffffff',
  },
  chipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#334155',
  },
  chipTextActive: {
    color: '#ffffff',
    fontWeight: '700',
  },
  metricsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  metricCol: {
    flex: 1,
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
    color: '#374151',
    marginTop: 6,
    marginBottom: 4,
  },
  input: {
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 8,
    paddingHorizontal: 11,
    paddingVertical: 9,
    fontSize: 14,
    backgroundColor: '#ffffff',
    color: '#111827',
  },
  textArea: {
    minHeight: 74,
    textAlignVertical: 'top',
  },
  secondaryBtn: {
    marginTop: 8,
    backgroundColor: '#0f766e',
    paddingVertical: 11,
    borderRadius: 9,
    alignItems: 'center',
  },
  secondaryBtnText: {
    color: '#ffffff',
    fontWeight: '700',
    fontSize: 14,
  },
  disabled: {
    opacity: 0.6,
  },
  errorText: {
    color: '#b91c1c',
    backgroundColor: '#fef2f2',
    padding: 8,
    borderRadius: 8,
    fontSize: 13,
  },
  noteCard: {
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 10,
    padding: 10,
    gap: 4,
  },
  noteHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  noteTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0f172a',
    flex: 1,
  },
  noteSummary: {
    fontSize: 12,
    fontWeight: '600',
    color: '#0f766e',
  },
  noteTranscript: {
    fontSize: 13,
    lineHeight: 19,
    color: '#334155',
  },
});
