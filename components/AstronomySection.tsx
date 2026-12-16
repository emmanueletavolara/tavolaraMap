import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  AstronomicalEvent,
  computeAstronomy,
  formatRomeDate,
  formatRomeTime,
  getStargazingQuality,
} from '../utils/astronomy';

type Props = {
  cloudCover?: number | null;
};

function eventIcon(kind: AstronomicalEvent['kind']): string {
  switch (kind) {
    case 'solar_eclipse':
      return '🌘';
    case 'lunar_eclipse':
      return '🌕';
    case 'solstice':
      return '☀️';
    case 'equinox':
      return '🌗';
    default:
      return '✦';
  }
}

function daysLabel(days: number): string {
  if (days <= 0) return 'Oggi';
  if (days === 1) return 'Domani';
  return `Tra ${days} giorni`;
}

export default function AstronomySection({ cloudCover }: Props) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60 * 1000);
    return () => clearInterval(timer);
  }, []);

  const astro = useMemo(() => computeAstronomy(now), [now]);
  const quality = useMemo(
    () => getStargazingQuality(cloudCover, astro.moon.illumination, astro.moon.aboveHorizon),
    [cloudCover, astro.moon.illumination, astro.moon.aboveHorizon]
  );

  const visiblePlanets = astro.planets.filter((p) => p.visibleNow);

  return (
    <View style={styles.section}>
      <View style={styles.headerRow}>
        <Text style={styles.sectionTitle}>Astronomia sopra Tavolara</Text>
        <View style={[styles.qualityPill, { backgroundColor: `${quality.color}1a`, borderColor: quality.color }]}>
          <Text style={[styles.qualityText, { color: quality.color }]}>{quality.label}</Text>
        </View>
      </View>
      <Text style={styles.qualityDetail}>{quality.detail}</Text>

      {/* Sole e Luna */}
      <View style={styles.cardsRow}>
        <View style={styles.infoBox}>
          <Text style={styles.boxLabel}>Sole • {astro.dayStageLabel}</Text>
          <Text style={styles.boxMain}>
            Alba {formatRomeTime(astro.solarTimes.sunrise)}
          </Text>
          <Text style={styles.boxSub}>
            Tramonto {formatRomeTime(astro.solarTimes.sunset)}
          </Text>
          <Text style={styles.boxSub}>
            Notte astronomica {formatRomeTime(astro.solarTimes.astronomicalNight)}
          </Text>
        </View>

        <View style={styles.infoBox}>
          <Text style={styles.boxLabel}>Luna</Text>
          <Text style={styles.boxMain}>
            {astro.moon.emoji} {astro.moon.phaseName}
          </Text>
          <Text style={styles.boxSub}>
            Illuminazione {Math.round(astro.moon.illumination * 100)}%
          </Text>
          <Text style={styles.boxSub}>
            {astro.moon.aboveHorizon
              ? `Visibile ora • ${astro.moon.cardinal} (${Math.round(astro.moon.el)}°)`
              : 'Attualmente sotto l’orizzonte'}
          </Text>
        </View>
      </View>

      {/* Pianeti */}
      <Text style={styles.subTitle}>
        Pianeti ({visiblePlanets.length} sopra l’orizzonte adesso)
      </Text>
      <View style={styles.list}>
        {astro.planets.map((planet) => (
          <View key={planet.id} style={styles.rowItem}>
            <View style={styles.rowLeft}>
              <View style={[styles.planetDot, { backgroundColor: planet.colorHex }]} />
              <View style={styles.rowTextWrap}>
                <Text style={styles.rowTitle}>
                  {planet.symbol} {planet.name}
                </Text>
                <Text style={styles.rowDesc}>{planet.note}</Text>
              </View>
            </View>
            <Text style={[styles.rowStatus, planet.visibleNow ? styles.statusOn : styles.statusOff]}>
              {planet.visibleNow
                ? `${planet.cardinal} • ${Math.round(planet.el)}°`
                : 'Sotto orizzonte'}
            </Text>
          </View>
        ))}
      </View>

      {/* Stelle cadenti */}
      <Text style={styles.subTitle}>Stelle cadenti (sciami meteorici)</Text>
      {astro.activeShowers.length > 0 ? (
        astro.activeShowers.map((shower) => (
          <View key={shower.id} style={[styles.eventCard, styles.eventCardActive]}>
            <Text style={styles.eventTitle}>
              ✦ {shower.name} {shower.isPeakWindow ? '(picco in corso)' : '(sciame attivo)'}
            </Text>
            <Text style={styles.eventMeta}>
              Picco: {shower.peakLabel} • Fino a ~{shower.zhr} meteore/ora in cieli bui
            </Text>
            <Text style={styles.eventDesc}>{shower.description}</Text>
          </View>
        ))
      ) : (
        <View style={styles.eventCard}>
          <Text style={styles.eventTitle}>
            ✦ Prossimo sciame: {astro.nextShower.name}
          </Text>
          <Text style={styles.eventMeta}>
            Picco: {astro.nextShower.peakLabel} ({daysLabel(astro.nextShower.daysToPeak)}) • Fino a ~{astro.nextShower.zhr} meteore/ora
          </Text>
          <Text style={styles.eventDesc}>{astro.nextShower.description}</Text>
        </View>
      )}

      {/* Eclissi ed eventi */}
      <Text style={styles.subTitle}>Prossime eclissi ed eventi da Tavolara</Text>
      <View style={styles.list}>
        {astro.upcomingEvents.map((ev) => (
          <View key={ev.id} style={styles.eventCard}>
            <View style={styles.eventTop}>
              <Text style={styles.eventTitle}>
                {eventIcon(ev.kind)} {ev.title}
              </Text>
              <Text style={styles.eventBadge}>{daysLabel(ev.daysFromNow)}</Text>
            </View>
            <Text style={styles.eventMeta}>{formatRomeDate(ev.dateIso)}</Text>
            <Text style={styles.eventDesc}>{ev.visibilityNote}</Text>
          </View>
        ))}
      </View>

      <Text style={styles.footnote}>
        Posizioni calcolate per Tavolara (40,905° N, 9,705° E, ora di Roma). Nella scheda 3D sul web
        puoi vedere volta stellata, Luna, pianeti, stelle cadenti ed eclissi sopra l’isola.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    backgroundColor: '#ffffff',
    padding: 16,
    marginBottom: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 6,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#111827',
  },
  qualityPill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  qualityText: {
    fontSize: 12,
    fontWeight: '700',
  },
  qualityDetail: {
    fontSize: 13,
    lineHeight: 19,
    color: '#4b5563',
    marginBottom: 12,
  },
  cardsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 14,
  },
  infoBox: {
    flex: 1,
    minWidth: 150,
    backgroundColor: '#f8fafc',
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  boxLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#64748b',
    marginBottom: 4,
  },
  boxMain: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0f172a',
    marginBottom: 2,
  },
  boxSub: {
    fontSize: 13,
    color: '#475569',
    marginTop: 2,
  },
  subTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1e293b',
    marginTop: 8,
    marginBottom: 8,
  },
  list: {
    gap: 8,
    marginBottom: 8,
  },
  rowItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  rowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  planetDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#94a3b8',
  },
  rowTextWrap: {
    flex: 1,
  },
  rowTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#111827',
  },
  rowDesc: {
    fontSize: 12,
    color: '#64748b',
    marginTop: 1,
  },
  rowStatus: {
    fontSize: 12,
    fontWeight: '700',
  },
  statusOn: {
    color: '#1d4ed8',
  },
  statusOff: {
    color: '#94a3b8',
  },
  eventCard: {
    backgroundColor: '#f8fafc',
    borderRadius: 10,
    padding: 11,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    marginBottom: 6,
  },
  eventCardActive: {
    backgroundColor: '#eef2ff',
    borderColor: '#a5b4fc',
  },
  eventTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  eventTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0f172a',
    flex: 1,
  },
  eventBadge: {
    fontSize: 11,
    fontWeight: '700',
    color: '#4338ca',
    backgroundColor: '#e0e7ff',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  eventMeta: {
    fontSize: 12,
    color: '#475569',
    fontWeight: '600',
    marginTop: 3,
  },
  eventDesc: {
    fontSize: 12,
    color: '#475569',
    lineHeight: 18,
    marginTop: 3,
  },
  footnote: {
    marginTop: 8,
    fontSize: 12,
    lineHeight: 17,
    color: '#64748b',
  },
});
