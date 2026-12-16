import * as Location from 'expo-location';

// Inquadra Tavolara e il porto di Porto San Paolo.
export const INITIAL_REGION = {
  latitude: 40.905,
  longitude: 9.69,
  latitudeDelta: 0.075,
  longitudeDelta: 0.16,
} as const;

// Zoom MapLibre equivalente all'inquadratura nativa.
export const INITIAL_ZOOM = 12.4;

// Letture meno frequenti e accuratezza bilanciata, per non tenere il GPS al massimo.
export const LOCATION_TRACKING_OPTIONS = {
  accuracy: Location.Accuracy.Balanced,
  timeInterval: 15000,
  distanceInterval: 25,
} as const;

export const ROUTE_STYLE = {
  strokeColor: '#0066cc',
  strokeWidth: 3,
} as const;

export class LocationFilter {
  private locationHistory: Location.LocationObjectCoords[] = [];
  private headingHistory: number[] = [];
  private lastStablePosition: Location.LocationObjectCoords | null = null;
  private readonly locationHistorySize = 6;
  private readonly headingHistorySize = 10;
  private readonly movementThreshold = 2.5;
  private readonly accuracyThreshold = 15;
  private readonly minReadingsForFix = 3;
  private stableCount = 0;
  private readonly requiredStableCount = 4;
  private readonly kalmanQ = 0.1;
  private readonly kalmanR = 1.0;
  private kalmanP = 1.0;
  private readonly accuracyThresholdHigh = 50;
  private readonly speedThreshold = 0.5;

  addLocation(location: Location.LocationObjectCoords): Location.LocationObjectCoords {
    const accuracy = location.accuracy;
    if (accuracy == null || accuracy > 100) {
      return this.lastStablePosition ?? location;
    }

    const normalizedLocation: Location.LocationObjectCoords = {
      ...location,
      accuracy: Math.min(accuracy, this.accuracyThreshold),
    };

    this.locationHistory.push(normalizedLocation);
    if (this.locationHistory.length > this.locationHistorySize) {
      this.locationHistory.shift();
    }

    if (this.locationHistory.length < this.minReadingsForFix) {
      return this.lastStablePosition ?? normalizedLocation;
    }

    const filteredPosition = this.kalmanFilteredPosition(this.locationHistory);
    const filteredHeading = this.processHeading(location);

    if (this.lastStablePosition) {
      const distance = this.calculateDistance(
        this.lastStablePosition.latitude,
        this.lastStablePosition.longitude,
        filteredPosition.latitude,
        filteredPosition.longitude
      );

      if (distance < this.movementThreshold) {
        this.stableCount += 1;

        if (this.stableCount >= this.requiredStableCount) {
          return {
            ...this.lastStablePosition,
            heading: filteredHeading,
            speed: 0,
          };
        }
      } else {
        this.stableCount = 0;

        const blendFactor = 0.4;
        this.lastStablePosition = {
          latitude:
            this.lastStablePosition.latitude * blendFactor +
            filteredPosition.latitude * (1 - blendFactor),
          longitude:
            this.lastStablePosition.longitude * blendFactor +
            filteredPosition.longitude * (1 - blendFactor),
          altitude:
            (this.lastStablePosition.altitude ?? 0) * blendFactor +
            (filteredPosition.altitude ?? 0) * (1 - blendFactor),
          accuracy: this.accuracyThreshold,
          altitudeAccuracy: null,
          heading: filteredHeading,
          speed: location.speed ?? 0,
        };
      }
    } else {
      this.lastStablePosition = {
        ...filteredPosition,
        heading: filteredHeading,
      };
    }

    return { ...this.lastStablePosition, heading: filteredHeading };
  }

  private kalmanFilteredPosition(
    readings: Location.LocationObjectCoords[]
  ): Location.LocationObjectCoords {
    let estimate = readings[0];
    let errorCovariance = this.kalmanP;
    let validMeasurements = 0;

    for (const measurement of readings.slice(1)) {
      if (measurement.accuracy == null || measurement.accuracy > this.accuracyThresholdHigh) {
        continue;
      }

      validMeasurements += 1;

      errorCovariance += this.kalmanQ;

      const accuracyWeight = Math.max(0, 1 - measurement.accuracy / this.accuracyThresholdHigh);
      const gain = (errorCovariance / (errorCovariance + this.kalmanR)) * accuracyWeight;

      estimate = {
        ...estimate,
        latitude: estimate.latitude + gain * (measurement.latitude - estimate.latitude),
        longitude: estimate.longitude + gain * (measurement.longitude - estimate.longitude),
        altitude:
          (estimate.altitude ?? 0) + gain * ((measurement.altitude ?? 0) - (estimate.altitude ?? 0)),
        accuracy: Math.min(estimate.accuracy ?? measurement.accuracy, measurement.accuracy),
      };
      errorCovariance = (1 - gain) * errorCovariance;
    }

    this.kalmanP = errorCovariance;

    if (validMeasurements === 0) {
      return this.lastStablePosition ?? readings[0];
    }

    return estimate;
  }

  private processHeading(location: Location.LocationObjectCoords): number | null {
    const heading = location.heading;

    if (heading == null) {
      return this.lastStablePosition?.heading ?? null;
    }

    const speed = location.speed;
    if (
      speed != null &&
      speed < this.speedThreshold &&
      this.lastStablePosition?.heading != null
    ) {
      return this.lastStablePosition.heading;
    }

    this.headingHistory.push(heading);
    if (this.headingHistory.length > this.headingHistorySize) {
      this.headingHistory.shift();
    }

    if (this.headingHistory.length < 2) {
      return heading;
    }

    const normalizedHeadings = this.normalizeHeadings(this.headingHistory);
    const speedFactor = speed != null ? Math.min(speed / 2, 1) : 0.5;

    let totalWeight = 0;
    let weightedSum = 0;

    for (let i = 0; i < normalizedHeadings.length; i += 1) {
      const weight = ((i + 1) / this.headingHistory.length) * (1 + speedFactor);
      weightedSum += normalizedHeadings[i] * weight;
      totalWeight += weight;
    }

    let smoothedHeading = weightedSum / totalWeight;
    const previousHeading = this.lastStablePosition?.heading;

    if (previousHeading != null) {
      const alpha =
        speed != null && speed > this.speedThreshold ? Math.min(0.3 + speed / 10, 0.7) : 0;
      smoothedHeading = alpha * smoothedHeading + (1 - alpha) * previousHeading;
    }

    return (smoothedHeading + 360) % 360;
  }

  private normalizeHeadings(headings: number[]): number[] {
    const result = [...headings];

    for (let i = 1; i < result.length; i += 1) {
      const prev = result[i - 1];
      const current = result[i];

      if (Math.abs(current - prev) > 180) {
        result[i] = current < prev ? current + 360 : current - 360;
      }
    }

    return result;
  }

  private calculateDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
    const earthRadius = 6371e3;
    const phi1 = this.toRadians(lat1);
    const phi2 = this.toRadians(lat2);
    const deltaPhi = this.toRadians(lat2 - lat1);
    const deltaLambda = this.toRadians(lon2 - lon1);

    const a =
      Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
      Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

    return earthRadius * c;
  }

  private toRadians(degrees: number): number {
    return (degrees * Math.PI) / 180;
  }
}
