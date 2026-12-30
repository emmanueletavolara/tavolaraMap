import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { NavigationProp, useFocusEffect, useNavigation } from '@react-navigation/native';
import { isV2Channel } from '../config/env';
import { CATEGORY_ICONS, CATEGORY_NAMES, isPoiCategory } from '../constants/categories';
import { useAuth } from '../contexts/AuthContext';
import { checkIsPoiEditor, loadPois } from '../data/pois';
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

function getInitials(name: string, email: string): string {
  const source = name.trim() || email.split('@')[0] || 'T';
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function formatMemberSince(iso: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('it-IT', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export default function ProfileScreen() {
  const navigation = useNavigation<NavigationProp<RootStackParamList>>();
  const {
    user,
    passwordRecovery,
    signOut,
    updateProfileName,
    updatePassword,
    clearPasswordRecovery,
  } = useAuth();

  const [loading, setLoading] = useState(true);
  const [isEditor, setIsEditor] = useState(false);
  const [dbPoiCount, setDbPoiCount] = useState<number>(0);
  const [visitedPois, setVisitedPois] = useState<POI[]>([]);
  const [preferences, setPreferences] = useState<TravelPreferences>(
    user?.travel_preferences ?? DEFAULT_TRAVEL_PREFERENCES
  );
  const [prefStatus, setPrefStatus] = useState('');

  // Modifica nome profilo
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(user?.name ?? '');
  const [savingName, setSavingName] = useState(false);
  const [nameFeedback, setNameFeedback] = useState('');

  // Cambio password
  const [showPasswordBox, setShowPasswordBox] = useState(passwordRecovery);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswordChars, setShowPasswordChars] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [passwordSuccess, setPasswordSuccess] = useState('');

  useEffect(() => {
    if (user) {
      setPreferences(user.travel_preferences);
      setNameDraft(user.name);
    }
  }, [user]);

  useEffect(() => {
    if (passwordRecovery) {
      setShowPasswordBox(true);
    }
  }, [passwordRecovery]);

  const loadAccountData = useCallback(async () => {
    if (!user || !supabase) {
      setLoading(false);
      return;
    }

    try {
      const [visitsRes, editorAllowed, poisRes] = await Promise.all([
        supabase
          .from('user_interactions')
          .select('poi_id, pois(*)')
          .eq('user_id', user.id)
          .eq('type', 'visit')
          .order('timestamp', { ascending: false }),
        checkIsPoiEditor(),
        loadPois({ includeSamplesWhenEmpty: false }),
      ]);

      setIsEditor(editorAllowed);
      setDbPoiCount(poisRes.pois.length);

      if (!visitsRes.error) {
        const seen = new Set<string>();
        const visits: POI[] = [];
        for (const row of visitsRes.data ?? []) {
          const poi = readVisitedPoi(row);
          if (!poi || seen.has(poi.id)) {
            continue;
          }
          seen.add(poi.id);
          visits.push(poi);
        }
        setVisitedPois(visits);
      }
    } catch {
      console.warn('Dati profilo parzialmente non disponibili.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      void loadAccountData();
    }, [loadAccountData])
  );

  const activePreferencesCount = useMemo(
    () =>
      Number(preferences.pets) +
      Number(preferences.family) +
      Number(preferences.accessibility),
    [preferences]
  );

  const updatePreference = async (key: keyof TravelPreferences) => {
    if (!supabase || !user) {
      return;
    }

    const previous = preferences;
    const next = { ...preferences, [key]: !preferences[key] };
    setPreferences(next);
    setPrefStatus('');

    const { error } = await supabase
      .from('user_profiles')
      .update({ travel_preferences: next })
      .eq('id', user.id);

    if (error) {
      setPreferences(previous);
      setPrefStatus('Non è stato possibile salvare la preferenza.');
    } else {
      setPrefStatus('Preferenze salvate.');
    }
  };

  const handleSaveName = async () => {
    setNameFeedback('');
    setSavingName(true);
    try {
      await updateProfileName(nameDraft);
      setEditingName(false);
      setNameFeedback('Nome aggiornato.');
    } catch (err) {
      setNameFeedback(err instanceof Error ? err.message : 'Aggiornamento non riuscito.');
    } finally {
      setSavingName(false);
    }
  };

  const handleChangePassword = async () => {
    setPasswordError('');
    setPasswordSuccess('');
    if (newPassword.length < 6) {
      setPasswordError('La nuova password deve avere almeno 6 caratteri.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('Le due password non coincidono.');
      return;
    }

    setSavingPassword(true);
    try {
      await updatePassword(newPassword);
      setNewPassword('');
      setConfirmPassword('');
      setPasswordSuccess('Password aggiornata con successo.');
      clearPasswordRecovery();
    } catch (err) {
      setPasswordError(err instanceof Error ? err.message : 'Aggiornamento password non riuscito.');
    } finally {
      setSavingPassword(false);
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
        <ActivityIndicator size="large" color="#0066cc" accessibilityLabel="Caricamento profilo" />
      </View>
    );
  }

  const displayName = user?.name?.trim() || user?.email?.split('@')[0] || 'Utente TavolaraMap';
  const memberSince = formatMemberSince(user?.created_at ?? '');

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Scheda identità utente */}
      <View style={styles.heroCard}>
        <View style={styles.heroTop}>
          <View style={[styles.avatar, isEditor ? styles.avatarEditor : null]}>
            <Text style={styles.avatarText}>{getInitials(displayName, user?.email ?? '')}</Text>
          </View>
          <View style={styles.heroInfo}>
            <Text style={styles.userName}>{displayName}</Text>
            <Text style={styles.userEmail}>{user?.email}</Text>
            <View style={styles.badgesRow}>
              <View style={[styles.roleBadge, isEditor ? styles.roleBadgeAdmin : styles.roleBadgeUser]}>
                <MaterialIcons
                  name={isEditor ? 'verified-user' : 'explore'}
                  size={14}
                  color={isEditor ? '#166534' : '#1d4ed8'}
                />
                <Text style={[styles.roleBadgeText, isEditor ? styles.roleTextAdmin : styles.roleTextUser]}>
                  {isEditor ? 'Amministratore POI' : 'Esploratore di Tavolara'}
                </Text>
              </View>
            </View>
            {memberSince ? <Text style={styles.memberSince}>Iscritto dal {memberSince}</Text> : null}
          </View>
        </View>

        {editingName ? (
          <View style={styles.inlineEditBox}>
            <TextInput
              style={styles.input}
              value={nameDraft}
              onChangeText={setNameDraft}
              placeholder="Il tuo nome"
              autoCapitalize="words"
            />
            <View style={styles.inlineEditActions}>
              <TouchableOpacity
                style={[styles.primarySmall, savingName ? styles.disabled : null]}
                disabled={savingName}
                onPress={() => {
                  void handleSaveName();
                }}
              >
                <Text style={styles.primarySmallText}>{savingName ? 'Salvataggio…' : 'Salva nome'}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.ghostSmall}
                onPress={() => {
                  setEditingName(false);
                  setNameDraft(user?.name ?? '');
                }}
              >
                <Text style={styles.ghostSmallText}>Annulla</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <TouchableOpacity
            style={styles.editProfileLink}
            onPress={() => {
              setEditingName(true);
              setNameFeedback('');
            }}
            accessibilityRole="button"
          >
            <MaterialIcons name="edit" size={16} color="#0066cc" />
            <Text style={styles.editProfileLinkText}>Modifica nome profilo</Text>
          </TouchableOpacity>
        )}
        {nameFeedback ? <Text style={styles.feedbackText}>{nameFeedback}</Text> : null}

        {/* Statistiche rapide */}
        <View style={styles.statsRow}>
          <View style={styles.statBox}>
            <Text style={styles.statValue}>{visitedPois.length}</Text>
            <Text style={styles.statLabel}>Visite</Text>
          </View>
          <View style={styles.statBox}>
            <Text style={styles.statValue}>{activePreferencesCount}/3</Text>
            <Text style={styles.statLabel}>Preferenze</Text>
          </View>
          {isV2Channel && isEditor ? (
            <View style={styles.statBox}>
              <Text style={styles.statValue}>{dbPoiCount}</Text>
              <Text style={styles.statLabel}>POI salvati</Text>
            </View>
          ) : null}
        </View>
      </View>

      {/* Gestione POI e aree (solo V2) */}
      {isV2Channel ? (
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <MaterialIcons name="add-location-alt" size={22} color="#0066cc" />
            <Text style={styles.sectionTitle}>Punti di interesse e aree · V2</Text>
          </View>
          <Text style={styles.sectionDescription}>
            {isEditor
              ? 'Puoi inserire nuovi punti su Tavolara, disegnare il perimetro delle aree e associare più identità (Luogo, Servizio, Attività).'
              : 'Puoi aprire l’editor in anteprima; il salvataggio nel database è riservato agli account amministratori.'}
          </Text>
          <TouchableOpacity
            style={styles.editorButton}
            onPress={() => navigation.navigate('PoiEditor')}
            accessibilityRole="button"
          >
            <Text style={styles.editorButtonText}>Apri Gestisci POI</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {/* Mappa personale dei ricordi */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <MaterialIcons name="photo-album" size={22} color="#9a3412" />
          <Text style={styles.sectionTitle}>Mappa dei miei ricordi</Text>
        </View>
        <Text style={styles.sectionDescription}>
          Segna sulla mappa di Tavolara i luoghi delle tue vecchie foto e dei tuoi viaggi passati,
          in modo privato sul tuo profilo.
        </Text>
        <TouchableOpacity
          style={[styles.editorButton, { backgroundColor: '#9a3412' }]}
          onPress={() => navigation.navigate('MemoryMap')}
          accessibilityRole="button"
        >
          <Text style={styles.editorButtonText}>Apri Mappa dei miei ricordi</Text>
        </TouchableOpacity>
      </View>

      {/* Preferenze di viaggio */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <MaterialIcons name="tune" size={22} color="#0066cc" />
          <Text style={styles.sectionTitle}>Preferenze di visita</Text>
        </View>
        <View style={styles.preference}>
          <View style={styles.preferenceTextWrap}>
            <Text style={styles.preferenceTitle}>Viaggio con animali</Text>
            <Text style={styles.preferenceSub}>Mostra priorità per aree adatte agli animali</Text>
          </View>
          <Switch
            accessibilityLabel="Viaggio con animali"
            value={preferences.pets}
            onValueChange={() => {
              void updatePreference('pets');
            }}
          />
        </View>
        <View style={styles.preference}>
          <View style={styles.preferenceTextWrap}>
            <Text style={styles.preferenceTitle}>Luoghi adatti alle famiglie</Text>
            <Text style={styles.preferenceSub}>Spiagge, sentieri facili e servizi per bambini</Text>
          </View>
          <Switch
            accessibilityLabel="Luoghi adatti alle famiglie"
            value={preferences.family}
            onValueChange={() => {
              void updatePreference('family');
            }}
          />
        </View>
        <View style={[styles.preference, styles.preferenceLast]}>
          <View style={styles.preferenceTextWrap}>
            <Text style={styles.preferenceTitle}>Esigenze di accessibilità</Text>
            <Text style={styles.preferenceSub}>Evidenzia accessi agevolati e note sui percorsi</Text>
          </View>
          <Switch
            accessibilityLabel="Esigenze di accessibilità"
            value={preferences.accessibility}
            onValueChange={() => {
              void updatePreference('accessibility');
            }}
          />
        </View>
        {prefStatus ? <Text style={styles.feedbackText}>{prefStatus}</Text> : null}
      </View>

      {/* Sicurezza e cambio password */}
      <View style={styles.card}>
        <TouchableOpacity
          style={styles.cardHeaderBetween}
          onPress={() => {
            setShowPasswordBox((v) => !v);
            setPasswordError('');
            setPasswordSuccess('');
          }}
          accessibilityRole="button"
        >
          <View style={styles.cardHeader}>
            <MaterialIcons name="lock" size={20} color="#0066cc" />
            <Text style={styles.sectionTitle}>Sicurezza e password</Text>
          </View>
          <MaterialIcons
            name={showPasswordBox ? 'expand-less' : 'expand-more'}
            size={24}
            color="#4b5563"
          />
        </TouchableOpacity>

        {showPasswordBox ? (
          <View style={styles.passwordSection}>
            {passwordRecovery ? (
              <Text style={styles.recoveryNotice}>
                Inserisci qui la nuova password per il tuo account.
              </Text>
            ) : null}
            <View style={styles.passwordInputRow}>
              <TextInput
                style={styles.passwordInput}
                value={newPassword}
                onChangeText={setNewPassword}
                placeholder="Nuova password (min. 6 caratteri)"
                secureTextEntry={!showPasswordChars}
                autoCapitalize="none"
              />
              <TouchableOpacity
                style={styles.eyeButton}
                onPress={() => setShowPasswordChars((v) => !v)}
              >
                <MaterialIcons
                  name={showPasswordChars ? 'visibility-off' : 'visibility'}
                  size={20}
                  color="#4b5563"
                />
              </TouchableOpacity>
            </View>
            <TextInput
              style={styles.input}
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              placeholder="Conferma nuova password"
              secureTextEntry={!showPasswordChars}
              autoCapitalize="none"
            />
            {passwordError ? <Text style={styles.errorText}>{passwordError}</Text> : null}
            {passwordSuccess ? <Text style={styles.feedbackText}>{passwordSuccess}</Text> : null}
            <TouchableOpacity
              style={[styles.primarySmall, savingPassword ? styles.disabled : null]}
              disabled={savingPassword}
              onPress={() => {
                void handleChangePassword();
              }}
            >
              <Text style={styles.primarySmallText}>
                {savingPassword ? 'Aggiornamento…' : 'Aggiorna password'}
              </Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </View>

      {/* Cronologia visite */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <MaterialIcons name="history" size={22} color="#0066cc" />
          <Text style={styles.sectionTitle}>Luoghi visitati</Text>
        </View>
        {visitedPois.length === 0 ? (
          <Text style={styles.sectionDescription}>
            Nessuna visita registrata ancora. I luoghi che visiterai sull’isola compariranno qui.
          </Text>
        ) : (
          visitedPois.map((poi) => (
            <View key={poi.id} style={styles.visitItem}>
              <Text style={styles.poiName}>
                {isPoiCategory(poi.category) ? `${CATEGORY_ICONS[poi.category]} ` : ''}
                {poi.name}
              </Text>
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
        <MaterialIcons name="logout" size={18} color="#dc2626" />
        <Text style={styles.signOutText}>Esci dall’account</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f3f5f8',
  },
  content: {
    padding: 12,
    paddingBottom: 32,
    maxWidth: 760,
    width: '100%',
    alignSelf: 'center',
    gap: 12,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  heroCard: {
    backgroundColor: '#ffffff',
    borderRadius: 14,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 5,
    elevation: 2,
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  avatar: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: '#0066cc',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarEditor: {
    backgroundColor: '#166534',
  },
  avatarText: {
    color: '#ffffff',
    fontSize: 22,
    fontWeight: '700',
  },
  heroInfo: {
    flex: 1,
  },
  userName: {
    fontSize: 20,
    fontWeight: '700',
    color: '#111827',
  },
  userEmail: {
    fontSize: 14,
    color: '#4b5563',
    marginTop: 2,
  },
  badgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 6,
  },
  roleBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  roleBadgeAdmin: {
    backgroundColor: '#dcfce7',
  },
  roleBadgeUser: {
    backgroundColor: '#dbeafe',
  },
  roleBadgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  roleTextAdmin: {
    color: '#166534',
  },
  roleTextUser: {
    color: '#1d4ed8',
  },
  memberSince: {
    fontSize: 12,
    color: '#6b7280',
    marginTop: 4,
  },
  editProfileLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 12,
    alignSelf: 'flex-start',
  },
  editProfileLinkText: {
    color: '#0066cc',
    fontWeight: '600',
    fontSize: 14,
  },
  inlineEditBox: {
    marginTop: 12,
    gap: 8,
  },
  inlineEditActions: {
    flexDirection: 'row',
    gap: 8,
  },
  statsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: '#eef2f6',
  },
  statBox: {
    flex: 1,
    backgroundColor: '#f8fafc',
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  statValue: {
    fontSize: 18,
    fontWeight: '700',
    color: '#111827',
  },
  statLabel: {
    fontSize: 12,
    color: '#6b7280',
    marginTop: 2,
  },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 14,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  cardHeaderBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#111827',
  },
  sectionDescription: {
    fontSize: 14,
    lineHeight: 20,
    color: '#4b5563',
  },
  editorButton: {
    marginTop: 12,
    backgroundColor: '#0066cc',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 10,
    alignItems: 'center',
  },
  editorButtonText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
  },
  preference: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
    gap: 12,
  },
  preferenceLast: {
    borderBottomWidth: 0,
  },
  preferenceTextWrap: {
    flex: 1,
  },
  preferenceTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: '#111827',
  },
  preferenceSub: {
    fontSize: 12,
    color: '#6b7280',
    marginTop: 2,
  },
  passwordSection: {
    marginTop: 10,
    gap: 10,
  },
  recoveryNotice: {
    fontSize: 13,
    color: '#1d4ed8',
    backgroundColor: '#eff6ff',
    padding: 10,
    borderRadius: 8,
  },
  passwordInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 8,
    backgroundColor: '#ffffff',
  },
  passwordInput: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: '#111827',
  },
  eyeButton: {
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  input: {
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    backgroundColor: '#ffffff',
    color: '#111827',
  },
  primarySmall: {
    backgroundColor: '#0066cc',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
    alignItems: 'center',
  },
  primarySmallText: {
    color: '#ffffff',
    fontWeight: '700',
    fontSize: 14,
  },
  ghostSmall: {
    backgroundColor: '#f3f4f6',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 8,
    alignItems: 'center',
  },
  ghostSmallText: {
    color: '#374151',
    fontWeight: '600',
    fontSize: 14,
  },
  disabled: {
    opacity: 0.6,
  },
  feedbackText: {
    marginTop: 8,
    color: '#166534',
    fontSize: 13,
    fontWeight: '600',
  },
  errorText: {
    color: '#b91c1c',
    fontSize: 13,
  },
  visitItem: {
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  poiName: {
    fontSize: 15,
    fontWeight: '600',
    color: '#111827',
  },
  poiCategory: {
    color: '#6b7280',
    fontSize: 13,
    marginTop: 2,
  },
  signOutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#fecaca',
    paddingVertical: 13,
    borderRadius: 12,
  },
  signOutText: {
    color: '#dc2626',
    fontSize: 15,
    fontWeight: '700',
  },
});
