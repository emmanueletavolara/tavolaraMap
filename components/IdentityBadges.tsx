import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { PoiIdentity } from '../types/poi';

type Props = {
  identities?: PoiIdentity[];
  compact?: boolean;
};

export default function IdentityBadges({ identities, compact = false }: Props) {
  if (!identities || identities.length === 0) {
    return null;
  }

  return (
    <View style={styles.row}>
      {identities.map((identity) => (
        <View
          key={identity.id || identity.slug}
          style={[
            styles.badge,
            compact ? styles.badgeCompact : null,
            { backgroundColor: `${identity.color}18`, borderColor: identity.color },
          ]}
        >
          <View style={[styles.dot, { backgroundColor: identity.color }]} />
          <Text
            style={[
              styles.label,
              compact ? styles.labelCompact : null,
              { color: identity.color },
            ]}
          >
            {identity.name}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
    marginBottom: 4,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  badgeCompact: {
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
  },
  labelCompact: {
    fontSize: 11,
  },
});
