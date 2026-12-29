import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import {
  MACRO_ZONE_META,
  MACRO_ZONE_ORDER,
  RECURRENCE_META,
  RECURRENCE_ORDER,
  SCENARIO_BLOCK_LABELS,
} from '../constants/scenarios';
import { useScenario } from '../contexts/ScenarioContext';

type Props = {
  memoryCount?: number;
  compact?: boolean;
  onOpenMemoryMap: () => void;
  onOpenScene3D: () => void;
  onOpenWeather: () => void;
};

export default function ScenarioContextCard({
  memoryCount = 0,
  compact = false,
  onOpenMemoryMap,
  onOpenScene3D,
  onOpenWeather,
}: Props) {
  const {
    macroZone,
    recurrence,
    activeFlow,
    setManualZone,
    setUserRecurrence,
  } = useScenario();
  const [pickerOpen, setPickerOpen] = useState(false);

  const isMemories = recurrence === 'past_memories';
  const zoneMeta = MACRO_ZONE_META[macroZone];
  const recMeta = RECURRENCE_META[recurrence];

  const handlePrimaryAction = () => {
    if (isMemories) {
      onOpenMemoryMap();
      return;
    }
    if (macroZone === 'far') {
      onOpenScene3D();
      return;
    }
    onOpenWeather();
  };

  const primaryLabel = isMemories
    ? memoryCount > 0
      ? `Mappa dei miei ricordi (${memoryCount})`
      : 'Apri Mappa dei miei ricordi'
    : macroZone === 'far'
      ? 'Esplora Tavolara 3D'
      : 'Controlla vento e mare';

  return (
    <View style={[styles.card, isMemories ? styles.cardMemories : null]}>
      <View style={styles.topRow}>
        <View style={styles.badgesRow}>
          <View style={[styles.badge, { backgroundColor: zoneMeta.bg }]}>
            <Text style={[styles.badgeText, { color: zoneMeta.color }]}>{zoneMeta.shortLabel}</Text>
          </View>
          <View style={[styles.badge, { backgroundColor: recMeta.bg }]}>
            <Text style={[styles.badgeText, { color: recMeta.color }]}>{recMeta.shortLabel}</Text>
          </View>
        </View>
        <TouchableOpacity
          onPress={() => setPickerOpen((v) => !v)}
          accessibilityRole="button"
        >
          <Text style={styles.changeLink}>{pickerOpen ? 'Chiudi' : 'Cambia profilo'}</Text>
        </TouchableOpacity>
      </View>

      <Text style={[styles.headline, isMemories ? styles.headlineMemories : null]}>
        {activeFlow.headline}
      </Text>
      {!compact ? <Text style={styles.subtitle}>{activeFlow.subtitle}</Text> : null}

      {!compact && activeFlow.priority_blocks.length > 0 ? (
        <View style={styles.blocksRow}>
          {activeFlow.priority_blocks.slice(0, 4).map((blockId, idx) => (
            <View key={blockId} style={styles.blockChip}>
              <Text style={styles.blockChipText}>
                {idx + 1}. {SCENARIO_BLOCK_LABELS[blockId] ?? blockId}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      <View style={styles.footerRow}>
        <TouchableOpacity
          style={[styles.primaryBtn, isMemories ? styles.primaryBtnMemories : null]}
          onPress={handlePrimaryAction}
          accessibilityRole="button"
        >
          <MaterialIcons
            name={isMemories ? 'photo-album' : macroZone === 'far' ? 'terrain' : 'air'}
            size={17}
            color="#ffffff"
          />
          <Text style={styles.primaryBtnText}>{primaryLabel}</Text>
        </TouchableOpacity>
      </View>

      {!compact && activeFlow.contextual_question ? (
        <Text style={styles.questionHint}>Domanda del momento: {activeFlow.contextual_question}</Text>
      ) : null}

      {pickerOpen ? (
        <View style={styles.pickerBox}>
          <Text style={styles.pickerLabel}>Dove ti trovi?</Text>
          <View style={styles.pickerRow}>
            {MACRO_ZONE_ORDER.map((z) => {
              const active = macroZone === z;
              return (
                <TouchableOpacity
                  key={z}
                  style={[styles.pickerChip, active ? styles.pickerChipActive : null]}
                  onPress={() => setManualZone(z)}
                >
                  <Text
                    style={[styles.pickerChipText, active ? styles.pickerChipTextActive : null]}
                  >
                    {MACRO_ZONE_META[z].shortLabel}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.pickerLabel}>Hai già visitato Tavolara?</Text>
          <View style={styles.pickerRow}>
            {RECURRENCE_ORDER.map((r) => {
              const active = recurrence === r;
              return (
                <TouchableOpacity
                  key={r}
                  style={[styles.pickerChip, active ? styles.pickerChipActive : null]}
                  onPress={() => setUserRecurrence(r)}
                >
                  <Text
                    style={[styles.pickerChipText, active ? styles.pickerChipTextActive : null]}
                  >
                    {RECURRENCE_META[r].label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 12,
    marginTop: 6,
    marginBottom: 4,
    backgroundColor: '#ffffff',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    padding: 11,
    gap: 6,
  },
  cardMemories: {
    backgroundColor: '#fffbeb',
    borderColor: '#fcd34d',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  badgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 99,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  changeLink: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0066cc',
  },
  headline: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0f172a',
  },
  headlineMemories: {
    color: '#78350f',
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 18,
    color: '#475569',
  },
  blocksRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
  },
  blockChip: {
    backgroundColor: '#f1f5f9',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 99,
  },
  blockChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#334155',
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#0066cc',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 9,
  },
  primaryBtnMemories: {
    backgroundColor: '#9a3412',
  },
  primaryBtnText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '700',
  },
  questionHint: {
    fontSize: 12,
    color: '#64748b',
    fontStyle: 'italic',
  },
  pickerBox: {
    marginTop: 4,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#e2e8f0',
    gap: 6,
  },
  pickerLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
  },
  pickerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  pickerChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: '#ffffff',
  },
  pickerChipActive: {
    backgroundColor: '#0f172a',
    borderColor: '#0f172a',
  },
  pickerChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#334155',
  },
  pickerChipTextActive: {
    color: '#ffffff',
  },
});
