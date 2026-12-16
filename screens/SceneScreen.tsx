import React from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import Credits from '../components/Credits';

export default function SceneScreen() {
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.title}>Tavolara in 3D</Text>
      <Text style={styles.text}>
        La vista tridimensionale, con terreno Copernicus, meteo dal vivo e cielo astronomico
        (stelle, Luna, pianeti, stelle cadenti ed eclissi), è disponibile nella versione web.
        Sul telefono trovi meteo e astronomia completa nella scheda Meteo.
      </Text>
      <Credits />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingTop: 16,
    paddingBottom: 24,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    paddingHorizontal: 16,
    marginBottom: 8,
  },
  text: {
    fontSize: 16,
    lineHeight: 24,
    color: '#333',
    paddingHorizontal: 16,
    marginBottom: 16,
  },
});
