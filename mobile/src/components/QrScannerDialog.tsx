import { CameraView, useCameraPermissions } from 'expo-camera';
import { useEffect, useRef, useState } from 'react';
import { AppState, Linking, View } from 'react-native';
import { api } from '../lib/api';
import { parsePaymentQr } from '../lib/qr';
import type { PayableRequest } from '../lib/types';
import { Button, Dialog, Input, Message } from './ui';

export default function QrScannerDialog({ onClose, onBooking }: { onClose(): void; onBooking(row: PayableRequest): void }) {
  const [permission, requestPermission] = useCameraPermissions();
  const [camera, setCamera] = useState(false), [active, setActive] = useState(AppState.currentState === 'active'), [code, setCode] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const sending = useRef(false), mounted = useRef(true), request = useRef<AbortController | null>(null);
  useEffect(() => { mounted.current = true; const subscription = AppState.addEventListener('change', state => setActive(state === 'active')); return () => { mounted.current = false; subscription.remove(); request.current?.abort(); }; }, []);
  const lookup = async (value: string) => {
    if (sending.current) return;
    let id;
    try { id = parsePaymentQr(value); } catch (e) { setCamera(false); setError(e instanceof Error ? e.message : 'Unable to read this code.'); return; }
    sending.current = true; setBusy(true); setCamera(false); setError('');
    const controller = new AbortController(); request.current = controller;
    try { const result = await api.request<{ request: PayableRequest }>(`/client/payable-requests/${id}`, { signal: controller.signal }); if (mounted.current && !controller.signal.aborted) onBooking(result.request); }
    catch (e) { if (mounted.current) setError(e instanceof Error ? e.message : 'Unable to load this booking.'); }
    finally { sending.current = false; if (mounted.current) setBusy(false); }
  };
  const openCamera = async () => { setError(''); try { const result = permission?.granted ? permission : await requestPermission(); if (!mounted.current) return; if (result.granted) setCamera(true); else setError('Camera permission was not granted. You can paste the payment code instead.'); } catch { if (mounted.current) setError('Camera unavailable. You can paste the payment code instead.'); } };
  return <Dialog title="Scan booking payment QR" onClose={onClose} busy={busy}>
    <Message>Scan the Worker’s Hanaply code for your completed booking. Scanning opens a review; it does not make or confirm a payment.</Message>
    {!!error && <Message error>{error}</Message>}
    {camera && active && permission?.granted && <View style={{ height: 260, borderRadius: 12, overflow: 'hidden' }}><CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={event => { if (event.type === 'qr') void lookup(event.data); }} onMountError={() => { setCamera(false); setError('Camera unavailable. You can paste the payment code instead.'); }} /></View>}
    <Button title={camera ? 'Stop camera' : 'Open camera'} secondary disabled={busy} onPress={() => { if (camera) setCamera(false); else void openCamera(); }} />
    {permission?.canAskAgain === false && !permission.granted && <Button title="Open Android settings" secondary onPress={() => void Linking.openSettings()} />}
    <Input label="Payment code" value={code} onChangeText={setCode} editable={!busy} autoCapitalize="none" autoCorrect={false} maxLength={200} placeholder="hanaply://payments?requestId=…&v=1" />
    <Button title="Review payment code" busy={busy} disabled={!code.trim()} onPress={() => void lookup(code)} />
  </Dialog>;
}
