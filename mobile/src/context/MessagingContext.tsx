import { randomUUID } from 'expo-crypto';
import { createContext, useContext, useState, useSyncExternalStore, type PropsWithChildren } from 'react';
import { api } from '../lib/api';
import { MessageOutbox } from '../lib/messaging';
import type { NotificationPage } from '../lib/types';
import { useApiResource } from '../lib/useApiResource';
import { usePush } from './PushContext';

type MessagingValue = { outbox: MessageOutbox; unread: number; refreshUnread(): Promise<unknown> };
const Context = createContext<MessagingValue | null>(null);

export function MessagingProvider({ children }: PropsWithChildren) {
  const [outbox] = useState(() => new MessageOutbox((id, body) => api.request(`/requests/${id}/messages`, { method: 'POST', body }), randomUUID));
  const { revision } = usePush();
  const unread = useApiResource<NotificationPage>('/notifications?page=1', 15000, revision);
  return <Context.Provider value={{ outbox, unread: unread.data?.unread_count || 0, refreshUnread: unread.refresh }}>{children}</Context.Provider>;
}
export function useMessaging() {
  const value = useContext(Context);
  if (!value) throw new Error('MessagingProvider is required.');
  return value;
}
export function useComposer(requestId: number) {
  const { outbox } = useMessaging();
  useSyncExternalStore(outbox.subscribe, outbox.snapshot, outbox.snapshot);
  return { outbox, composer: outbox.get(requestId) };
}
