import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { PoiCompleteness } from '../constants/poiRich';

type Props = {
  completeness: PoiCompleteness;
  compact?: boolean;
};

export default function PoiCompletenessBar({ completeness, compact = false }: Props) {
  const pct = Math.round((completeness.filled / Math.max(1, completeness.total)) * 100);

  return (
    <View style={[styles.container, compact ? styles.containerCompact : null]}>
      <View style={styles.header}>
        <Text style={styles.title}>
          Completezza scheda: {completeness.filled}/{completeness.total}
        </Text>
        <Text style={styles.percent}>{pct}%</Text>
      </View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${pct}%` }]} />
      </View>
      {!compact ? (
        <View style={styles.chips}>
          {completeness.items.map((item) => (
            <View
              key={item.key}
              style={[styles.chip, item.done ? styles.chipDone : styles.chipMissing]}
            >
              <Text style={[styles.chipText, item.done ? styles.chipTextDone : styles.chipTextMissing]}>
                {item.done ? '✓ ' : '○ '}
                {item.label}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 10,
    padding: 10,
  },
  containerCompact: {
    padding: 8,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  title: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1e293b',
  },
  percent: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0f766e',
  },
  track: {
    height: 7,
    backgroundColor: '#e2e8f0',
    borderRadius: 99,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    backgroundColor: '#0f766e',
    borderRadius: 99,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 8,
  },
  chip: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 99,
    borderWidth: 1,
  },
  chipDone: {
    backgroundColor: '#ecfdf5',
    borderColor: '#a7f3d0',
  },
  chipMissing: {
    backgroundColor: '#ffffff',
    borderColor: '#cbd5e1',
  },
  chipText: {
    fontSize: 11,
    fontWeight: '600',
  },
  chipTextDone: {
    color: '#065f46',
  },
  chipTextMissing: {
    color: '#64748b',
  },
});
