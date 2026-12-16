import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  AmpReading,
  formatKnots,
  loadAmpReading,
  windCardinal,
} from '../data/occhio';

const IMAGE_URL = 'https://stazioni.meteoproject.it/webcam/tavolara/tavolara.jpg';
const PAGE_URL = 'https://www.weathercam.it/webcam/tavolara';
const REFRESH_MS = 60_000;

function formatWhen(date: Date): string {
  return date.toLocaleString('it-IT', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Rome',
  });
}

export default function WebcamScreen() {
  const [stamp, setStamp] = useState(() => Date.now());
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [enlarged, setEnlarged] = useState(false);
  const [reading, setReading] = useState<AmpReading | null>(null);

  const refresh = useCallback(() => {
    setLoading(true);
    setFailed(false);
    setStamp(Date.now());
  }, []);

  useEffect(() => {
    const timer = setInterval(refresh, REFRESH_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  useEffect(() => {
    let active = true;
    loadAmpReading()
      .then((value) => {
        if (active) setReading(value);
      })
      .catch(() => {
        if (active) setReading(null);
      });
    return () => {
      active = false;
    };
  }, [stamp]);

  const direction = windCardinal(reading?.windDir);
  const imageUri = `${IMAGE_URL}?t=${stamp}`;

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.content}>
      <Text style={styles.place}>Cala Tramontana, Tavolara</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Ingrandisci la webcam"
        onPress={() => {
          if (!failed) setEnlarged(true);
        }}
      >
        <View style={styles.frame}>
          <Image
            key={stamp}
            source={{ uri: imageUri, cache: 'reload' }}
            style={styles.image}
            resizeMode="cover"
            accessibilityLabel="Webcam AMP Tavolara a Cala Tramontana"
            onLoad={() => {
              setLoading(false);
              setFailed(false);
              setUpdatedAt(new Date());
            }}
            onError={() => {
              setLoading(false);
              setFailed(true);
            }}
          />
          {loading ? (
            <View style={styles.overlay}>
              <ActivityIndicator size="large" color="#ffffff" accessibilityLabel="Caricamento immagine" />
            </View>
          ) : null}
          {failed ? (
            <View style={styles.overlay}>
              <Text style={styles.error}>Immagine non disponibile. Riprova tra poco.</Text>
            </View>
          ) : null}
        </View>
      </Pressable>
      <Text style={styles.hint}>Tocca l’immagine per ingrandirla. Nel riquadro grande, su telefono, pizzica per zoomare.</Text>
      <Text style={styles.updated}>
        {updatedAt
          ? `Ultimo aggiornamento: ${formatWhen(updatedAt)}`
          : 'In attesa della prima immagine.'}
      </Text>
      <TouchableOpacity style={styles.refresh} onPress={refresh} accessibilityRole="button">
        <Text style={styles.refreshText}>Aggiorna</Text>
      </TouchableOpacity>

      <Text style={styles.credit}>Webcam AMP Tavolara / MeteoProject</Text>
      <TouchableOpacity
        accessibilityRole="link"
        onPress={() => {
          void Linking.openURL(PAGE_URL);
        }}
      >
        <Text style={styles.link}>Apri pagina ufficiale</Text>
      </TouchableOpacity>

      {reading ? (
        <View style={styles.station}>
          <Text style={styles.stationTitle}>
            {reading.origin === 'stazione'
              ? 'Stazione AMP, Cala Tramontana'
              : 'Ultima lettura dell’Occhio Unico'}
          </Text>
          <Text style={styles.stationLine}>
            Temperatura:{' '}
            {reading.temperatureC == null
              ? 'n.d.'
              : `${reading.temperatureC.toLocaleString('it-IT', { maximumFractionDigits: 1 })} °C`}
          </Text>
          <Text style={styles.stationLine}>
            Vento: {formatKnots(reading.windKn)}
            {direction ? ` da ${direction}` : ''}
          </Text>
          <Text style={styles.stationLine}>
            Umidità:{' '}
            {reading.humidityPct == null
              ? 'n.d.'
              : `${reading.humidityPct.toLocaleString('it-IT', { maximumFractionDigits: 0 })}%`}
          </Text>
        </View>
      ) : null}

      <Modal visible={enlarged} animationType="fade" onRequestClose={() => setEnlarged(false)}>
        <View style={styles.modal}>
          <ScrollView
            style={styles.zoom}
            contentContainerStyle={styles.zoomContent}
            maximumZoomScale={4}
            minimumZoomScale={1}
            centerContent
          >
            <Image source={{ uri: imageUri }} style={styles.zoomImage} resizeMode="contain" />
          </ScrollView>
          <TouchableOpacity
            style={styles.close}
            onPress={() => setEnlarged(false)}
            accessibilityRole="button"
          >
            <Text style={styles.closeText}>Chiudi</Text>
          </TouchableOpacity>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  content: {
    padding: 16,
    paddingBottom: 32,
  },
  place: {
    fontSize: 16,
    color: '#444',
    marginBottom: 10,
  },
  frame: {
    width: '100%',
    aspectRatio: 16 / 9,
    backgroundColor: '#1c1c1c',
    borderRadius: 12,
    overflow: 'hidden',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.35)',
    padding: 16,
  },
  error: {
    color: '#ffffff',
    textAlign: 'center',
    fontSize: 16,
  },
  hint: {
    marginTop: 8,
    color: '#666',
    fontSize: 13,
  },
  updated: {
    marginTop: 10,
    fontSize: 15,
  },
  refresh: {
    alignSelf: 'flex-start',
    marginTop: 12,
    backgroundColor: '#0066cc',
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  refreshText: {
    color: '#ffffff',
    fontWeight: '700',
  },
  credit: {
    marginTop: 20,
    fontSize: 16,
    fontWeight: '700',
  },
  link: {
    marginTop: 8,
    color: '#0066cc',
    fontSize: 16,
    fontWeight: '700',
  },
  station: {
    marginTop: 20,
    backgroundColor: '#ffffff',
    borderRadius: 12,
    padding: 14,
  },
  stationTitle: {
    fontWeight: '700',
    marginBottom: 8,
  },
  stationLine: {
    fontSize: 16,
    marginBottom: 4,
  },
  modal: {
    flex: 1,
    backgroundColor: '#000000',
  },
  zoom: {
    flex: 1,
  },
  zoomContent: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  zoomImage: {
    width: '100%',
    height: 480,
  },
  close: {
    position: 'absolute',
    top: 16,
    right: 16,
    backgroundColor: '#ffffff',
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  closeText: {
    fontWeight: '700',
  },
});
