import React, { useState } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useAuth } from '../contexts/AuthContext';

export default function AuthScreen() {
  const { configured, loading, signIn, signUp } = useAuth();
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!configured) {
    return (
      <View style={styles.container}>
        <Text style={styles.title}>Accesso non configurato</Text>
        <Text style={styles.message}>
          Per registrarti e salvare le preferenze copia .env.example in .env e inserisci l’URL e la
          chiave anon di Supabase. La mappa e l’elenco funzionano intanto con i punti di esempio di
          Tavolara.
        </Text>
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

  const handleAuth = async () => {
    setError('');
    setInfo('');

    const trimmedEmail = email.trim();
    const trimmedName = name.trim();

    if (!trimmedEmail || !password) {
      setError('Inserisci email e password.');
      return;
    }

    if (!isLogin && trimmedName.length === 0) {
      setError('Inserisci il nome.');
      return;
    }

    if (!isLogin && password.length < 6) {
      setError('La password deve avere almeno 6 caratteri.');
      return;
    }

    try {
      setSubmitting(true);
      if (isLogin) {
        await signIn(trimmedEmail, password);
      } else {
        const result = await signUp(trimmedEmail, password, trimmedName);
        if (result === 'confirm-email') {
          setInfo('Controlla la posta per confermare l’account, poi accedi.');
          setIsLogin(true);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Operazione non riuscita.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>{isLogin ? 'Accedi' : 'Crea account'}</Text>

      {!isLogin ? (
        <TextInput
          style={styles.input}
          placeholder="Nome"
          accessibilityLabel="Nome"
          value={name}
          onChangeText={setName}
          autoCapitalize="words"
        />
      ) : null}

      <TextInput
        style={styles.input}
        placeholder="Email"
        accessibilityLabel="Email"
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
      />

      <TextInput
        style={styles.input}
        placeholder="Password"
        accessibilityLabel="Password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoCapitalize="none"
      />

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {info ? <Text style={styles.info}>{info}</Text> : null}

      <TouchableOpacity
        style={[styles.button, submitting ? styles.buttonDisabled : null]}
        onPress={() => {
          void handleAuth();
        }}
        disabled={submitting}
        accessibilityRole="button"
      >
        <Text style={styles.buttonText}>
          {submitting ? 'Attendere…' : isLogin ? 'Accedi' : 'Registrati'}
        </Text>
      </TouchableOpacity>

      <TouchableOpacity
        onPress={() => {
          setIsLogin((current) => !current);
          setError('');
          setInfo('');
        }}
        accessibilityRole="button"
      >
        <Text style={styles.switchText}>
          {isLogin ? 'Non hai un account? Registrati' : 'Hai già un account? Accedi'}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 20,
    justifyContent: 'center',
    backgroundColor: '#ffffff',
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    marginBottom: 20,
    textAlign: 'center',
  },
  message: {
    fontSize: 16,
    lineHeight: 24,
    color: '#444',
    textAlign: 'center',
  },
  input: {
    borderWidth: 1,
    borderColor: '#ddd',
    padding: 10,
    fontSize: 16,
    borderRadius: 6,
    marginBottom: 10,
  },
  button: {
    backgroundColor: '#0066cc',
    padding: 14,
    borderRadius: 6,
    marginTop: 10,
  },
  buttonDisabled: {
    opacity: 0.7,
  },
  buttonText: {
    color: 'white',
    textAlign: 'center',
    fontWeight: 'bold',
    fontSize: 16,
  },
  error: {
    color: '#b00020',
    marginBottom: 10,
  },
  info: {
    color: '#1b5e20',
    marginBottom: 10,
  },
  switchText: {
    color: '#0066cc',
    textAlign: 'center',
    marginTop: 20,
  },
});
