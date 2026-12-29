import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import {
  MONTH_SHORT_LABELS,
  TERRAIN_TYPE_OPTIONS,
  WIND_DIRECTIONS,
} from '../constants/poiRich';
import { PoiSeasonality, PoiWeatherProfile, WindDirection } from '../types/poi';

type SectionKey = 'narrative' | 'terrain' | 'seasonality' | 'weather' | 'tips';

type Props = {
  history: string;
  onChangeHistory: (val: string) => void;
  curiosities: string;
  onChangeCuriosities: (val: string) => void;
  tips: string;
  onChangeTips: (val: string) => void;
  terrainTypes: string[];
  onChangeTerrainTypes: (val: string[]) => void;
  terrainNotes: string;
  onChangeTerrainNotes: (val: string) => void;
  seasonality: PoiSeasonality;
  onChangeSeasonality: (val: PoiSeasonality) => void;
  weatherProfile: PoiWeatherProfile;
  onChangeWeatherProfile: (val: PoiWeatherProfile) => void;
};

export default function PoiRichFieldsEditor({
  history,
  onChangeHistory,
  curiosities,
  onChangeCuriosities,
  tips,
  onChangeTips,
  terrainTypes,
  onChangeTerrainTypes,
  terrainNotes,
  onChangeTerrainNotes,
  seasonality,
  onChangeSeasonality,
  weatherProfile,
  onChangeWeatherProfile,
}: Props) {
  const [openSections, setOpenSections] = useState<Record<SectionKey, boolean>>({
    narrative: false,
    terrain: false,
    seasonality: false,
    weather: false,
    tips: false,
  });

  const toggleSection = (key: SectionKey) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleTerrain = (slug: string) => {
    if (terrainTypes.includes(slug)) {
      onChangeTerrainTypes(terrainTypes.filter((item) => item !== slug));
    } else {
      onChangeTerrainTypes([...terrainTypes, slug]);
    }
  };

  const cycleMonth = (month: number) => {
    const best = new Set(seasonality.best_months ?? []);
    const avoid = new Set(seasonality.avoid_months ?? []);

    if (!best.has(month) && !avoid.has(month)) {
      best.add(month);
    } else if (best.has(month)) {
      best.delete(month);
      avoid.add(month);
    } else {
      avoid.delete(month);
    }

    onChangeSeasonality({
      ...seasonality,
      best_months: Array.from(best).sort((a, b) => a - b),
      avoid_months: Array.from(avoid).sort((a, b) => a - b),
    });
  };

  const toggleWind = (field: 'sheltered_from' | 'exposed_to', dir: WindDirection) => {
    const otherField = field === 'sheltered_from' ? 'exposed_to' : 'sheltered_from';
    const current = new Set(weatherProfile[field] ?? []);
    const other = new Set(weatherProfile[otherField] ?? []);

    if (current.has(dir)) {
      current.delete(dir);
    } else {
      current.add(dir);
      other.delete(dir);
    }

    onChangeWeatherProfile({
      ...weatherProfile,
      [field]: Array.from(current),
      [otherField]: Array.from(other),
    });
  };

  const narrativeCount = (history.trim() ? 1 : 0) + (curiosities.trim() ? 1 : 0);
  const terrainFilled = terrainTypes.length > 0 || terrainNotes.trim().length > 0;
  const seasonFilled =
    (seasonality.best_months?.length ?? 0) > 0 ||
    (seasonality.avoid_months?.length ?? 0) > 0 ||
    Boolean(seasonality.crowd_level?.trim()) ||
    Boolean(seasonality.notes?.trim());
  const weatherFilled =
    (weatherProfile.sheltered_from?.length ?? 0) > 0 ||
    (weatherProfile.exposed_to?.length ?? 0) > 0 ||
    Boolean(weatherProfile.ideal_conditions?.trim()) ||
    Boolean(weatherProfile.warnings?.trim());
  const tipsFilled = tips.trim().length > 0;

  return (
    <View style={styles.wrapper}>
      <Text style={styles.sectionTitle}>4. Scheda approfondita (compilabile gradualmente)</Text>
      <Text style={styles.hint}>
        Nessuno di questi campi è obbligatorio subito: puoi aprirli uno alla volta o compilarli
        insieme a TavolaraMap dalle tue registrazioni vocali.
      </Text>

      {/* Storia e Curiosità */}
      <View style={styles.accordion}>
        <TouchableOpacity
          style={styles.accordionHeader}
          onPress={() => toggleSection('narrative')}
          accessibilityRole="button"
        >
          <View style={styles.accordionTitleRow}>
            <Text style={styles.accordionTitle}>Storia e Curiosità</Text>
            <Text style={[styles.badge, narrativeCount > 0 ? styles.badgeDone : null]}>
              {narrativeCount}/2
            </Text>
          </View>
          <MaterialIcons
            name={openSections.narrative ? 'expand-less' : 'expand-more'}
            size={22}
            color="#475569"
          />
        </TouchableOpacity>
        {openSections.narrative ? (
          <View style={styles.accordionBody}>
            <Text style={styles.label}>Storia del luogo</Text>
            <TextInput
              style={[styles.input, styles.textArea]}
              value={history}
              onChangeText={onChangeHistory}
              placeholder="Origine del nome, vicende storiche, tradizione locale..."
              multiline
              numberOfLines={3}
            />
            <Text style={styles.label}>Curiosità e aneddoti</Text>
            <TextInput
              style={[styles.input, styles.textArea]}
              value={curiosities}
              onChangeText={onChangeCuriosities}
              placeholder="Particolari poco noti, leggende, dettagli naturali..."
              multiline
              numberOfLines={3}
            />
          </View>
        ) : null}
      </View>

      {/* Tipo di terreno */}
      <View style={styles.accordion}>
        <TouchableOpacity
          style={styles.accordionHeader}
          onPress={() => toggleSection('terrain')}
          accessibilityRole="button"
        >
          <View style={styles.accordionTitleRow}>
            <Text style={styles.accordionTitle}>Tipo di terreno e fondale</Text>
            <Text style={[styles.badge, terrainFilled ? styles.badgeDone : null]}>
              {terrainTypes.length > 0 ? `${terrainTypes.length} tag` : terrainFilled ? 'Note' : 'Vuoto'}
            </Text>
          </View>
          <MaterialIcons
            name={openSections.terrain ? 'expand-less' : 'expand-more'}
            size={22}
            color="#475569"
          />
        </TouchableOpacity>
        {openSections.terrain ? (
          <View style={styles.accordionBody}>
            <View style={styles.chipsWrap}>
              {TERRAIN_TYPE_OPTIONS.map((opt) => {
                const selected = terrainTypes.includes(opt.slug);
                return (
                  <TouchableOpacity
                    key={opt.slug}
                    style={[styles.chip, selected ? styles.chipActive : null]}
                    onPress={() => toggleTerrain(opt.slug)}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                  >
                    <Text style={[styles.chipText, selected ? styles.chipTextActive : null]}>
                      {selected ? '✓ ' : ''}
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <Text style={styles.label}>Note sul terreno / fondale</Text>
            <TextInput
              style={[styles.input, styles.textArea]}
              value={terrainNotes}
              onChangeText={onChangeTerrainNotes}
              placeholder="Es. Calcare scivoloso dopo la pioggia, fondale basso ideale per bambini..."
              multiline
              numberOfLines={2}
            />
          </View>
        ) : null}
      </View>

      {/* Meteo e venti */}
      <View style={styles.accordion}>
        <TouchableOpacity
          style={styles.accordionHeader}
          onPress={() => toggleSection('weather')}
          accessibilityRole="button"
        >
          <View style={styles.accordionTitleRow}>
            <Text style={styles.accordionTitle}>Meteo ed esposizione ai venti</Text>
            <Text style={[styles.badge, weatherFilled ? styles.badgeDone : null]}>
              {weatherFilled ? 'Compilato' : 'Vuoto'}
            </Text>
          </View>
          <MaterialIcons
            name={openSections.weather ? 'expand-less' : 'expand-more'}
            size={22}
            color="#475569"
          />
        </TouchableOpacity>
        {openSections.weather ? (
          <View style={styles.accordionBody}>
            <Text style={styles.subHint}>
              L’app incrocia automaticamente questi venti con i dati dal vivo dell’Occhio Unico.
            </Text>

            <Text style={styles.label}>Riparato da (verde)</Text>
            <View style={styles.chipsWrap}>
              {WIND_DIRECTIONS.map((w) => {
                const selected = (weatherProfile.sheltered_from ?? []).includes(w.code);
                return (
                  <TouchableOpacity
                    key={`sh-${w.code}`}
                    style={[styles.chip, selected ? styles.chipGreen : null]}
                    onPress={() => toggleWind('sheltered_from', w.code)}
                    accessibilityRole="button"
                  >
                    <Text style={[styles.chipText, selected ? styles.chipGreenText : null]}>
                      {w.name} ({w.code})
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={styles.label}>Esposto a (attenzione)</Text>
            <View style={styles.chipsWrap}>
              {WIND_DIRECTIONS.map((w) => {
                const selected = (weatherProfile.exposed_to ?? []).includes(w.code);
                return (
                  <TouchableOpacity
                    key={`ex-${w.code}`}
                    style={[styles.chip, selected ? styles.chipAmber : null]}
                    onPress={() => toggleWind('exposed_to', w.code)}
                    accessibilityRole="button"
                  >
                    <Text style={[styles.chipText, selected ? styles.chipAmberText : null]}>
                      {w.name} ({w.code})
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={styles.label}>Condizioni meteo ideali</Text>
            <TextInput
              style={styles.input}
              value={weatherProfile.ideal_conditions ?? ''}
              onChangeText={(val) =>
                onChangeWeatherProfile({ ...weatherProfile, ideal_conditions: val })
              }
              placeholder="Es. Mare calmo al mattino, brezza leggera da NO"
            />

            <Text style={styles.label}>Avvisi meteo o mare</Text>
            <TextInput
              style={[styles.input, styles.textArea]}
              value={weatherProfile.warnings ?? ''}
              onChangeText={(val) => onChangeWeatherProfile({ ...weatherProfile, warnings: val })}
              placeholder="Es. Con Scirocco forte onda viva in banchina, evitare l'approdo"
              multiline
              numberOfLines={2}
            />
          </View>
        ) : null}
      </View>

      {/* Stagionalità */}
      <View style={styles.accordion}>
        <TouchableOpacity
          style={styles.accordionHeader}
          onPress={() => toggleSection('seasonality')}
          accessibilityRole="button"
        >
          <View style={styles.accordionTitleRow}>
            <Text style={styles.accordionTitle}>Stagionalità</Text>
            <Text style={[styles.badge, seasonFilled ? styles.badgeDone : null]}>
              {seasonFilled ? 'Compilato' : 'Vuoto'}
            </Text>
          </View>
          <MaterialIcons
            name={openSections.seasonality ? 'expand-less' : 'expand-more'}
            size={22}
            color="#475569"
          />
        </TouchableOpacity>
        {openSections.seasonality ? (
          <View style={styles.accordionBody}>
            <Text style={styles.subHint}>
              Tocca un mese per alternare: neutro → ideale (verde) → da evitare/chiuso (rosso).
            </Text>
            <View style={styles.monthsWrap}>
              {MONTH_SHORT_LABELS.map((label, idx) => {
                const month = idx + 1;
                const best = (seasonality.best_months ?? []).includes(month);
                const avoid = (seasonality.avoid_months ?? []).includes(month);
                return (
                  <TouchableOpacity
                    key={label}
                    style={[
                      styles.monthBtn,
                      best ? styles.monthBtnBest : null,
                      avoid ? styles.monthBtnAvoid : null,
                    ]}
                    onPress={() => cycleMonth(month)}
                    accessibilityRole="button"
                  >
                    <Text
                      style={[
                        styles.monthBtnText,
                        best ? styles.monthBtnBestText : null,
                        avoid ? styles.monthBtnAvoidText : null,
                      ]}
                    >
                      {label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={styles.label}>Affluenza / periodo</Text>
            <TextInput
              style={styles.input}
              value={seasonality.crowd_level ?? ''}
              onChangeText={(val) => onChangeSeasonality({ ...seasonality, crowd_level: val })}
              placeholder="Es. Molto frequentato ad agosto, tranquillo a maggio e ottobre"
            />

            <Text style={styles.label}>Note stagionali e regole AMP</Text>
            <TextInput
              style={[styles.input, styles.textArea]}
              value={seasonality.notes ?? ''}
              onChangeText={(val) => onChangeSeasonality({ ...seasonality, notes: val })}
              placeholder="Es. Chiusure stagionali, nidificazione, orari traghetti estivi..."
              multiline
              numberOfLines={2}
            />
          </View>
        ) : null}
      </View>

      {/* Consigli */}
      <View style={styles.accordion}>
        <TouchableOpacity
          style={styles.accordionHeader}
          onPress={() => toggleSection('tips')}
          accessibilityRole="button"
        >
          <View style={styles.accordionTitleRow}>
            <Text style={styles.accordionTitle}>Consigli pratici</Text>
            <Text style={[styles.badge, tipsFilled ? styles.badgeDone : null]}>
              {tipsFilled ? 'Compilato' : 'Vuoto'}
            </Text>
          </View>
          <MaterialIcons
            name={openSections.tips ? 'expand-less' : 'expand-more'}
            size={22}
            color="#475569"
          />
        </TouchableOpacity>
        {openSections.tips ? (
          <View style={styles.accordionBody}>
            <Text style={styles.label}>Consigli utili per chi visita il luogo</Text>
            <TextInput
              style={[styles.input, styles.textArea]}
              value={tips}
              onChangeText={onChangeTips}
              placeholder="Scarpe consigliate, acqua, orario migliore per la luce, sicurezza, ultimo traghetto..."
              multiline
              numberOfLines={3}
            />
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: 8,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#111827',
  },
  hint: {
    fontSize: 13,
    color: '#4b5563',
    lineHeight: 19,
  },
  subHint: {
    fontSize: 12,
    color: '#64748b',
    marginBottom: 4,
  },
  accordion: {
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 10,
    backgroundColor: '#f8fafc',
    overflow: 'hidden',
  },
  accordionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  accordionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  accordionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0f172a',
  },
  badge: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748b',
    backgroundColor: '#e2e8f0',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 99,
    overflow: 'hidden',
  },
  badgeDone: {
    color: '#065f46',
    backgroundColor: '#d1fae5',
  },
  accordionBody: {
    paddingHorizontal: 12,
    paddingBottom: 12,
    borderTopWidth: 1,
    borderTopColor: '#e2e8f0',
    backgroundColor: '#ffffff',
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
    color: '#374151',
    marginTop: 10,
    marginBottom: 4,
  },
  input: {
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
    backgroundColor: '#ffffff',
    color: '#111827',
  },
  textArea: {
    minHeight: 72,
    textAlignVertical: 'top',
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: '#ffffff',
  },
  chipActive: {
    backgroundColor: '#0f172a',
    borderColor: '#0f172a',
  },
  chipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#334155',
  },
  chipTextActive: {
    color: '#ffffff',
  },
  chipGreen: {
    backgroundColor: '#dcfce7',
    borderColor: '#22c55e',
  },
  chipGreenText: {
    color: '#166534',
    fontWeight: '700',
  },
  chipAmber: {
    backgroundColor: '#ffedd5',
    borderColor: '#f97316',
  },
  chipAmberText: {
    color: '#9a3412',
    fontWeight: '700',
  },
  monthsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 6,
  },
  monthBtn: {
    width: 48,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: '#ffffff',
    alignItems: 'center',
  },
  monthBtnBest: {
    backgroundColor: '#dcfce7',
    borderColor: '#22c55e',
  },
  monthBtnAvoid: {
    backgroundColor: '#fee2e2',
    borderColor: '#ef4444',
  },
  monthBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
  },
  monthBtnBestText: {
    color: '#166534',
  },
  monthBtnAvoidText: {
    color: '#991b1b',
  },
});
