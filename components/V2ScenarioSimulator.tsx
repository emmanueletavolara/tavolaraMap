import React, { useEffect, useState } from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import {
  ALL_SCENARIO_BLOCKS,
  MACRO_ZONE_META,
  MACRO_ZONE_ORDER,
  RECURRENCE_META,
  RECURRENCE_ORDER,
  SCENARIO_BLOCK_LABELS,
} from '../constants/scenarios';
import { useScenario } from '../contexts/ScenarioContext';

type Props = {
  canPersistToDb: boolean;
  onOpenMemoryMap?: () => void;
};

export default function V2ScenarioSimulator({ canPersistToDb, onOpenMemoryMap }: Props) {
  const {
    macroZone,
    recurrence,
    autoDetectedZone,
    isSimulating,
    activeFlow,
    setSimulatedScenario,
    resetSimulation,
    updateScenarioFlow,
  } = useScenario();

  const [expanded, setExpanded] = useState(false);
  const [editingFlow, setEditingFlow] = useState(false);
  const [headlineDraft, setHeadlineDraft] = useState(activeFlow.headline);
  const [subtitleDraft, setSubtitleDraft] = useState(activeFlow.subtitle);
  const [questionDraft, setQuestionDraft] = useState(activeFlow.contextual_question);
  const [blocksDraft, setBlocksDraft] = useState<string[]>(activeFlow.priority_blocks);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    setHeadlineDraft(activeFlow.headline);
    setSubtitleDraft(activeFlow.subtitle);
    setQuestionDraft(activeFlow.contextual_question);
    setBlocksDraft(activeFlow.priority_blocks);
    setFeedback('');
    setErrorMsg('');
  }, [activeFlow]);

  const zoneMeta = MACRO_ZONE_META[macroZone];
  const recMeta = RECURRENCE_META[recurrence];

  const toggleBlock = (blockId: string) => {
    setBlocksDraft((current) => {
      if (current.includes(blockId)) {
        return current.filter((b) => b !== blockId);
      }
      return [...current, blockId];
    });
  };

  const moveBlockUp = (index: number) => {
    if (index <= 0) return;
    setBlocksDraft((current) => {
      const copy = [...current];
      const temp = copy[index - 1];
      copy[index - 1] = copy[index];
      copy[index] = temp;
      return copy;
    });
  };

  const handleSaveFlow = async () => {
    setErrorMsg('');
    setFeedback('');
    if (!headlineDraft.trim()) {
      setErrorMsg('Inserisci un titolo per questo scenario.');
      return;
    }

    setSaving(true);
    try {
      await updateScenarioFlow(
        {
          ...activeFlow,
          headline: headlineDraft.trim(),
          subtitle: subtitleDraft.trim(),
          contextual_question: questionDraft.trim(),
          priority_blocks: blocksDraft,
        },
        canPersistToDb
      );
      setFeedback(
        canPersistToDb
          ? 'Regia scenario aggiornata su Supabase.'
          : 'Regia scenario aggiornata in anteprima locale.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Salvataggio regia non riuscito.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.container}>
      <TouchableOpacity
        style={styles.headerBar}
        onPress={() => setExpanded((v) => !v)}
        accessibilityRole="button"
      >
        <View style={styles.headerLeft}>
          <MaterialIcons name="tune" size={18} color="#7c2d12" />
          <Text style={styles.headerTitle}>Simulatore V2</Text>
          <View style={[styles.pill, { backgroundColor: zoneMeta.bg }]}>
            <Text style={[styles.pillText, { color: zoneMeta.color }]}>{zoneMeta.shortLabel}</Text>
          </View>
          <View style={[styles.pill, { backgroundColor: recMeta.bg }]}>
            <Text style={[styles.pillText, { color: recMeta.color }]}>{recMeta.shortLabel}</Text>
          </View>
          {isSimulating ? <Text style={styles.simTag}>SIM</Text> : null}
        </View>
        <MaterialIcons
          name={expanded ? 'expand-less' : 'expand-more'}
          size={20}
          color="#7c2d12"
        />
      </TouchableOpacity>

      {expanded ? (
        <View style={styles.body}>
          <Text style={styles.groupLabel}>1. Macro-posizione geografica</Text>
          <View style={styles.chipRow}>
            {MACRO_ZONE_ORDER.map((zone) => {
              const meta = MACRO_ZONE_META[zone];
              const active = macroZone === zone;
              return (
                <TouchableOpacity
                  key={zone}
                  style={[
                    styles.choiceChip,
                    active ? { backgroundColor: meta.color, borderColor: meta.color } : null,
                  ]}
                  onPress={() => setSimulatedScenario(zone, recurrence)}
                  accessibilityRole="button"
                >
                  <Text style={[styles.choiceTitle, active ? styles.choiceTextActive : null]}>
                    {meta.shortLabel}
                  </Text>
                  <Text style={[styles.choiceSub, active ? styles.choiceSubActive : null]}>
                    {meta.rangeHint}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.groupLabel}>2. Livello di ricorrenza utente</Text>
          <View style={styles.chipRow}>
            {RECURRENCE_ORDER.map((rec) => {
              const meta = RECURRENCE_META[rec];
              const active = recurrence === rec;
              return (
                <TouchableOpacity
                  key={rec}
                  style={[
                    styles.choiceChip,
                    active ? { backgroundColor: meta.color, borderColor: meta.color } : null,
                  ]}
                  onPress={() => setSimulatedScenario(macroZone, rec)}
                  accessibilityRole="button"
                >
                  <Text style={[styles.choiceTitle, active ? styles.choiceTextActive : null]}>
                    {meta.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={styles.actionsStrip}>
            {isSimulating ? (
              <TouchableOpacity style={styles.ghostBtn} onPress={resetSimulation}>
                <Text style={styles.ghostBtnText}>
                  Torna a GPS reale ({MACRO_ZONE_META[autoDetectedZone].shortLabel})
                </Text>
              </TouchableOpacity>
            ) : null}

            {recurrence === 'past_memories' && onOpenMemoryMap ? (
              <TouchableOpacity style={styles.amberBtn} onPress={onOpenMemoryMap}>
                <MaterialIcons name="photo-album" size={16} color="#ffffff" />
                <Text style={styles.amberBtnText}>Apri Mappa Ricordi</Text>
              </TouchableOpacity>
            ) : null}

            <TouchableOpacity
              style={styles.ghostBtn}
              onPress={() => setEditingFlow((v) => !v)}
            >
              <Text style={styles.ghostBtnText}>
                {editingFlow ? 'Chiudi regia manuale' : 'Modifica regia scenario'}
              </Text>
            </TouchableOpacity>
          </View>

          {editingFlow ? (
            <View style={styles.editorBox}>
              <Text style={styles.editorTitle}>
                Regia manuale: {zoneMeta.shortLabel} × {recMeta.shortLabel}
              </Text>
              <Text style={styles.fieldLabel}>Titolo vista</Text>
              <TextInput
                style={styles.input}
                value={headlineDraft}
                onChangeText={setHeadlineDraft}
              />

              <Text style={styles.fieldLabel}>Sottotitolo</Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                value={subtitleDraft}
                onChangeText={setSubtitleDraft}
                multiline
                numberOfLines={2}
              />

              <Text style={styles.fieldLabel}>Domanda progressiva (profilo)</Text>
              <TextInput
                style={styles.input}
                value={questionDraft}
                onChangeText={setQuestionDraft}
              />

              <Text style={styles.fieldLabel}>Ordine dei blocchi (tocca ↑ per salire)</Text>
              <View style={styles.orderList}>
                {blocksDraft.map((blockId, idx) => (
                  <View key={blockId} style={styles.orderItem}>
                    <Text style={styles.orderText}>
                      {idx + 1}. {SCENARIO_BLOCK_LABELS[blockId] ?? blockId}
                    </Text>
                    <View style={styles.orderBtns}>
                      {idx > 0 ? (
                        <TouchableOpacity
                          style={styles.miniAction}
                          onPress={() => moveBlockUp(idx)}
                        >
                          <Text style={styles.miniActionText}>↑</Text>
                        </TouchableOpacity>
                      ) : null}
                      <TouchableOpacity
                        style={styles.miniAction}
                        onPress={() => toggleBlock(blockId)}
                      >
                        <Text style={styles.miniActionDanger}>✕</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ))}
              </View>

              <Text style={styles.fieldLabel}>Aggiungi altri blocchi disponibili</Text>
              <View style={styles.chipRow}>
                {ALL_SCENARIO_BLOCKS.filter((id) => !blocksDraft.includes(id)).map((blockId) => (
                  <TouchableOpacity
                    key={blockId}
                    style={styles.addChip}
                    onPress={() => toggleBlock(blockId)}
                  >
                    <Text style={styles.addChipText}>+ {SCENARIO_BLOCK_LABELS[blockId]}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}
              {feedback ? <Text style={styles.okText}>{feedback}</Text> : null}

              <TouchableOpacity
                style={[styles.saveFlowBtn, saving ? styles.disabled : null]}
                disabled={saving}
                onPress={() => {
                  void handleSaveFlow();
                }}
              >
                <Text style={styles.saveFlowBtnText}>
                  {saving ? 'Salvataggio...' : 'Salva sequenza di questo scenario'}
                </Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginHorizontal: 12,
    marginTop: 6,
    marginBottom: 4,
    backgroundColor: '#fff7ed',
    borderWidth: 1,
    borderColor: '#fdba74',
    borderRadius: 12,
    overflow: 'hidden',
  },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    flex: 1,
  },
  headerTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#7c2d12',
  },
  pill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 99,
  },
  pillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  simTag: {
    fontSize: 10,
    fontWeight: '800',
    color: '#ffffff',
    backgroundColor: '#ea580c',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    overflow: 'hidden',
  },
  body: {
    paddingHorizontal: 10,
    paddingBottom: 10,
    borderTopWidth: 1,
    borderTopColor: '#fed7aa',
    backgroundColor: '#ffffff',
    gap: 8,
  },
  groupLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
    marginTop: 6,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  choiceChip: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: '#f8fafc',
  },
  choiceTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0f172a',
  },
  choiceSub: {
    fontSize: 10,
    color: '#64748b',
  },
  choiceTextActive: {
    color: '#ffffff',
  },
  choiceSubActive: {
    color: '#ffffffcc',
  },
  actionsStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  ghostBtn: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: '#f8fafc',
  },
  ghostBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
  },
  amberBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: '#9a3412',
  },
  amberBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#ffffff',
  },
  editorBox: {
    marginTop: 4,
    padding: 10,
    borderRadius: 10,
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    gap: 6,
  },
  editorTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0f172a',
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
    marginTop: 4,
  },
  input: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 13,
    backgroundColor: '#ffffff',
    color: '#0f172a',
  },
  textArea: {
    minHeight: 54,
    textAlignVertical: 'top',
  },
  orderList: {
    gap: 4,
  },
  orderItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  orderText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#1e293b',
  },
  orderBtns: {
    flexDirection: 'row',
    gap: 8,
  },
  miniAction: {
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  miniActionText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0066cc',
  },
  miniActionDanger: {
    fontSize: 12,
    fontWeight: '800',
    color: '#dc2626',
  },
  addChip: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: '#ffffff',
  },
  addChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#334155',
  },
  saveFlowBtn: {
    marginTop: 6,
    backgroundColor: '#0066cc',
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
  },
  saveFlowBtnText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '700',
  },
  disabled: {
    opacity: 0.6,
  },
  errorText: {
    fontSize: 12,
    color: '#b91c1c',
  },
  okText: {
    fontSize: 12,
    color: '#166534',
    fontWeight: '700',
  },
});
