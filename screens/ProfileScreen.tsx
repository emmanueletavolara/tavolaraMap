import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { NavigationProp, useNavigation } from '@react-navigation/native';
import { CATEGORY_NAMES, isPoiCategory } from '../constants/categories';
import { useAuth } from '../contexts/AuthContext';
import { checkIsPoiEditor } from '../data/pois';
import { supabase } from '../lib/supabase';
import { DEFAULT_TRAVEL_PREFERENCES, TravelPreferences } from '../types/auth';
import { RootStackParamList } from '../types/navigation';
import { POI } from '../types/poi';

function readVisitedPoi(row: unknown): POI | null {
  if (!row || typeof row !== 'object') {
    return null;
  }

  const nested = (row as { pois?: unknown }).pois;
  const record = Array.isArray(nested) ? nested[0] : nested;
  if (!record || typeof record !== 'object') {
    return null;
  }

  const poi = record as Partial<POI>;
  if (typeof poi.id !== 'string' || typeof poi.name !== 'string' || typeof poi.category !== 'string') {
    return null;
  }
  if (!isPoiCategory(poi.category)) {
    return null;
  }

  return poi as POI;
}

export default function ProfileScreen() {
  const navigation = useNavigation<NavigationProp<RootStackParamList>>();
  const { user, signOut } = useAuth();
  const [loading, setLoading] = useState(true);
  const [isEditor, setIsEditor] = useState(false);
  const [visitedPois, setVisitedPois] = useState<POI[]>([]);
  const [preferences, setPreferences] = useState<TravelPreferences>(
    user?.travel_preferences ?? DEFAULT_TRAVEL_PREFERENCES
  );

  useEffect(() => {
    if (user) {
      setPreferences(user.travel_preferences);
    }
  }, [user]);

  useEffect(() => {
    if (!user || !supabase) {
      setLoading(false);
      return;
    }

    let active = true;
    const userId = user.id;
    const client = supabase;

    const loadVisits = async () => {
      try {
        const { data, error } = await client
          .from('user_interactions')
          .select('poi_id, pois(*)')
          .eq('user_id', userId)
          .eq('type', 'visit')
          .order('timestamp', { ascending: false });

        if (error) {
          throw error;
        }

        const seen = new Set<string>();
        const visits: POI[] = [];
        for (const row of data ?? []) {
          const poi = readVisitedPoi(row);
          if (!poi || seen.has(poi.id)) {
            continue;
          }
          seen.add(poi.id);
          visits.push(poi);
        }

        if (active) {
          setVisitedPois(visits);
        }
      } catch {
        if (active) {
          console.warn('Cronologia visite non disponibile.');
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    void loadVisits();
    void checkIsPoiEditor().then((allowed) => {
      if (active) setIsEditor(allowed);
    });

    return () => {
      active = false;
    };
  }, [user]);

  const updatePreference = async (key: keyof TravelPreferences) => {
    if (!supabase || !user) {
      return;
    }

    const previous = preferences;
    const next = { ...preferences, [key]: !preferences[key] };
    setPreferences(next);

    const { error } = await supabase
      .from('user_profiles')
      .update({ travel_preferences: next })
      .eq('id', user.id);

    if (error) {
      setPreferences(previous);
      Alert.alert('Preferenze', 'Non è stato possibile salvare la modifica.');
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut();
    } catch (err) {
      Alert.alert('Esci', err instanceof Error ? err.message : 'Uscita non riuscita.');
    }
  };

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color="#0066cc" accessibilityLabel="Caricamento" />
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Profilo</Text>
        <Text style={styles.userName}>{user?.name}</Text>
        <Text style={styles.userInfo}>{user?.email}</Text>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Punti di interesse e aree</Text>
        <Text style={styles.userInfo}>
          {isEditor
            ? 'Il tuo account è abilitato a inserire punti, disegnare aree e collegare identità.'
            : 'Apri l’editor per provare lo strumento; per salvare serve abilitare l’account come editor.'}
        </Text>
        <TouchableOpacity
          style={styles.editorButton}
          onPress={() => navigation.navigate('PoiEditor')}
          accessibilityRole="button"
        >
          <Text style={styles.editorButtonText}>Apri Gestisci POI</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Preferenze di viaggio</Text>
        <View style={styles.preference}>
          <Text>Viaggio con animali</Text>
          <Switch
            accessibilityLabel="Viaggio con animali"
            value={preferences.pets}
            onValueChange={() => {
              void updatePreference('pets');
            }}
          />
        </View>
        <View style={styles.preference}>
          <Text>Luoghi adatti alle famiglie</Text>
          <Switch
            accessibilityLabel="Luoghi adatti alle famiglie"
            value={preferences.family}
            onValueChange={() => {
              void updatePreference('family');
            }}
          />
        </View>
        <View style={styles.preference}>
          <Text>Esigenze di accessibilità</Text>
          <Switch
            accessibilityLabel="Esigenze di accessibilità"
            value={preferences.accessibility}
            onValueChange={() => {
              void updatePreference('accessibility');
            }}
          />
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Visite</Text>
        {visitedPois.length === 0 ? (
          <Text style={styles.userInfo}>Nessuna visita registrata.</Text>
        ) : (
          visitedPois.map((poi) => (
            <View key={poi.id} style={styles.visitItem}>
              <Text style={styles.poiName}>{poi.name}</Text>
              <Text style={styles.poiCategory}>
                {isPoiCategory(poi.category) ? CATEGORY_NAMES[poi.category] : poi.category}
              </Text>
            </View>
          ))
        )}
      </View>

      <TouchableOpacity
        style={styles.signOutButton}
        onPress={() => {
          void handleSignOut();
        }}
        accessibilityRole="button"
      >
        <Text style={styles.signOutText}>Esci</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  content: {
    paddingBottom: 24,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  section: {
    backgroundColor: 'white',
    padding: 15,
    marginBottom: 10,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 15,
  },
  userName: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 4,
  },
  userInfo: {
    fontSize: 16,
    color: '#666',
  },
  preference: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    gap: 12,
  },
  visitItem: {
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
  },
  poiName: {
    fontSize: 16,
    fontWeight: '500',
  },
  poiCategory: {
    color: '#666',
    fontSize: 14,
  },
  signOutButton: {
    backgroundColor: '#ff4444',
    padding: 15,
    margin: 15,
    borderRadius: 8,
    alignItems: 'center',
  },
  signOutText: {
    color: 'white',
    fontSize: 16,
    fontWeight: 'bold',
  },
  editorButton: {
    marginTop: 12,
    backgroundColor: '#0066cc',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 8,
    alignItems: 'center',
  },
  editorButtonText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
  },
});
