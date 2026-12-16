import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { OcchioHistoryPoint } from '../data/occhio';

type Props = {
  points: OcchioHistoryPoint[];
};

function hourLabel(iso: string): string {
  return new Date(iso).toLocaleTimeString('it-IT', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Rome',
  });
}

export default function HistoryChart({ points }: Props) {
  const max = Math.max(8, ...points.map((point) => point.wind_speed_kn ?? 0));

  return (
    <View style={styles.box}>
      <Text style={styles.title}>Vento nelle ultime ore</Text>
      {points.length === 0 ? (
        <Text style={styles.empty}>Ancora nessuno storico.</Text>
      ) : (
        <View style={styles.row}>
          {points.map((point) => {
            const knots = point.wind_speed_kn ?? 0;
            return (
              <View key={point.computed_at} style={styles.column}>
                <Text style={styles.value}>{knots.toLocaleString('it-IT', { maximumFractionDigits: 0 })}</Text>
                <View style={styles.track}>
                  <View style={[styles.bar, { height: Math.max(4, (knots / max) * 72) }]} />
                </View>
                <Text style={styles.hour}>{hourLabel(point.computed_at)}</Text>
              </View>
            );
          })}
        </View>
      )}
      <Text style={styles.unit}>Altezza delle barre in nodi.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    backgroundColor: '#ffffff',
    padding: 16,
    marginBottom: 10,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 12,
  },
  empty: {
    color: '#666',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  column: {
    flex: 1,
    alignItems: 'center',
  },
  value: {
    fontSize: 12,
    color: '#333',
    marginBottom: 4,
  },
  track: {
    height: 72,
    width: '100%',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  bar: {
    width: 18,
    maxWidth: '70%',
    backgroundColor: '#0066cc',
    borderRadius: 4,
  },
  hour: {
    marginTop: 6,
    fontSize: 11,
    color: '#666',
  },
  unit: {
    marginTop: 8,
    fontSize: 12,
    color: '#777',
  },
});
