import { useState } from 'react';
import { Linking } from 'react-native';
import { checkoutUrl } from '../lib/payments';
import { Button, Message } from './ui';

export default function CheckoutLink({ url }: { url: string }) {
  const [error, setError] = useState('');
  const open = async () => { setError(''); try { await Linking.openURL(checkoutUrl(url)); } catch { setError('Unable to open the browser. Your existing checkout is saved; try opening it again.'); } };
  return <>{!!error && <Message error>{error}</Message>}<Button title="Open Xendit checkout" onPress={() => void open()} /></>;
}
