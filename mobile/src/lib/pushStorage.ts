import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { api } from './api';
import { validPushIdentity, type PushIdentity } from './push';

const key = 'hanaply.push.installation';
let cached: PushIdentity | null = null, queue: Promise<unknown> = Promise.resolve(), initializing: Promise<PushIdentity> | null = null;
export function currentPushIdentity(): PushIdentity | null { return cached; }
export async function savePushIdentity(value: PushIdentity, current: () => boolean = () => true) {
  const task = queue.catch(() => {}).then(async () => { if (!current()) return; await SecureStore.setItemAsync(key, JSON.stringify(value)); cached = value; });
  queue = task; await task;
}
export async function pushIdentity(): Promise<PushIdentity> {
  if (cached) return cached;
  if (initializing) return initializing;
  initializing = (async () => {
    const raw = await SecureStore.getItemAsync(key);
    if (raw) { try { const data = JSON.parse(raw); if (validPushIdentity(data, api.origin)) { cached = data; return data; } } catch { /* Invalid or foreign-server device state is never registered. */ } }
    const bytes = await Crypto.getRandomBytesAsync(32);
    const data: PushIdentity = { origin: api.origin, installation_id: Crypto.randomUUID(), installation_secret: [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join(''), binding_ids: [], user_id: null, opt_in: false };
    await savePushIdentity(data); return data;
  })().finally(() => { initializing = null; });
  return initializing;
}
