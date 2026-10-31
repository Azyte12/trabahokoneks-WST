import { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { useColors } from '../context/ThemeContext';
import { mapDocument } from '../lib/map';
import type { WorkerMapProps } from './WorkerMap';
import { Button, Message } from './ui';

export default function WorkerMap({ workers, origin, onSelect }: WorkerMapProps) {
  const colors = useColors();
  const frame = useRef<HTMLIFrameElement>(null);
  const [failed, setFailed] = useState(false), [version, setVersion] = useState(0);
  const html = useMemo(() => mapDocument(workers, origin, colors.primary), [workers, origin, colors.primary]);
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow || event.data?.source !== 'hanaply-map') return;
      if (event.data.kind === 'error') setFailed(true);
      if (event.data.kind === 'select' && Number.isSafeInteger(event.data.id) && workers.some(worker => worker.worker_id === event.data.id)) onSelect(event.data.id);
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [workers, onSelect]);
  if (failed) return <View style={{ gap: 10 }}><Message>Map unavailable. You can still browse the workers below.</Message><Button title="Retry map" secondary onPress={() => { setFailed(false); setVersion(value => value + 1); }} /></View>;
  return <iframe ref={frame} key={version} title="Worker locations around Bongabong" srcDoc={html} sandbox="allow-scripts allow-popups" style={{ width: '100%', height: 270, border: '1px solid ' + colors.border, borderRadius: 12 }} />;
}
