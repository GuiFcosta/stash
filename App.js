import React from 'react';
import { ActivityIndicator, View, Platform } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import { useFonts } from '@expo-google-fonts/space-grotesk';
import {
  SpaceGrotesk_400Regular,
  SpaceGrotesk_500Medium,
  SpaceGrotesk_600SemiBold,
  SpaceGrotesk_700Bold,
} from '@expo-google-fonts/space-grotesk';
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from '@expo-google-fonts/inter';
import { MonthProvider } from './src/context/MonthContext';
import { ThemeProvider, useTheme } from './src/context/ThemeContext';
import { AuthProvider, useAuth } from './src/context/AuthContext';
import { ToastProvider } from './src/context/ToastContext';

// Importar os ecrãs
import HomeScreen from './src/screens/HomeScreen';
import GoalsScreen from './src/screens/GoalsScreen';
import ChatScreen from './src/screens/ChatScreen';
import ProfileScreen from './src/screens/ProfileScreen';
import AuthScreen from './src/screens/AuthScreen';
import ReportsScreen from './src/screens/ReportsScreen';
import './src/services/NotificationService'; // Inicializa handlers de notificação

const Tab = createBottomTabNavigator();

function MainTabs() {
  const { colors, isDarkMode } = useTheme();
  const insets = useSafeAreaInsets();
  const bottomInset = Math.max(insets.bottom, Platform.OS === 'android' ? 16 : 10);

  return (
    <NavigationContainer>
      <Tab.Navigator
        screenOptions={({ route }) => ({
          headerShown: false,
          tabBarActiveTintColor: colors.textDark,
          tabBarInactiveTintColor: colors.textLight,
          tabBarItemStyle: {
            paddingVertical: 4,
          },
          tabBarIconStyle: {
            width: 52,
            height: 32,
            overflow: 'visible',
          },
          tabBarLabelStyle: {
            fontFamily: 'Inter_600SemiBold',
            fontSize: 10.5,
            letterSpacing: 0,
            marginTop: 2,
          },
          tabBarStyle: {
            backgroundColor: colors.cardBg,
            borderTopColor: colors.borderSubtle || '#E5E7EB',
            borderTopWidth: 1,
            shadowColor: '#0F172A',
            shadowOffset: { width: 0, height: -4 },
            shadowOpacity: 0.04,
            shadowRadius: 12,
            elevation: 8,
            height: 62 + bottomInset,
            paddingBottom: bottomInset + 4,
            paddingTop: 8,
          },
          tabBarIcon: ({ focused, color }) => {
            if (route.name === 'Assistente') {
              return (
                <View
                  style={{
                    minWidth: 48,
                    height: 30,
                    alignItems: 'center',
                    justifyContent: 'center',
                    paddingHorizontal: 13,
                    borderRadius: 999,
                    backgroundColor: focused
                      ? '#10B981'
                      : isDarkMode
                        ? '#1F2937'
                        : '#111827',
                    borderWidth: !focused && isDarkMode ? 1 : 0,
                    borderColor: '#065F46',
                    shadowColor: '#10B981',
                    shadowOffset: { width: 0, height: 2 },
                    shadowOpacity: focused ? 0.35 : 0.12,
                    shadowRadius: 6,
                    elevation: 3,
                  }}
                >
                  <Ionicons
                    name={focused ? 'sparkles' : 'mic-outline'}
                    size={18}
                    color={focused ? '#FFFFFF' : isDarkMode ? '#34D399' : '#FFFFFF'}
                    style={{ width: 20, textAlign: 'center', lineHeight: 20 }}
                  />
                </View>
              );
            }

            let iconName;
            if (route.name === 'Início') {
              iconName = focused ? 'home' : 'home-outline';
            } else if (route.name === 'Objetivos') {
              iconName = focused ? 'flag' : 'flag-outline';
            } else if (route.name === 'Relatórios') {
              iconName = focused ? 'stats-chart' : 'stats-chart-outline';
            } else if (route.name === 'Perfil' || route.name === 'Meu Perfil') {
              iconName = focused ? 'person' : 'person-outline';
            }
            return (
              <View
                style={{
                  minWidth: 46,
                  height: 28,
                  alignItems: 'center',
                  justifyContent: 'center',
                  paddingHorizontal: 12,
                  borderRadius: 999,
                  backgroundColor: focused ? colors.primarySoft : 'transparent',
                }}
              >
                <Ionicons
                  name={iconName}
                  size={20}
                  color={focused ? colors.primaryLight : color}
                  style={{ width: 22, textAlign: 'center', lineHeight: 22 }}
                />
              </View>
            );
          },
        })}
      >
        <Tab.Screen name="Início" component={HomeScreen} />
        <Tab.Screen name="Objetivos" component={GoalsScreen} />
        <Tab.Screen name="Assistente" component={ChatScreen} />
        <Tab.Screen name="Relatórios" component={ReportsScreen} />
        <Tab.Screen name="Perfil" component={ProfileScreen} options={{ tabBarLabel: 'Perfil' }} />
      </Tab.Navigator>
    </NavigationContainer>
  );
}

function RootNavigation() {
  const { user, loading } = useAuth();
  const { colors } = useTheme();

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.background }}>
        <ActivityIndicator size="large" color={colors.primaryLight} />
      </View>
    );
  }

  if (!user) {
    return <AuthScreen />;
  }

  return <MainTabs />;
}

export default function App() {
  const [fontsLoaded, fontError] = useFonts({
    SpaceGrotesk_400Regular,
    SpaceGrotesk_500Medium,
    SpaceGrotesk_600SemiBold,
    SpaceGrotesk_700Bold,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    ...(Ionicons.font || {}),
  });

  if (!fontsLoaded && !fontError) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#F8FAFC' }}>
        <ActivityIndicator size="large" color="#10B981" />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <AuthProvider>
        <ThemeProvider>
          <ToastProvider>
            <MonthProvider>
              <RootNavigation />
            </MonthProvider>
          </ToastProvider>
        </ThemeProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
