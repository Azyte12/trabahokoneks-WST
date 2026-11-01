import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Text, View } from 'react-native';
import { useComposer, useMessaging } from '../context/MessagingContext';
import { useSession } from '../context/SessionContext';
import { useColors } from '../context/ThemeContext';
import { api } from '../lib/api';
import { messageDate, readSnapshot } from '../lib/messaging';
import type { Job, MessagePage } from '../lib/types';
import { useApiResource } from '../lib/useApiResource';
import { Button, Dialog, Input, Message, styles } from './ui';

export default function MessageThread({ requestId, onClose, onRead }: { requestId: number; onClose(): void; onRead(): Promise<unknown> }) {
  const colors = useColors();
  const { account } = useSession();
  const { refreshUnread } = useMessaging();
  const { outbox, composer } = useComposer(requestId);
  const [selection, setSelection] = useState({ page: 1, revision: composer.revision });
  const page = selection.revision === composer.revision ? selection.page : 1;
  const resource = useApiResource<MessagePage>(`/requests/${requestId}/messages?page=${page}`, 10000, composer.revision);
  const meta = useApiResource<{ request: Job }>(`/requests/${requestId}`, 30000);
  const messages = resource.data;
  const acknowledged = useRef(0);
  const [readError, setReadError] = useState('');
  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    const subscription = AppState.addEventListener('change', status => { if (status !== 'active') controller.abort(); });
    const cutoff = readSnapshot(page, messages?.read_through_notification_id, AppState.currentState === 'active');
    if (cutoff !== null && cutoff > acknowledged.current) {
      void api.request(`/requests/${requestId}/messages/read`, { method: 'PATCH', body: { through_notification_id: cutoff }, signal: controller.signal }).then(async () => {
        if (controller.signal.aborted) return;
        acknowledged.current = cutoff; setReadError('');
        await Promise.all([onRead(), refreshUnread()]);
      }).catch(error => { if (!controller.signal.aborted) setReadError(error instanceof Error ? error.message : 'Unable to update the unread count.'); });
    }
    return () => { controller.abort(); subscription.remove(); };
  }, [messages, page, requestId, onRead, refreshUnread]));
  const pending = composer.pending;
  const canSend = !!messages && !resource.error && !meta.error && !pending && !!composer.draft.trim();
  const footer = <View style={{ gap: 10 }}>
    <View style={styles.row}><Button title="Newer" accessibilityLabel="Newer messages" compact secondary disabled={resource.loading || page <= 1} onPress={() => setSelection({ page: page - 1, revision: composer.revision })} /><Text style={[styles.small, { color: colors.text }]}>Page {page} of {messages?.last_page || page}</Text><Button title="Older" accessibilityLabel="Older messages" compact secondary disabled={resource.loading || !messages || page >= messages.last_page} onPress={() => setSelection({ page: page + 1, revision: composer.revision })} /></View>
    {!!composer.error && <Message error>{composer.error}</Message>}{!!composer.notice && <Message>{composer.notice}</Message>}
    <Input label="Message" value={composer.draft} onChangeText={value => outbox.setDraft(requestId, value)} multiline maxLength={3000} editable={!pending} style={{ minHeight: 56, maxHeight: 95, textAlignVertical: 'top' }} />
    {pending?.status === 'uncertain' ? <Button title="Retry send" onPress={() => void outbox.retry(requestId)} /> : <Button title="Send message" busy={pending?.status === 'sending'} disabled={!canSend} onPress={() => void outbox.send(requestId)} />}
  </View>;
  return <Dialog title={`Request #${requestId} messages`} onClose={onClose} footer={footer} followEnd={page === 1}>
    {!!meta.data && <Text style={[styles.small, { color: colors.muted }]}>{account?.user.role === 'worker' ? meta.data.request.client_name : meta.data.request.worker_name} · {meta.data.request.job_description}</Text>}
    {(!!resource.error || !!meta.error || !!readError) && <Message error>{resource.error || meta.error || readError}</Message>}
    <Button title="Refresh messages" compact secondary disabled={resource.loading} onPress={() => void resource.refresh()} />
    {resource.loading && !messages && <ActivityIndicator color={colors.primary} />}
    <View accessibilityRole="list" accessibilityLabel="Conversation history" style={{ gap: 14 }}>{[...(messages?.data || [])].reverse().map(row => <View key={row.id} style={{ gap: 6, borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 12, backgroundColor: row.sender_id === account?.user.user_id ? colors.background : colors.surface }}>
      <Text style={[styles.label, { color: colors.text }]}>{row.sender_id === account?.user.user_id ? 'You' : row.sender_name}</Text><Text style={[styles.small, { color: colors.muted }]}>{messageDate(row.created_at)}</Text><Text selectable style={[styles.text, { color: colors.text }]}>{row.body}</Text>
    </View>)}</View>
    {messages?.data.length === 0 && <Text style={[styles.text, { color: colors.muted }]}>No messages yet. Start the conversation below.</Text>}
  </Dialog>;
}
