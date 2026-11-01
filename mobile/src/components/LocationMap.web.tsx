import { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { useColors } from '../context/ThemeContext';
import { locationMapDocument } from '../lib/locationMap';
import { validPoint } from '../lib/onboarding';
import type { LocationMapProps } from './LocationMap';
import { Button, Message } from './ui';

export default function LocationMap({ initial, onPick }: LocationMapProps) {
  const colors = useColors();
  const frame = useRef<HTMLIFrameElement>(null);
  const [failed, setFailed] = useState(false), [version, setVersion] = useState(0);
  const html = useMemo(() => locationMapDocument(initial, colors.primary), [initial, colors.primary]);
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow || event.data?.source !== 'hanaply-location') return;
      if (event.data.kind === 'point' && validPoint(event.data.point)) onPick(event.data.point);
      if (event.data.kind === 'error') setFailed(true);
    };
    window.addEventListener('message', receive); return () => window.removeEventListener('message', receive);
  }, [onPick]);
  if (failed) return <View style={{ gap: 10 }}><Message>Map unavailable. Try again or use your device location.</Message><Button title="Retry location map" secondary onPress={() => { setFailed(false); setVersion(value => value + 1); }} /></View>;
  return <iframe key={version} ref={frame} title="Choose your service location" sandbox="allow-scripts allow-popups" srcDoc={html} style={{ width: '100%', height: 290, border: '1px solid ' + colors.border, borderRadius: 12 }} />;
}
