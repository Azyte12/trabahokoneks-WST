import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ThemeProvider, useColors } from '../context/ThemeContext';
import { SessionProvider, useSession } from '../context/SessionContext';
import { Brand, Button, Message, Page } from '../components/ui';
import { foreground } from '../lib/theme';
import PushProvider from '../context/PushProvider';

function Navigation() {
  const { account, initializing, recoveryError, retry, signOut } = useSession();
  const colors = useColors();
  const [logoutError, setLogoutError] = useState('');
  const clearSession = async () => { setLogoutError(''); try { await signOut(); } catch { setLogoutError('Unable to clear your saved sign-in. Please try again.'); } };
  if (initializing) return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background }}><ActivityIndicator size="large" color={colors.primary} /></View>;
  if (recoveryError) return <Page><Brand /><Message error>{logoutError || recoveryError}</Message><Button title="Try again" onPress={() => void retry()} /><Button title="Sign out on this device" secondary onPress={() => void clearSession()} /></Page>;
  return <><StatusBar style={foreground(colors.background) === '#ffffff' ? 'light' : 'dark'} /><Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
    <Stack.Protected guard={!account}><Stack.Screen name="sign-in" /><Stack.Screen name="register" /></Stack.Protected>
    <Stack.Protected guard={!!account}><Stack.Screen name="(app)" /><Stack.Screen name="onboarding" /><Stack.Screen name="payments" /><Stack.Screen name="calendar" /><Stack.Screen name="reviews" /><Stack.Screen name="support" /><Stack.Screen name="push-settings" /></Stack.Protected>
  </Stack></>;
}

export default function RootLayout() {
  return <SafeAreaProvider><ThemeProvider><SessionProvider><PushProvider><Navigation /></PushProvider></SessionProvider></ThemeProvider></SafeAreaProvider>;
}
