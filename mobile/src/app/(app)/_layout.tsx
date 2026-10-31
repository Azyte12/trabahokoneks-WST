import { Tabs } from 'expo-router';
import { Text } from 'react-native';
import { useSession } from '../../context/SessionContext';
import { useColors } from '../../context/ThemeContext';

export default function AppTabs() {
  const colors = useColors();
  const worker = useSession().account?.user.role === 'worker';
  return <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: colors.primary, tabBarInactiveTintColor: colors.muted,
    tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border }, tabBarLabelStyle: { fontSize: 12, fontWeight: '600' } }}>
    <Tabs.Screen name="index" options={{ title: worker ? 'Overview' : 'Find workers', tabBarIcon: ({ color }) => <Text style={{ color, fontSize: 22 }}>⌕</Text> }} />
    <Tabs.Screen name="account" options={{ title: 'Account', tabBarIcon: ({ color }) => <Text style={{ color, fontSize: 21 }}>☰</Text> }} />
  </Tabs>;
}
