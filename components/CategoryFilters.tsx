import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity } from 'react-native';
import { CATEGORY_ICONS, CATEGORY_NAMES, POI_CATEGORIES } from '../constants/categories';
import { POICategory } from '../types/poi';

type Props = {
  selected: Set<POICategory>;
  onToggle: (category: POICategory) => void;
};

export default function CategoryFilters({ selected, onToggle }: Props) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
    >
      {POI_CATEGORIES.map((category) => {
        const active = selected.has(category);
        return (
          <TouchableOpacity
            key={category}
            accessibilityRole="button"
            accessibilityLabel={CATEGORY_NAMES[category]}
            accessibilityState={{ selected: active }}
            style={[styles.button, active ? styles.buttonActive : null]}
            onPress={() => onToggle(category)}
          >
            <Text style={styles.icon}>{CATEGORY_ICONS[category]}</Text>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  button: {
    minWidth: 44,
    minHeight: 44,
    marginHorizontal: 4,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f0f0f0',
  },
  buttonActive: {
    backgroundColor: '#0066cc',
  },
  icon: {
    fontSize: 22,
  },
});
