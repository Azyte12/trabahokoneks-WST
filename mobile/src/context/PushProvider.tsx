import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Crypto from 'expo-crypto';
import * as Device from 'expo-device';
import { router, useRootNavigationState } from 'expo-router';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PropsWithChildren } from 'react';
import { AppState, Platform } from 'react-native';
import { api } from '../lib/api';
import { ownPush, pushData, uuidPattern, type PushData, type PushIdentity } from '../lib/push';
import { currentPushIdentity, pushIdentity, savePushIdentity } from '../lib/pushStorage';
import { useSession } from './SessionContext';
import { PushContext, type PushState } from './PushContext';

type Notifications = typeof import('expo-notifications');
const projectId = Constants.expoConfig?.extra?.eas?.projectId || Constants.easConfig?.projectId;
const supported = Platform.OS === 'android' && Device.isDevice && Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;
const configuredBuild = typeof projectId === 'string' && uuidPattern.test(projectId);

export default function PushProvider({ children }: PropsWithChildren) {
  const { account, initializing } = useSession();
  const navigation = useRootNavigationState();
  const [status, setStatus] = useState<Pick<PushState, 'phase' | 'message'>>({ phase: 'disabled', message: 'Device notifications are off.' });
  const [revision, setRevision] = useState(0), [pending, setPending] = useState<PushData | null>(null);
  const owner = useRef<number | null>(null), sdk = useRef<Notifications | null>(null);
  const active = useRef(true), running = useRef(false), seen = useRef(new Set<string>());
  useLayoutEffect(() => { owner.current = account?.user.user_id ?? null; }, [account?.user.user_id]);

  const cleanup = useCallback(async (record: PushIdentity) => {
    if (record.binding_ids.length) await api.disablePush(record);
    const next = { ...record, opt_in: false };
    const current = () => currentPushIdentity() === record;
    await savePushIdentity(next, current);
    if (currentPushIdentity() === next) api.setPushCleanup(null);
  }, []);

  const sync = useCallback(async (explicit: boolean) => {
    if (!supported || !configuredBuild || !owner.current || running.current) return;
    const userId = owner.current, generation = api.sessionGeneration;
    const current = () => active.current && owner.current === userId && api.sessionGeneration === generation;
    running.current = true;
    if (explicit) setStatus({ phase: 'busy', message: 'Enabling device notifications…' });
    let pendingRecord: PushIdentity | null = null;
    try {
      const record = await pushIdentity(); if (!current()) return;
      if (!explicit && (!record.opt_in || record.user_id !== userId)) {
        if (record.binding_ids.length) await cleanup(record);
        if (current()) setStatus({ phase: 'disabled', message: 'Device notifications are off. Your alerts remain in Hanaply.' });
        return;
      }
      const configuration = await api.request<{ ready: boolean; project_id: string | null }>('/push/configuration'); if (!current()) return;
      if (!configuration.ready || configuration.project_id !== projectId) { setStatus({ phase: 'unconfigured', message: 'Device notifications are not connected yet. Your alerts remain in Hanaply.' }); return; }
      const notifications = sdk.current || await import('expo-notifications'); sdk.current = notifications; if (!current()) return;
      await notifications.setNotificationChannelAsync('hanaply-updates', { name: 'Account updates', importance: notifications.AndroidImportance.DEFAULT }); if (!current()) return;
      let permission = await notifications.getPermissionsAsync(); if (!current()) return;
      if (!permission.granted && explicit && permission.canAskAgain) { permission = await notifications.requestPermissionsAsync(); if (!current()) return; }
      if (!permission.granted) {
        await cleanup(record); if (current()) setStatus({ phase: 'denied', message: 'Notifications are blocked. Allow notifications in Android settings, then try again.' }); return;
      }
      let timer: ReturnType<typeof setTimeout> | undefined;
      const token = await Promise.race([notifications.getExpoPushTokenAsync({ projectId }), new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Notification registration timed out. Please try again.')), 15000); })]).finally(() => clearTimeout(timer));
      if (!current()) return;
      const inspection = await api.request<{ binding_id: string | null }>('/push/devices/inspect', { method: 'POST', body: { installation_id: record.installation_id, installation_secret: record.installation_secret } });
      if (!current()) return;
      const registrationId = Crypto.randomUUID();
      pendingRecord = { ...record, user_id: userId, binding_ids: [...new Set([inspection.binding_id, registrationId].filter((id): id is string => !!id))], opt_in: false };
      await savePushIdentity(pendingRecord, current); if (!current()) return;
      api.setPushCleanup(pendingRecord);
      const result = await api.request<{ binding_id: string }>('/push/devices', { method: 'POST', body: { installation_id: record.installation_id, installation_secret: record.installation_secret, expected_binding_id: inspection.binding_id, registration_id: registrationId, force_new_binding: explicit && (!record.opt_in || record.user_id !== userId), project_id: projectId, expo_push_token: token.data } });
      if (!current()) { await api.disablePush(pendingRecord).catch(() => {}); return; }
      if (!uuidPattern.test(result.binding_id)) throw new Error('Unable to register device notifications.');
      const next = { ...pendingRecord, binding_ids: [result.binding_id], opt_in: true };
      await savePushIdentity(next, current); if (!current()) { await api.disablePush(pendingRecord).catch(() => {}); return; }
      api.setPushCleanup(next);
      setStatus({ phase: 'enabled', message: 'Device notifications are on for this account.' });
    } catch (error) {
      if (pendingRecord) await api.disablePush(pendingRecord).catch(() => {});
      if (current()) setStatus({ phase: 'error', message: error instanceof Error ? error.message : 'Unable to enable device notifications. Please try again.' });
    } finally { running.current = false; }
  }, [cleanup]);

  const disable = useCallback(async () => {
    if (running.current) return;
    running.current = true; setStatus({ phase: 'busy', message: 'Disabling device notifications…' });
    try { const record = await pushIdentity(); await cleanup(record); await sdk.current?.dismissAllNotificationsAsync(); if (active.current) setStatus({ phase: 'disabled', message: 'Device notifications are off. Your alerts remain in Hanaply.' }); }
    catch { if (active.current) setStatus({ phase: 'error', message: 'Unable to disable device notifications. Check your connection and try again.' }); }
    finally { running.current = false; }
  }, [cleanup]);

  useEffect(() => {
    active.current = true;
    if (!supported || !configuredBuild) return () => { active.current = false; };
    let disposed = false;
    const subscriptions: { remove(): void }[] = [];
    void (async () => {
      const notifications = await import('expo-notifications'); if (disposed) return;
      sdk.current = notifications; await pushIdentity(); if (disposed) return;
      notifications.setNotificationHandler({ handleNotification: async notification => {
        const record = currentPushIdentity();
        const data = record?.opt_in ? ownPush(notification.request.content.data, owner.current, record) : null;
        const key = data ? `${data.binding_id}:${data.notification_id}` : '';
        const show = !!data && !seen.current.has(key);
        if (show) { seen.current.add(key); if (seen.current.size > 100) seen.current.delete(seen.current.values().next().value!); }
        return { shouldShowBanner: show, shouldShowList: show, shouldPlaySound: show, shouldSetBadge: false };
      } });
      const response = (value: import('expo-notifications').NotificationResponse) => { const data = pushData(value.notification.request.content.data); if (data) setPending(data); void notifications.clearLastNotificationResponseAsync().catch(() => {}); };
      subscriptions.push(notifications.addNotificationReceivedListener(notification => { if (ownPush(notification.request.content.data, owner.current, currentPushIdentity())) setRevision(value => value + 1); }), notifications.addNotificationResponseReceivedListener(response), notifications.addPushTokenListener(() => { void sync(false); }));
      const last = await notifications.getLastNotificationResponseAsync(); if (!disposed && last) response(last);
    })().catch(() => { if (!disposed) setStatus({ phase: 'error', message: 'Unable to connect device notifications. Please try again.' }); });
    return () => { disposed = true; active.current = false; subscriptions.forEach(value => value.remove()); sdk.current?.setNotificationHandler(null); };
  }, [sync]);

  useEffect(() => {
    if (initializing || !supported || !configuredBuild) return;
    let disposed = false;
    const refresh = async () => {
      const record = await pushIdentity(); if (disposed) return;
      if (!owner.current || (record.user_id !== null && record.user_id !== owner.current)) { await cleanup(record); await sdk.current?.dismissAllNotificationsAsync(); }
      else if (record.opt_in && record.binding_ids.length) api.setPushCleanup(record);
      if (!disposed && owner.current) await sync(false);
    };
    const update = () => { void refresh().catch(() => { if (!disposed) setStatus({ phase: 'error', message: 'Unable to update device notifications. Please try again.' }); }); };
    update();
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') update(); });
    return () => { disposed = true; subscription.remove(); };
  }, [account?.user.user_id, initializing, cleanup, sync]);

  useEffect(() => {
    if (!pending || !owner.current || !navigation?.key || initializing) return;
    let disposed = false;
    void (async () => {
      const record = await pushIdentity(); if (disposed) return;
      if (!ownPush(pending, owner.current, record)) { setPending(null); return; }
      const userId = owner.current, generation = api.sessionGeneration;
      await api.request(`/notifications/${pending.notification_id}`);
      if (!disposed && owner.current === userId && api.sessionGeneration === generation) { router.push({ pathname: '/notifications', params: { notificationId: String(pending.notification_id) } }); setPending(null); setRevision(value => value + 1); }
    })().catch(() => { if (!disposed) setPending(null); });
    return () => { disposed = true; };
  }, [pending, account?.user.user_id, navigation?.key, initializing]);

  const state = !supported ? { phase: 'unsupported' as const, message: 'Device notifications are available in the Hanaply Android app on a phone. Your alerts remain available here.' } : !configuredBuild ? { phase: 'unconfigured' as const, message: 'Device notifications are not connected yet. Your alerts remain in Hanaply.' } : status;
  return <PushContext.Provider value={{ ...state, revision, enable: () => sync(true), disable }}>{children}</PushContext.Provider>;
}
