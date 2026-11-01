import { useMemo, useState } from 'react';
import { Linking, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { useColors } from '../context/ThemeContext';
import { serverOrigin } from '../lib/config';
import { locationMapDocument } from '../lib/locationMap';
import { validPoint } from '../lib/onboarding';
import type { Point } from '../lib/types';
import { Button, Message } from './ui';

export type LocationMapProps = { initial: Point | null; onPick(point: Point): void };
export default function LocationMap({ initial, onPick }: LocationMapProps) {
  const colors = useColors();
  const [failed, setFailed] = useState(false), [version, setVersion] = useState(0);
  const html = useMemo(() => locationMapDocument(initial, colors.primary), [initial, colors.primary]);
  const source = useMemo(() => ({ html, baseUrl: serverOrigin + '/' }), [html]);
  if (failed) return <View style={{ gap: 10 }}><Message>Map unavailable. Try again or use your device location.</Message><Button title="Retry location map" secondary onPress={() => { setFailed(false); setVersion(value => value + 1); }} /></View>;
  return <View style={{ height: 290, borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: colors.border }}><WebView key={version} source={source} originWhitelist={['*']} javaScriptEnabled domStorageEnabled={false} allowFileAccess={false} mixedContentMode="never" setSupportMultipleWindows={false} applicationNameForUserAgent="HanaplyMobile/0.1"
    onError={() => setFailed(true)} onHttpError={() => setFailed(true)} onShouldStartLoadWithRequest={request => {
      if (request.url === 'https://www.openstreetmap.org/copyright') { void Linking.openURL(request.url); return false; }
      return request.url === 'about:blank' || request.url === serverOrigin + '/';
    }} onMessage={event => { try { const message = JSON.parse(event.nativeEvent.data); if (message.kind === 'point' && validPoint(message.point)) onPick(message.point); if (message.kind === 'error') setFailed(true); } catch { /* Ignore unrelated map messages. */ } }} /></View>;
}
