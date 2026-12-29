import React, { useEffect } from 'react';
import { Platform } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider } from './contexts/AuthContext';
import { ScenarioProvider } from './contexts/ScenarioContext';
import Navigation from './navigation';

export default function App() {
  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.documentElement.lang = 'it';
    }
  }, []);

  return (
    <SafeAreaProvider>
      <AuthProvider>
        <ScenarioProvider>
          <Navigation />
          <StatusBar style="dark" />
        </ScenarioProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
