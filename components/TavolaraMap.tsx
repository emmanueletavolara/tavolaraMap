import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import MapView, { Marker, Polyline } from 'react-native-maps';
import { CATEGORY_ICONS } from '../constants/categories';
import { TavolaraMapProps } from '../types/map';
import { INITIAL_REGION, ROUTE_STYLE } from '../utils/LocationFilter';

export default function TavolaraMap({
  pois,
  showUserLocation,
  route,
  onSelectPoi,
}: TavolaraMapProps) {
  return (
    <View style={styles.fill}>
      <MapView
        style={styles.fill}
        initialRegion={INITIAL_REGION}
        showsUserLocation={showUserLocation}
        showsMyLocationButton={showUserLocation}
        showsCompass
        toolbarEnabled={false}
      >
        {pois.map((poi) => (
          <Marker
            key={poi.id}
            coordinate={{ latitude: poi.latitude, longitude: poi.longitude }}
            title={poi.name}
            description={poi.description}
            onPress={() => onSelectPoi(poi)}
          >
            <Text style={styles.marker}>{CATEGORY_ICONS[poi.category]}</Text>
          </Marker>
        ))}
        {route.length > 1 ? (
          <Polyline
            coordinates={route}
            strokeColor={ROUTE_STYLE.strokeColor}
            strokeWidth={ROUTE_STYLE.strokeWidth}
          />
        ) : null}
      </MapView>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    ...StyleSheet.absoluteFillObject,
  },
  marker: {
    fontSize: 24,
  },
});
