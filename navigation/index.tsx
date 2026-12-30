import React, { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { DefaultTheme, NavigationContainer, useNavigation } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useAuth } from '../contexts/AuthContext';
import AuthScreen from '../screens/AuthScreen';
import ExploreScreen from '../screens/ExploreScreen';
import MapScreen from '../screens/MapScreen';
import MemoryMapScreen from '../screens/MemoryMapScreen';
import PoiDetailScreen from '../screens/PoiDetailScreen';
import PoiEditorScreen from '../screens/PoiEditorScreen';
import ProfileScreen from '../screens/ProfileScreen';
import SceneScreen from '../screens/SceneScreen';
import TavolaraHomeScreen from '../screens/TavolaraHomeScreen';
import WeatherScreen from '../screens/WeatherScreen';
import WebcamScreen from '../screens/WebcamScreen';
import { MainTabParamList, RootStackParamList } from '../types/navigation';

const BottomTab = createBottomTabNavigator<MainTabParamList>();
const Stack = createNativeStackNavigator<RootStackParamList>();

const theme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: 'white',
  },
};

function AccountScreen() {
  const navigation = useNavigation();
  const { user, configured } = useAuth();

  useEffect(() => {
    const label = user ? 'Profilo' : configured ? 'Accedi' : 'Profilo';
    navigation.setOptions({
      title: label,
      tabBarLabel: label,
    });
  }, [navigation, user, configured]);

  if (!configured || !user) {
    return <AuthScreen />;
  }

  return <ProfileScreen />;
}

function HomeTabs() {
  const { user, loading, configured } = useAuth();

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator size="large" color="#0066cc" accessibilityLabel="Caricamento" />
      </View>
    );
  }

  const profileLabel = user ? 'Profilo' : configured ? 'Accedi' : 'Profilo';

  return (
    <BottomTab.Navigator
      initialRouteName="Explore"
      screenOptions={{
        headerShown: true,
        tabBarActiveTintColor: '#0066cc',
      }}
    >
      <BottomTab.Screen
        name="Explore"
        component={TavolaraHomeScreen}
        options={{
          title: 'Tavolara',
          tabBarLabel: 'Tavolara',
          tabBarIcon: ({ color, size }) => (
            <MaterialIcons name="explore" color={color} size={size} />
          ),
        }}
      />
      <BottomTab.Screen
        name="Map"
        component={MapScreen}
        options={{
          title: 'Mappa',
          tabBarLabel: 'Mappa',
          tabBarIcon: ({ color, size }) => <MaterialIcons name="map" color={color} size={size} />,
        }}
      />
      <BottomTab.Screen
        name="Weather"
        component={WeatherScreen}
        options={{
          title: 'Meteo',
          tabBarLabel: 'Meteo',
          tabBarIcon: ({ color, size }) => (
            <MaterialIcons name="cloud" color={color} size={size} />
          ),
        }}
      />
      <BottomTab.Screen
        name="Scene"
        component={SceneScreen}
        options={{
          title: 'Tavolara 3D',
          tabBarLabel: '3D',
          tabBarIcon: ({ color, size }) => (
            <MaterialIcons name="terrain" color={color} size={size} />
          ),
        }}
      />
      <BottomTab.Screen
        name="Profile"
        component={AccountScreen}
        options={{
          title: profileLabel,
          tabBarLabel: profileLabel,
          tabBarIcon: ({ color, size }) => (
            <MaterialIcons name={user ? 'person' : 'login'} color={color} size={size} />
          ),
        }}
      />
    </BottomTab.Navigator>
  );
}

export default function Navigation() {
  const { loading } = useAuth();

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator size="large" color="#0066cc" accessibilityLabel="Caricamento" />
      </View>
    );
  }

  return (
    <NavigationContainer theme={theme}>
      <Stack.Navigator>
        <Stack.Screen name="Home" component={HomeTabs} options={{ headerShown: false }} />
        <Stack.Screen
          name="WebcamLive"
          component={WebcamScreen}
          options={{ title: 'Webcam Live' }}
        />
        <Stack.Screen
          name="PoiEditor"
          component={PoiEditorScreen}
          options={{ title: 'Gestisci POI' }}
        />
        <Stack.Screen
          name="PoiDetail"
          component={PoiDetailScreen}
          options={{ title: 'Scheda luogo' }}
        />
        <Stack.Screen
          name="MemoryMap"
          component={MemoryMapScreen}
          options={{ title: 'Mappa dei miei ricordi' }}
        />
        <Stack.Screen
          name="ExploreCatalog"
          component={ExploreScreen}
          options={{ title: 'Tutti i luoghi' }}
        />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
