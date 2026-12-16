import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import MapView, { MapPressEvent, Marker, Polygon, Polyline } from 'react-native-maps';
import { PoiAreaEditorMapProps } from '../types/map';
import { INITIAL_REGION } from '../utils/LocationFilter';

export default function PoiAreaEditorMap({
  mode,
  point,
  vertices,
  accentColor,
  viewportHeight = 320,
  onSetPoint,
  onAddVertex,
  onMoveVertex,
}: PoiAreaEditorMapProps) {
  const handlePress = (event: MapPressEvent) => {
    const { latitude, longitude } = event.nativeEvent.coordinate;
    const coord = {
      latitude: Number(latitude.toFixed(6)),
      longitude: Number(longitude.toFixed(6)),
    };
    if (mode === 'area') {
      onAddVertex(coord);
    } else {
      onSetPoint(coord);
    }
  };

  return (
    <View style={[styles.container, { height: viewportHeight }]}>
      <MapView
        style={StyleSheet.absoluteFillObject}
        initialRegion={
          point
            ? {
                latitude: point.latitude,
                longitude: point.longitude,
                latitudeDelta: 0.015,
                longitudeDelta: 0.015,
              }
            : INITIAL_REGION
        }
        onPress={handlePress}
        showsCompass
      >
        {vertices.length >= 3 ? (
          <Polygon
            coordinates={vertices}
            strokeColor={accentColor}
            fillColor={`${accentColor}40`}
            strokeWidth={2}
          />
        ) : vertices.length === 2 ? (
          <Polyline coordinates={vertices} strokeColor={accentColor} strokeWidth={2} />
        ) : null}

        {vertices.map((vertex, idx) => (
          <Marker
            key={`vertex-${idx}`}
            coordinate={vertex}
            draggable
            onDragEnd={(e) => {
              const { latitude, longitude } = e.nativeEvent.coordinate;
              onMoveVertex(idx, {
                latitude: Number(latitude.toFixed(6)),
                longitude: Number(longitude.toFixed(6)),
              });
            }}
          >
            <View style={[styles.vertexDot, { backgroundColor: accentColor }]}>
              <Text style={styles.vertexText}>{idx + 1}</Text>
            </View>
          </Marker>
        ))}

        {point ? (
          <Marker
            coordinate={point}
            draggable
            title="Posizione del punto"
            onDragEnd={(e) => {
              const { latitude, longitude } = e.nativeEvent.coordinate;
              onSetPoint({
                latitude: Number(latitude.toFixed(6)),
                longitude: Number(longitude.toFixed(6)),
              });
            }}
          >
            <Text style={styles.pin}>📍</Text>
          </Marker>
        ) : null}
      </MapView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    borderRadius: 12,
    overflow: 'hidden',
  },
  vertexDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  vertexText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '700',
  },
  pin: {
    fontSize: 28,
  },
});
