import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import AstronomySection from '../components/AstronomySection';
import Credits from '../components/Credits';
import HistoryChart from '../components/HistoryChart';
import MarineSection from '../components/MarineSection';
import { isSupabaseConfigured } from '../config/env';
import {
  formatKnots,
  loadOcchio,
  OcchioHistoryPoint,
  OcchioSnapshot,
  seaLabel,
  skyLabel,
  windCardinal,
} from '../data/occhio';

const ALERT_COLOR: Record<string, string> = {
  gialla: '#f5c518',
  arancione: '#f08a24',
  rossa: '#d32f2f',
};

function observedLabel(iso: string | null): string {
  if (!iso) return '';
  return new Date(iso).toLocaleString('it-IT', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Rome',
  });
}

export default function WeatherScreen() {
  const [snapshot, setSnapshot] = useState<OcchioSnapshot | null>(null);
  const [history, setHistory] = useState<OcchioHistoryPoint[]>([]);
  const [loading, setLoading] = useState(isSupabaseConfigured);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let active = true;

    const refresh = async () => {
      try {
        const result = await loadOcchio();
        if (!active) return;
        setSnapshot(result.snapshot);
        setHistory(result.history);
        setError(result.snapshot ? '' : 'Nessuno stato meteo disponibile.');
      } catch {
        if (active) setError('Non riesco a leggere l’Occhio Unico.');
      } finally {
        if (active) setLoading(false);
      }
    };

    void refresh();
    const timer = setInterval(() => {
      void refresh();
    }, 5 * 60 * 1000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  if (!isSupabaseConfigured) {
    return (
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        <Text style={styles.title}>Meteo</Text>
        <Text style={styles.message}>
          Configura Supabase per leggere l’Occhio Unico: sintesi, vento, mare, visibilità e allerte.
        </Text>
        <MarineSection />
        <AstronomySection />
        <Credits />
      </ScrollView>
    );
  }

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color="#0066cc" accessibilityLabel="Caricamento meteo" />
      </View>
    );
  }

  const state = snapshot?.state;
  const direction = windCardinal(state?.wind_dir_deg);
  const gust =
    state?.wind_gust_kn != null ? `, raffiche ${formatKnots(state.wind_gust_kn)}` : '';

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Occhio Unico</Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {state ? (
        <>
          <Text style={styles.summary}>{state.summary_it || 'Sintesi non disponibile.'}</Text>
          <Text style={styles.when}>
            Aggiornato {observedLabel(snapshot?.computedAt ?? state.computed_at)}
          </Text>
          <View style={styles.grid}>
            <View style={styles.metric}>
              <Text style={styles.metricLabel}>Vento</Text>
              <Text style={styles.metricValue}>
                {formatKnots(state.wind_speed_kn)}
                {direction ? ` da ${direction}` : ''}
                {gust}
              </Text>
            </View>
            <View style={styles.metric}>
              <Text style={styles.metricLabel}>Mare</Text>
              <Text style={styles.metricValue}>{seaLabel(state.sea_state)}</Text>
            </View>
            <View style={styles.metric}>
              <Text style={styles.metricLabel}>Visibilità</Text>
              <Text style={styles.metricValue}>{state.visibility_class || 'n.d.'}</Text>
            </View>
            <View style={styles.metric}>
              <Text style={styles.metricLabel}>Cielo</Text>
              <Text style={styles.metricValue}>{skyLabel(state.sky_class)}</Text>
            </View>
          </View>
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Allerte</Text>
            {(snapshot?.alerts.length ?? 0) === 0 ? (
              <Text style={styles.message}>Nessuna allerta.</Text>
            ) : (
              snapshot?.alerts.map((alert, index) => (
                <View
                  key={`${alert.code ?? 'allerta'}-${index}`}
                  style={[
                    styles.alert,
                    { borderLeftColor: ALERT_COLOR[alert.level ?? ''] ?? '#0066cc' },
                  ]}
                >
                  <Text style={styles.alertText}>{alert.label_it || alert.code || 'Allerta'}</Text>
                </View>
              ))
            )}
          </View>
          <HistoryChart points={history} />
          <View style={styles.marineWrap}>
            <MarineSection />
          </View>
          <AstronomySection cloudCover={state.cloud_cover} />
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Sorgenti</Text>
            <Text style={styles.message}>
              L’app mostra solo i valori derivati. I fotogrammi delle webcam non vengono salvati né
              ripubblicati.
            </Text>
            {snapshot?.sources.map((source) => (
              <Text
                key={source.id}
                style={styles.source}
                onPress={
                  source.page_url
                    ? () => {
                        void Linking.openURL(source.page_url as string);
                      }
                    : undefined
                }
              >
                {source.name}
                {source.status === 'stale' ? ' (dato non recente)' : ''}
                {source.page_url ? ' — apri la pagina' : ''}
              </Text>
            ))}
          </View>
          {snapshot?.attribution ? <Text style={styles.note}>{snapshot.attribution}</Text> : null}
        </>
      ) : null}
      <Credits />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  content: {
    paddingBottom: 24,
  },
  marineWrap: {
    paddingHorizontal: 16,
    marginTop: 8,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  summary: {
    fontSize: 18,
    lineHeight: 26,
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  when: {
    color: '#666',
    paddingHorizontal: 16,
    paddingBottom: 12,
    paddingTop: 4,
  },
  grid: {
    backgroundColor: '#ffffff',
    marginBottom: 10,
  },
  metric: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
  },
  metricLabel: {
    color: '#666',
    fontSize: 13,
  },
  metricValue: {
    fontSize: 16,
    marginTop: 2,
  },
  section: {
    backgroundColor: '#ffffff',
    padding: 16,
    marginBottom: 10,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 8,
  },
  message: {
    color: '#444',
    lineHeight: 22,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  error: {
    color: '#b00020',
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  alert: {
    borderLeftWidth: 4,
    paddingLeft: 10,
    paddingVertical: 6,
    marginBottom: 6,
  },
  alertText: {
    fontSize: 15,
  },
  source: {
    color: '#0066cc',
    paddingVertical: 6,
    lineHeight: 20,
  },
  note: {
    color: '#666',
    fontSize: 12,
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
});
