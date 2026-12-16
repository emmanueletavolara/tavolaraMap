import React, { useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useAuth } from '../contexts/AuthContext';

type AuthMode = 'login' | 'signup' | 'reset';

export default function AuthScreen() {
  const { configured, loading, signIn, signUp, resendConfirmation, sendPasswordReset } = useAuth();
  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [needsConfirmation, setNeedsConfirmation] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  if (!configured) {
    return (
      <View style={styles.container}>
        <View style={styles.card}>
          <Text style={styles.title}>Accesso non configurato</Text>
          <Text style={styles.message}>
            Per registrarti e salvare le preferenze copia .env.example in .env e inserisci l’URL e la
            chiave pubblica di Supabase. La mappa e l’elenco funzionano intanto con i punti di
            esempio di Tavolara.
          </Text>
        </View>
      </View>
    );
  }

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color="#0066cc" accessibilityLabel="Caricamento" />
      </View>
    );
  }

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError('');
    setInfo('');
    if (next !== 'login') {
      setNeedsConfirmation(false);
    }
  };

  const handleAuth = async () => {
    setError('');
    setInfo('');

    const trimmedEmail = email.trim();
    const trimmedName = name.trim();

    if (!trimmedEmail) {
      setError('Inserisci il tuo indirizzo email.');
      return;
    }

    if (mode === 'reset') {
      try {
        setSubmitting(true);
        await sendPasswordReset(trimmedEmail);
        setInfo(
          'Ti abbiamo inviato un’email per impostare una nuova password. Controlla anche la cartella Spam.'
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Invio non riuscito.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!password) {
      setError('Inserisci la password.');
      return;
    }

    if (mode === 'signup' && trimmedName.length === 0) {
      setError('Inserisci il tuo nome.');
      return;
    }

    if (mode === 'signup' && password.length < 6) {
      setError('La password deve avere almeno 6 caratteri.');
      return;
    }

    try {
      setSubmitting(true);
      if (mode === 'login') {
        await signIn(trimmedEmail, password);
        setNeedsConfirmation(false);
      } else {
        const result = await signUp(trimmedEmail, password, trimmedName);
        if (result === 'confirm-email') {
          setNeedsConfirmation(true);
          setInfo(
            'Account creato! Apri il link di conferma ricevuto nella tua email (controlla anche Spam), poi accedi qui sotto.'
          );
          setMode('login');
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Operazione non riuscita.';
      setError(msg);
      if (msg.toLowerCase().includes('non ancora confermata')) {
        setNeedsConfirmation(true);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    setError('');
    setInfo('');
    try {
      setSubmitting(true);
      await resendConfirmation(email);
      setInfo('Nuova email di conferma inviata. Controlla posta in arrivo e Spam.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invio non riuscito.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.container}>
      <View style={styles.card}>
        <View style={styles.modeTabs}>
          <TouchableOpacity
            style={[styles.modeTab, mode === 'login' ? styles.modeTabActive : null]}
            onPress={() => switchMode('login')}
            accessibilityRole="button"
          >
            <Text style={[styles.modeTabText, mode === 'login' ? styles.modeTabTextActive : null]}>
              Accedi
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.modeTab, mode === 'signup' ? styles.modeTabActive : null]}
            onPress={() => switchMode('signup')}
            accessibilityRole="button"
          >
            <Text style={[styles.modeTabText, mode === 'signup' ? styles.modeTabTextActive : null]}>
              Registrati
            </Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.title}>
          {mode === 'login'
            ? 'Bentornato su TavolaraMap'
            : mode === 'signup'
              ? 'Crea il tuo profilo'
              : 'Recupera la password'}
        </Text>
        <Text style={styles.subtitle}>
          {mode === 'login'
            ? 'Accedi per gestire il tuo profilo, le preferenze di visita e i tuoi punti.'
            : mode === 'signup'
              ? 'Salva le tue preferenze di viaggio e tieni traccia delle visite a Tavolara.'
              : 'Inserisci la tua email per ricevere il link di reimpostazione.'}
        </Text>

        {mode === 'signup' ? (
          <View style={styles.field}>
            <Text style={styles.label}>Nome</Text>
            <TextInput
              style={styles.input}
              placeholder="Il tuo nome"
              accessibilityLabel="Nome"
              value={name}
              onChangeText={setName}
              autoCapitalize="words"
            />
          </View>
        ) : null}

        <View style={styles.field}>
          <Text style={styles.label}>Email</Text>
          <TextInput
            style={styles.input}
            placeholder="nome@esempio.it"
            accessibilityLabel="Email"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
          />
        </View>

        {mode !== 'reset' ? (
          <View style={styles.field}>
            <Text style={styles.label}>Password</Text>
            <View style={styles.passwordRow}>
              <TextInput
                style={styles.passwordInput}
                placeholder={mode === 'signup' ? 'Almeno 6 caratteri' : 'La tua password'}
                accessibilityLabel="Password"
                value={password}
                onChangeText={setPassword}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <TouchableOpacity
                style={styles.eyeButton}
                onPress={() => setShowPassword((v) => !v)}
                accessibilityRole="button"
                accessibilityLabel={showPassword ? 'Nascondi password' : 'Mostra password'}
              >
                <MaterialIcons
                  name={showPassword ? 'visibility-off' : 'visibility'}
                  size={22}
                  color="#4b5563"
                />
              </TouchableOpacity>
            </View>
          </View>
        ) : null}

        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        {info ? (
          <View style={styles.infoBox}>
            <Text style={styles.infoText}>{info}</Text>
          </View>
        ) : null}

        {needsConfirmation ? (
          <TouchableOpacity
            style={styles.resendButton}
            disabled={submitting}
            onPress={() => {
              void handleResend();
            }}
            accessibilityRole="button"
          >
            <Text style={styles.resendText}>Invia di nuovo l’email di conferma</Text>
          </TouchableOpacity>
        ) : null}

        <TouchableOpacity
          style={[styles.button, submitting ? styles.buttonDisabled : null]}
          onPress={() => {
            void handleAuth();
          }}
          disabled={submitting}
          accessibilityRole="button"
        >
          <Text style={styles.buttonText}>
            {submitting
              ? 'Attendere…'
              : mode === 'login'
                ? 'Accedi al profilo'
                : mode === 'signup'
                  ? 'Crea account'
                  : 'Invia link di recupero'}
          </Text>
        </TouchableOpacity>

        {mode === 'login' ? (
          <TouchableOpacity
            onPress={() => switchMode('reset')}
            accessibilityRole="button"
            style={styles.linkButton}
          >
            <Text style={styles.linkText}>Password dimenticata?</Text>
          </TouchableOpacity>
        ) : mode === 'reset' ? (
          <TouchableOpacity
            onPress={() => switchMode('login')}
            accessibilityRole="button"
            style={styles.linkButton}
          >
            <Text style={styles.linkText}>Torna all’accesso</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: '#f3f5f8',
  },
  container: {
    flexGrow: 1,
    padding: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  card: {
    width: '100%',
    maxWidth: 440,
    backgroundColor: '#ffffff',
    borderRadius: 14,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3,
  },
  modeTabs: {
    flexDirection: 'row',
    backgroundColor: '#f3f4f6',
    borderRadius: 10,
    padding: 4,
    marginBottom: 18,
  },
  modeTab: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 8,
    alignItems: 'center',
  },
  modeTabActive: {
    backgroundColor: '#ffffff',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 2,
    elevation: 1,
  },
  modeTabText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#4b5563',
  },
  modeTabTextActive: {
    color: '#0066cc',
    fontWeight: '700',
  },
  title: {
    fontSize: 21,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
    color: '#4b5563',
    marginBottom: 16,
  },
  message: {
    fontSize: 15,
    lineHeight: 22,
    color: '#444',
  },
  field: {
    marginBottom: 12,
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
    color: '#374151',
    marginBottom: 5,
  },
  input: {
    borderWidth: 1,
    borderColor: '#d1d5db',
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 15,
    borderRadius: 8,
    backgroundColor: '#ffffff',
    color: '#111827',
  },
  passwordRow: {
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
    paddingVertical: 11,
    fontSize: 15,
    color: '#111827',
  },
  eyeButton: {
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  errorBox: {
    backgroundColor: '#fef2f2',
    borderColor: '#fecaca',
    borderWidth: 1,
    borderRadius: 8,
    padding: 10,
    marginBottom: 10,
  },
  errorText: {
    color: '#b91c1c',
    fontSize: 13,
    lineHeight: 19,
  },
  infoBox: {
    backgroundColor: '#f0fdf4',
    borderColor: '#bbf7d0',
    borderWidth: 1,
    borderRadius: 8,
    padding: 10,
    marginBottom: 10,
  },
  infoText: {
    color: '#166534',
    fontSize: 13,
    lineHeight: 19,
  },
  resendButton: {
    marginBottom: 10,
    paddingVertical: 8,
    alignItems: 'center',
  },
  resendText: {
    color: '#0066cc',
    fontWeight: '700',
    fontSize: 14,
  },
  button: {
    backgroundColor: '#0066cc',
    paddingVertical: 13,
    borderRadius: 10,
    marginTop: 6,
    alignItems: 'center',
  },
  buttonDisabled: {
    opacity: 0.65,
  },
  buttonText: {
    color: '#ffffff',
    fontWeight: '700',
    fontSize: 16,
  },
  linkButton: {
    marginTop: 14,
    alignItems: 'center',
    paddingVertical: 4,
  },
  linkText: {
    color: '#0066cc',
    fontSize: 14,
    fontWeight: '600',
  },
});
