import { router, useLocalSearchParams } from 'expo-router';
import { Text } from 'react-native';
import ClientPaymentsScreen from '../components/ClientPaymentsScreen';
import WorkerPaymentsScreen from '../components/WorkerPaymentsScreen';
import { Brand, Button, Page, styles } from '../components/ui';
import { useSession } from '../context/SessionContext';
import { useColors } from '../context/ThemeContext';
import { paymentRequestId } from '../lib/qr';

export default function PaymentsScreen() {
  const colors = useColors(), { account } = useSession();
  const target = paymentRequestId(useLocalSearchParams<{ requestId?: string }>().requestId);
  return <Page><Brand subtitle={account?.user.role === 'worker' ? 'Worker workspace' : 'Client workspace'} /><Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>Payments</Text>
    <Button title="Back to workspace" secondary onPress={() => { if (router.canGoBack()) router.back(); else router.replace('/account'); }} />
    {account?.user.role === 'worker' ? <WorkerPaymentsScreen /> : <ClientPaymentsScreen key={target || 'list'} targetRequestId={target} />}
  </Page>;
}
