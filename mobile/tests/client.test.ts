import assert from 'node:assert/strict';
import test from 'node:test';
import { ApiClient, ApiError, apiOrigin, type SessionStorage } from '../src/lib/client.ts';

const origin = 'https://api.hanaply.example';
const account = { user: { user_id: 7, full_name: 'Mobile Client', email: 'client@example.test', contact_number: '09123456789', role: 'client' }, worker: null };
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } });
const deferred = <T>() => { let resolve!: (value: T) => void; const promise = new Promise<T>(done => { resolve = done; }); return { promise, resolve }; };

function fixture(override?: (path: string, init: RequestInit) => Response | Promise<Response> | undefined, stored: string | null = null) {
  let raw = stored;
  let issued = 0;
  const calls: { path: string; init: RequestInit }[] = [];
  const storage: SessionStorage = { read: async () => raw, write: async value => { raw = value; }, remove: async () => { raw = null; } };
  const transport: typeof fetch = async (url, init = {}) => {
    const path = new URL(String(url)).pathname;
    calls.push({ path, init });
    const response = await override?.(path, init);
    if (response) return response;
    if (path.endsWith('/login') || path.endsWith('/register')) return json({ data: { access_token: 'token-' + ++issued, expires_in: 3600, token_type: 'bearer' } });
    if (path.endsWith('/refresh')) return json({ data: { access_token: 'refreshed-token', expires_in: 3600, token_type: 'bearer' } });
    if (path === '/api/v1/auth/me') return json({ data: account.user });
    if (path.endsWith('/account/profile')) return json(account);
    if (path.endsWith('/logout')) return json({ message: 'Signed out.' });
    if (path === '/api/appearance') return json({ palette: {} });
    return json({ data: [] });
  };
  const client = new ApiClient(origin, storage, transport);
  return { client, calls, storage, raw: () => raw };
}

test('production credentials are restricted to HTTPS API origins', () => {
  assert.equal(apiOrigin(origin + '/', false), origin);
  for (const url of ['http://api.hanaply.example', 'https://user:password@api.hanaply.example', origin + '/api', origin + '?key=x', 'javascript:alert(1)']) assert.throws(() => apiOrigin(url, false), ApiError);
  assert.equal(apiOrigin('http://192.168.1.24:8001', true), 'http://192.168.1.24:8001');
  assert.throws(() => apiOrigin('http://untrusted.example', true), ApiError);
});

test('fetch is invoked without binding the API client as its receiver', async () => {
  const { storage } = fixture();
  const transport: typeof fetch = async function (this: unknown) {
    assert.equal(this, undefined);
    return json({ palette: {} });
  };
  const client = new ApiClient(origin, storage, transport);
  await client.publicRequest('/api/appearance');
});

test('sign-in verifies the account before saving a token and never saves passwords', async () => {
  const { client, calls, raw } = fixture();
  assert.deepEqual(await client.signIn(' client@example.test ', 'private-password'), account);
  assert.equal(client.hasSession, true);
  assert.equal(JSON.parse(raw()!).origin, origin);
  assert.equal(raw()!.includes('private-password'), false);
  assert.equal(calls[0].init.headers && new Headers(calls[0].init.headers).has('Authorization'), false);
  assert.equal(JSON.parse(String(calls[0].init.body)).email, 'client@example.test');
  assert.ok(calls.every(call => call.init.credentials === 'omit' && call.init.redirect === 'error'));
});

test('administrator tokens are revoked instead of entering the Client and Worker app', async () => {
  const { client, calls, raw } = fixture(path => path === '/api/v1/auth/me' ? json({ data: { ...account.user, role: 'admin' } }) : undefined);
  await assert.rejects(client.signIn('admin@example.test', 'password'), /web portal/);
  assert.equal(raw(), null);
  assert.equal(client.hasSession, false);
  assert.equal(calls.filter(call => call.path.endsWith('/logout')).length, 1);
});

test('tokens cannot be restored against a different API origin', async () => {
  const { client, calls, raw } = fixture(undefined, JSON.stringify({ accessToken: 'old-token', expiresAt: Date.now() + 3600000, origin: 'https://different.example' }));
  assert.equal(await client.restore(), null);
  assert.equal(raw(), null);
  assert.equal(calls.length, 0);
});

test('expired and malformed saved sessions are discarded without sending credentials', async () => {
  for (const raw of ['invalid json', JSON.stringify({ accessToken: 'expired', expiresAt: Date.now() - 1, origin })]) {
    const state = fixture(undefined, raw);
    assert.equal(await state.client.restore(), null);
    assert.equal(state.raw(), null);
    assert.equal(state.calls.length, 0);
  }
});

test('parallel requests share one refresh and use the rotated token', async context => {
  let now = 2000000000000;
  context.mock.method(Date, 'now', () => now);
  const gate = deferred<Response>();
  const { client, calls, raw } = fixture(path => path.endsWith('/refresh') ? gate.promise : undefined);
  await client.signIn('client@example.test', 'password');
  now += 3590000;
  const requests = [client.request('/workers'), client.request('/client/requests')];
  await new Promise<void>(resolve => setImmediate(() => resolve()));
  assert.equal(calls.filter(call => call.path.endsWith('/refresh')).length, 1);
  gate.resolve(json({ data: { access_token: 'rotated-token', expires_in: 3600, token_type: 'bearer' } }));
  await Promise.all(requests);
  assert.equal(JSON.parse(raw()!).accessToken, 'rotated-token');
  for (const call of calls.filter(call => ['/api/mobile/v1/workers', '/api/mobile/v1/client/requests'].includes(call.path))) assert.equal(new Headers(call.init.headers).get('Authorization'), 'Bearer rotated-token');
});

test('a refresh finishing after logout cannot restore a saved session', async context => {
  let now = 2000000000000;
  context.mock.method(Date, 'now', () => now);
  const gate = deferred<Response>();
  const { client, raw } = fixture(path => path.endsWith('/refresh') ? gate.promise : undefined);
  await client.signIn('client@example.test', 'password');
  now += 3590000;
  const request = client.request('/workers');
  const rejected = assert.rejects(request, /cancelled/);
  await new Promise<void>(resolve => setImmediate(() => resolve()));
  await client.signOut();
  gate.resolve(json({ data: { access_token: 'stale-rotated-token', expires_in: 3600, token_type: 'bearer' } }));
  await rejected;
  assert.equal(client.hasSession, false);
  assert.equal(raw(), null);
});

test('an earlier failed request cannot clear a newer login', async () => {
  const gate = deferred<Response>();
  const { client, raw } = fixture(path => path.endsWith('/workers') ? gate.promise : undefined);
  await client.signIn('first@example.test', 'password');
  const request = client.request('/workers');
  const rejected = assert.rejects(request, /Unauthenticated/);
  await new Promise<void>(resolve => setImmediate(() => resolve()));
  await client.signIn('second@example.test', 'password');
  gate.resolve(json({ message: 'Unauthenticated.' }, 401));
  await rejected;
  assert.equal(client.hasSession, true);
  assert.equal(JSON.parse(raw()!).accessToken, 'token-2');
});

test('401 invalidates a current session without retrying a booking or payment POST', async () => {
  const { client, calls, raw } = fixture(path => path.endsWith('/client/requests') ? json({ message: 'Unauthenticated.' }, 401) : undefined);
  let invalidations = 0;
  client.onSessionLost = () => { invalidations++; };
  await client.signIn('client@example.test', 'password');
  await assert.rejects(client.request('/client/requests', { method: 'POST', body: { worker_id: 1 } }), /Unauthenticated/);
  assert.equal(calls.filter(call => call.path.endsWith('/client/requests')).length, 1);
  assert.equal(raw(), null);
  assert.equal(invalidations, 1);
});

test('network failures preserve the saved session for retry', async () => {
  const { client, raw } = fixture(path => { if (path.endsWith('/workers')) throw new TypeError('Offline'); });
  await client.signIn('client@example.test', 'password');
  await assert.rejects(client.request('/workers'), /Unable to connect/);
  assert.equal(client.hasSession, true);
  assert.notEqual(raw(), null);
});

test('a failed secure-storage write revokes the candidate token and fails closed', async () => {
  const { client, calls, storage } = fixture();
  storage.write = async () => { throw new Error('Keystore unavailable'); };
  await assert.rejects(client.signIn('client@example.test', 'password'), /Keystore/);
  assert.equal(client.hasSession, false);
  assert.ok(calls.some(call => call.path.endsWith('/logout')));
});

test('public theme requests omit credentials even after sign-in and unsafe paths are rejected', async () => {
  const { client, calls } = fixture();
  await client.signIn('client@example.test', 'password');
  await client.publicRequest('/api/appearance');
  assert.equal(new Headers(calls.at(-1)!.init.headers).has('Authorization'), false);
  for (const path of ['//external.example', '/https://external.example', '/../admin']) await assert.rejects(client.request(path), /Invalid API path/);
});

test('server validation messages are shown without treating a rejected registration as signed in', async () => {
  const { client, raw } = fixture(path => path.endsWith('/register') ? json({ message: 'Validation failed.', errors: { email: ['The email is already registered.'] } }, 422) : undefined);
  await assert.rejects(client.register({ full_name: 'Client', email: 'used@example.test', contact_number: '09123456789', role: 'client', password: 'password', password_confirmation: 'password' }), /already registered/);
  assert.equal(raw(), null);
});
