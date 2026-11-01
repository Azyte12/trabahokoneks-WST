import * as Location from 'expo-location';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Text } from 'react-native';
import { useColors } from '../context/ThemeContext';
import { validPoint } from '../lib/onboarding';
import type { Point } from '../lib/types';
import LocationMap from './LocationMap';
import { Button, Dialog, Message, styles } from './ui';

export default function LocationDialog({ initial, onClose, onConfirm, title = 'Choose service location', description = 'Tap the map where you offer your services. Pinch or zoom for a closer view.' }: { initial: Point | null; onClose(): void; onConfirm(point: Point): void; title?: string; description?: string }) {
  const colors = useColors();
  const [seed, setSeed] = useState(initial), [selected, setSelected] = useState(initial), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const version = useRef(0), mounted = useRef(true);
  const stop = useCallback(() => { mounted.current = false; ++version.current; }, []);
  useEffect(() => { mounted.current = true; return stop; }, [stop]);
  const pick = useCallback((point: Point) => { ++version.current; setBusy(false); setSelected(point); setError(''); }, []);
  const locate = async () => {
    const current = ++version.current; setBusy(true); setError('');
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!mounted.current || current !== version.current) return;
      if (permission.status !== 'granted') throw new Error('Location permission was not granted. You can tap the map instead.');
      const position = await Promise.race([Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }), new Promise<never>((_resolve, reject) => { timer = setTimeout(() => reject(new Error('Location took too long. Try again or tap the map.')), 15000); })]);
      if (!mounted.current || current !== version.current) return;
      const point = { latitude: position.coords.latitude, longitude: position.coords.longitude };
      if (!validPoint(point)) throw new Error('Your device returned an invalid location. Tap the map instead.');
      setSelected(point); setSeed(point);
    } catch (e) { if (mounted.current && current === version.current) setError(e instanceof Error ? e.message : 'Unable to get your location. Tap the map instead.'); }
    finally { clearTimeout(timer); if (mounted.current && current === version.current) setBusy(false); }
  };
  return <Dialog title={title} onClose={onClose}>
    <Text style={[styles.text, { color: colors.text }]}>{description}</Text>
    {!!error && <Message error>{error}</Message>}<LocationMap initial={seed} onPick={pick} />
    <Text accessibilityLabel="Selected service location" style={[styles.small, { color: colors.muted }]}>{selected ? `${selected.latitude.toFixed(6)}, ${selected.longitude.toFixed(6)}` : 'No location selected. The map starts at Bongabong town centre.'}</Text>
    <Button title="Use my location" secondary busy={busy} onPress={() => void locate()} /><Button title="Use this location" disabled={!selected || busy} onPress={() => { if (selected) onConfirm(selected); }} />
  </Dialog>;
}
