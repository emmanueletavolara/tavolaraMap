import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

const LINES = [
  'Terreno: Copernicus DEM GLO-30, © DLR e.V. 2010-2014 e © Airbus Defence and Space GmbH 2014-2018, programma Copernicus (UE / ESA).',
  'Costa e mappa: © OpenStreetMap contributors, licenza ODbL. Tessere OpenFreeMap.',
  'Catasto: cartografia catastale INSPIRE, Agenzia delle Entrate, licenza CC-BY 4.0. Nessun dato sugli intestatari.',
  'Meteo: METAR LIEO, NOAA Aviation Weather Center; stazione AMP Tavolara / MeteoProject.',
  'Webcam: i fotogrammi non vengono salvati né mostrati. SkylineWebcams si apre solo sulla pagina ufficiale. Le altre restano dei rispettivi gestori.',
];

export default function Credits() {
  return (
    <View style={styles.box} accessibilityRole="summary">
      <Text style={styles.title}>Fonti</Text>
      {LINES.map((line) => (
        <Text key={line} style={styles.line}>
          {line}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#f7f4ee',
  },
  title: {
    fontWeight: '700',
    marginBottom: 6,
    color: '#3d3426',
  },
  line: {
    color: '#5c5144',
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 4,
  },
});
