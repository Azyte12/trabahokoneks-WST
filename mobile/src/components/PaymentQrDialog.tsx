import { Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { useColors } from '../context/ThemeContext';
import { pesos } from '../lib/discovery';
import { parsePaymentQr } from '../lib/qr';
import { useApiResource } from '../lib/useApiResource';
import { Button, DataRow, Dialog, Message, styles } from './ui';

export default function PaymentQrDialog({ requestId, onClose }: { requestId: number; onClose(): void }) {
  const colors = useColors();
  const resource = useApiResource<{ request_id: number; amount: string | number; currency: string; client_name: string; value: string }>(`/worker/requests/${requestId}/payment-qr`, 30000);
  const data = resource.data;
  let valid = false;
  try { valid = !!data && data.currency === 'PHP' && data.request_id === requestId && parsePaymentQr(data.value) === requestId; } catch { /* Invalid provider data must never become a payment code. */ }
  return <Dialog title={`Payment QR for request #${requestId}`} onClose={onClose}>
    {!!resource.error && <Message error>{resource.error}</Message>}
    <Message>Ask the Client who booked this job to scan the code in Hanaply. They will review the booking and open Xendit checkout. Payment and your GCash payout are confirmed separately.</Message>
    {valid && data && !resource.error && <><DataRow label="Client" value={data.client_name} /><DataRow label="Amount" value={pesos(data.amount)} /><View accessibilityLabel="Booking payment QR code" style={{ alignSelf: 'center', padding: 20, backgroundColor: '#ffffff', borderRadius: 8 }}><QRCode value={data.value} size={210} color="#000000" backgroundColor="#ffffff" quietZone={8} ecl="M" /></View><Text selectable accessibilityLabel="Booking payment code" style={[styles.small, { color: colors.text }]}>{data.value}</Text></>}
    <Button title="Refresh payment QR" secondary disabled={resource.loading} onPress={() => void resource.refresh()} />
  </Dialog>;
}
