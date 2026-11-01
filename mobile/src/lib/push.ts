export type PushIdentity = { origin: string; installation_id: string; installation_secret: string; binding_ids: string[]; user_id: number | null; opt_in: boolean };
export const uuidPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export type PushData = { kind: 'hanaply_notification'; version: 1; notification_id: number; user_id: number; binding_id: string };
export function pushData(value: unknown): PushData | null {
  if (!value || typeof value !== 'object') return null;
  const data = value as PushData;
  return data.kind === 'hanaply_notification' && data.version === 1 && Number.isSafeInteger(data.notification_id) && data.notification_id > 0 && Number.isSafeInteger(data.user_id) && data.user_id > 0 && typeof data.binding_id === 'string' && uuidPattern.test(data.binding_id) ? data : null;
}
export function ownPush(value: unknown, userId: number | null, identity: PushIdentity | null): PushData | null {
  const data = pushData(value);
  return data && data.user_id === userId && identity?.user_id === userId && identity.binding_ids.includes(data.binding_id) ? data : null;
}
export function validPushIdentity(value: unknown, origin: string): value is PushIdentity {
  if (!value || typeof value !== 'object') return false;
  const record = value as PushIdentity;
  return record.origin === origin && uuidPattern.test(record.installation_id) && /^[a-f0-9]{64}$/.test(record.installation_secret) && Array.isArray(record.binding_ids) && record.binding_ids.length <= 2 && record.binding_ids.every(id => typeof id === 'string' && uuidPattern.test(id)) && typeof record.opt_in === 'boolean' && (record.user_id === null || (Number.isSafeInteger(record.user_id) && record.user_id > 0));
}
