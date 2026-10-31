import { useMemo, useState } from 'react';
import { Linking, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { useColors } from '../context/ThemeContext';
import { serverOrigin } from '../lib/config';
import { mapDocument } from '../lib/map';
import type { Origin, Worker } from '../lib/types';
import { Button, Message } from './ui';

export type WorkerMapProps = { workers: Worker[]; origin: Origin; onSelect(id: number): void };

export default function WorkerMap({ workers, origin, onSelect }: WorkerMapProps) {
  const colors = useColors();
  const [failed, setFailed] = useState(false), [version, setVersion] = useState(0);
  const html = useMemo(() => mapDocument(workers, origin, colors.primary), [workers, origin, colors.primary]);
  const source = useMemo(() => ({ html, baseUrl: serverOrigin + '/' }), [html]);
  if (failed) return <View style={{ gap: 10 }}><Message>Map unavailable. You can still browse the workers below.</Message><Button title="Retry map" secondary onPress={() => { setFailed(false); setVersion(value => value + 1); }} /></View>;
  return <View style={{ height: 270, overflow: 'hidden', borderRadius: 12, borderWidth: 1, borderColor: colors.border }}>
    <WebView key={version} source={source} originWhitelist={['*']} applicationNameForUserAgent="HanaplyMobile/0.1" javaScriptEnabled domStorageEnabled={false}
      mixedContentMode="never" allowFileAccess={false} setSupportMultipleWindows={false}
      onError={() => setFailed(true)} onHttpError={() => setFailed(true)}
      onShouldStartLoadWithRequest={request => {
        if (request.url === 'https://www.openstreetmap.org/copyright') { void Linking.openURL(request.url); return false; }
        return request.url === 'about:blank' || request.url === serverOrigin + '/';
      }}
      onMessage={event => {
        try {
          const message = JSON.parse(event.nativeEvent.data);
          if (message.kind === 'error') setFailed(true);
          if (message.kind === 'select' && Number.isSafeInteger(message.id) && workers.some(worker => worker.worker_id === message.id)) onSelect(message.id);
        } catch { /* Ignore messages that are not part of the map protocol. */ }
      }} />
  </View>;
}
