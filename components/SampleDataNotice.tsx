import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

type Props = {
  mode: 'hidden' | 'offline' | 'empty';
};

const TEXT = {
  hidden: '',
  offline: 'Dati di esempio di Tavolara. Configura Supabase per caricare i punti dal database.',
  empty: 'Nel database non ci sono ancora punti: mostro l’elenco di esempio di Tavolara.',
};

export default function SampleDataNotice({ mode }: Props) {
  if (mode === 'hidden') {
    return null;
  }

  return (
    <View style={styles.banner} accessibilityRole="text">
      <Text style={styles.text}>{TEXT[mode]}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    backgroundColor: '#fff8e8',
    borderTopWidth: 1,
    borderTopColor: '#f0e0b8',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  text: {
    color: '#5c4a1f',
    fontSize: 13,
    lineHeight: 18,
  },
});
