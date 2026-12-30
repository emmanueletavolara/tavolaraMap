import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { loadMarineSnapshot, MarineSnapshot } from '../data/marine';
import { windCardinal } from '../data/occhio';

export default function MarineSection() {
  const [marine, setMarine] = useState<MarineSnapshot | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    void loadMarineSnapshot()
      .then((snap) => {
        if (active) setMarine(snap);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading && !marine) {
    return null;
  }

  if (!marine) {
    return (
      <View style={styles.card}>
        <Text style={styles.title}>Correnti, marea e fondali</Text>
        <Text style={styles.muted}>Dati marini dal vivo temporaneamente non disponibili.</Text>
      </View>
    );
  }

  const trendLabel =
    marine.tideTrend === 'rising'
      ? 'In salita ↑'
      : marine.tideTrend === 'falling'
        ? 'In discesa ↓'
        : 'Stabile →';

  const relCmText =
    marine.tideRelativeCm != null
      ? `${marine.tideRelativeCm >= 0 ? '+' : ''}${marine.tideRelativeCm} cm`
      : 'n.d.';

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Correnti, marea e temperatura del mare</Text>

      <View style={styles.grid}>
        <View style={styles.cell}>
          <Text style={styles.cellLabel}>Corrente marina</Text>
          <Text style={styles.cellValue}>
            {marine.currentSpeedKn != null
              ? `${marine.currentSpeedKn.toLocaleString('it-IT', { maximumFractionDigits: 1 })} nodi`
              : 'n.d.'}
          </Text>
          <Text style={styles.cellSub}>
            {marine.currentDirectionDeg != null
              ? `Verso ${marine.currentDirectionCardinal} (${Math.round(marine.currentDirectionDeg)}°)`
              : 'Direzione n.d.'}
          </Text>
        </View>

        <View style={styles.cell}>
          <Text style={styles.cellLabel}>Marea adesso</Text>
          <Text style={styles.cellValue}>{relCmText}</Text>
          <Text style={styles.cellSub}>{trendLabel}</Text>
        </View>

        <View style={styles.cell}>
          <Text style={styles.cellLabel}>Acqua del mare</Text>
          <Text style={styles.cellValue}>
            {marine.seaTempC != null
              ? `${marine.seaTempC.toLocaleString('it-IT', { maximumFractionDigits: 1 })} °C`
              : 'n.d.'}
          </Text>
          <Text style={styles.cellSub}>Superficie Tavolara</Text>
        </View>

        <View style={styles.cell}>
          <Text style={styles.cellLabel}>Onda</Text>
          <Text style={styles.cellValue}>
            {marine.waveHeightM != null
              ? `${marine.waveHeightM.toLocaleString('it-IT', { maximumFractionDigits: 2 })} m`
              : 'n.d.'}
          </Text>
          <Text style={styles.cellSub}>
            {marine.wavePeriodS != null ? `Periodo ${marine.wavePeriodS.toFixed(1)} s` : ''}
            {marine.waveDirectionDeg != null ? ` · da ${windCardinal(marine.waveDirectionDeg)}` : ''}
          </Text>
        </View>
      </View>

      <View style={styles.tideStrip}>
        {marine.nextHighTide ? (
          <Text style={styles.tideText}>
            ▲ Prossima alta marea: <Text style={styles.bold}>{marine.nextHighTide.timeLabel}</Text>{' '}
            ({marine.nextHighTide.relativeCm >= 0 ? '+' : ''}
            {marine.nextHighTide.relativeCm} cm)
          </Text>
        ) : null}
        {marine.nextLowTide ? (
          <Text style={styles.tideText}>
            ▼ Prossima bassa marea: <Text style={styles.bold}>{marine.nextLowTide.timeLabel}</Text>{' '}
            ({marine.nextLowTide.relativeCm >= 0 ? '+' : ''}
            {marine.nextLowTide.relativeCm} cm)
          </Text>
        ) : null}
      </View>

      <Text style={styles.note}>{marine.attribution}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    padding: 14,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    gap: 10,
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0f172a',
  },
  muted: {
    fontSize: 13,
    color: '#64748b',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  cell: {
    flex: 1,
    minWidth: 130,
    backgroundColor: '#f0f9ff',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: '#bae6fd',
  },
  cellLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0369a1',
    textTransform: 'uppercase',
  },
  cellValue: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0f172a',
    marginTop: 2,
  },
  cellSub: {
    fontSize: 12,
    color: '#475569',
    marginTop: 2,
  },
  tideStrip: {
    backgroundColor: '#f8fafc',
    borderRadius: 8,
    padding: 9,
    gap: 4,
  },
  tideText: {
    fontSize: 13,
    color: '#334155',
  },
  bold: {
    fontWeight: '800',
    color: '#0f172a',
  },
  note: {
    fontSize: 11,
    color: '#64748b',
    lineHeight: 16,
  },
});
