import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { useAuth } from '../contexts/AuthContext';
import AuthScreen from '../screens/AuthScreen';
import ExploreScreen from '../screens/ExploreScreen';
import MapScreen from '../screens/MapScreen';
import ProfileScreen from '../screens/ProfileScreen';
import SceneScreen from '../screens/SceneScreen';
import WeatherScreen from '../screens/WeatherScreen';
import { MainTabParamList } from '../types/navigation';

const BottomTab = createBottomTabNavigator<MainTabParamList>();

const theme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: 'white',
  },
};

function AccountScreen() {
  const { user, configured } = useAuth();

  if (!configured || !user) {
    return <AuthScreen />;
  }

  return <ProfileScreen />;
}

export default function Navigation() {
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
    <NavigationContainer theme={theme}>
      <BottomTab.Navigator
        initialRouteName="Map"
        screenOptions={{
          headerShown: true,
          tabBarActiveTintColor: '#0066cc',
        }}
      >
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
          name="Explore"
          component={ExploreScreen}
          options={{
            title: 'Esplora',
            tabBarLabel: 'Esplora',
            tabBarIcon: ({ color, size }) => (
              <MaterialIcons name="explore" color={color} size={size} />
            ),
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
    </NavigationContainer>
  );
}
