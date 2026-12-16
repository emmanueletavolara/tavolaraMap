import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

type Props = {
  visible: boolean;
};

export default function SampleDataNotice({ visible }: Props) {
  if (!visible) {
    return null;
  }

  return (
    <View style={styles.banner} accessibilityRole="text">
      <Text style={styles.text}>
        Dati di esempio di Tavolara. Configura Supabase per caricare i punti dal database.
      </Text>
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
