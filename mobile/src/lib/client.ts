import type { Account, Registration, User } from './types.ts';

export const mobilePath = '/api/mobile/v1';
const authPath = '/api/v1/auth';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status = 0) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export type Session = { accessToken: string; expiresAt: number; origin: string };
export type SessionStorage = { read(): Promise<string | null>; write(value: string): Promise<void>; remove(): Promise<void> };
export type PushCleanup = { installation_id: string; installation_secret: string; binding_ids: string[] };
type Options = { method?: string; body?: unknown; form?: FormData; signal?: AbortSignal; timeoutMs?: number; image?: boolean };
type TokenData = { access_token: string; expires_in: number; token_type: string };

function imageBase64(bytes: Uint8Array): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const chunks: string[] = [];
  for (let start = 0; start < bytes.length; start += 24576) {
    let chunk = '';
    for (let offset = start; offset < Math.min(start + 24576, bytes.length); offset += 3) {
      const a = bytes[offset], b = bytes[offset + 1] || 0, c = bytes[offset + 2] || 0;
      chunk += alphabet[a >> 2] + alphabet[((a & 3) << 4) | (b >> 4)] + (offset + 1 < bytes.length ? alphabet[((b & 15) << 2) | (c >> 6)] : '=') + (offset + 2 < bytes.length ? alphabet[c & 63] : '=');
    }
    chunks.push(chunk);
  }
  return chunks.join('');
}

export function apiOrigin(value: string, development: boolean): string {
  let url: URL;
  try { url = new URL(value.trim()); } catch { throw new ApiError('Configure a valid API server address.'); }
  const privateHost = /^(localhost|127\.0\.0\.1|10\.(?:\d{1,3}\.){2}\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})$/.test(url.hostname);
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/' ||
    !(url.protocol === 'https:' || (development && url.protocol === 'http:' && privateHost))) {
    throw new ApiError('Use an HTTPS API origin. Local development also supports a private LAN address.');
  }
  return url.origin;
}

export class ApiClient {
  readonly origin: string;
  private session: Session | null = null;
  private epoch = 0;
  private pushCleanup: PushCleanup | null = null;
  private storageQueue: Promise<void> = Promise.resolve();
  private refreshTask: Promise<void> | null = null;
  private storage: SessionStorage;
  private transport: typeof fetch;
  onSessionLost: (message?: string) => void = () => {};

  constructor(origin: string, storage: SessionStorage, transport: typeof fetch = fetch, development = false) {
    this.origin = apiOrigin(origin, development);
    this.storage = storage;
    this.transport = transport;
  }

  get hasSession(): boolean { return this.session !== null; }
  get sessionGeneration(): number { return this.epoch; }
  setPushCleanup(value: PushCleanup | null): void { this.pushCleanup = value; }
  disablePush(value: PushCleanup): Promise<unknown> { return this.send(mobilePath + '/push/disable', { method: 'POST', body: value }); }

  private storageOperation(action: () => Promise<void>): Promise<void> {
    const next = this.storageQueue.catch(() => {}).then(action);
    this.storageQueue = next;
    return next;
  }

  private async send<T>(path: string, options: Options = {}, token?: string): Promise<T> {
    if (!path.startsWith('/api/') || path.includes('..') || path.includes('://') || path.includes('#')) {
      throw new ApiError('Invalid API path.');
    }
    if (options.form && options.body !== undefined) throw new ApiError('Choose one request body format.');
    const controller = new AbortController();
    const abort = () => controller.abort();
    options.signal?.addEventListener('abort', abort, { once: true });
    if (options.signal?.aborted) controller.abort();
    const timer = setTimeout(abort, Math.min(60000, Math.max(1000, options.timeoutMs || 20000)));
    try {
      // Native browser fetch must not receive this ApiClient as its receiver.
      const transport = this.transport;
      const response = await transport(this.origin + path, {
        method: options.method || 'GET', credentials: 'omit', redirect: 'error', signal: controller.signal,
        headers: { Accept: options.image ? 'image/jpeg,image/png,image/webp' : 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}),
          ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
        ...(options.form ? { body: options.form } : options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
      });
      if (response.ok && options.image) {
        const mime = response.headers.get('Content-Type')?.split(';')[0].toLowerCase();
        if (!mime || !['image/jpeg', 'image/png', 'image/webp'].includes(mime) || Number(response.headers.get('Content-Length')) > 3 * 1024 * 1024) throw new ApiError('Unable to load this profile picture.', 502);
        const bytes = new Uint8Array(await response.arrayBuffer());
        if (!bytes.length || bytes.length > 3 * 1024 * 1024) throw new ApiError('Unable to load this profile picture.', 502);
        return `data:${mime};base64,${imageBase64(bytes)}` as T;
      }
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        const errors = data?.errors && typeof data.errors === 'object' ? Object.values(data.errors).flat().filter(value => typeof value === 'string') : [];
        throw new ApiError(errors.length ? errors.join(' ') : typeof data?.message === 'string' ? data.message : 'The server could not complete this request.', response.status);
      }
      if (data === null) throw new ApiError('The server returned an unexpected response.', 502);
      return data as T;
    } catch (error) {
      if (error instanceof ApiError) throw error;
      if (options.signal?.aborted) throw new ApiError('Request cancelled.');
      throw new ApiError(controller.signal.aborted ? 'The server took too long to respond. Please try again.' : 'Unable to connect. Check your connection and try again.');
    } finally {
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', abort);
    }
  }

  private tokenSession(data: TokenData): Session {
    if (data?.token_type !== 'bearer' || typeof data.access_token !== 'string' || !data.access_token ||
      !Number.isFinite(data.expires_in) || data.expires_in < 1) throw new ApiError('The server returned invalid sign-in details.', 502);
    return { accessToken: data.access_token, expiresAt: Date.now() + data.expires_in * 1000, origin: this.origin };
  }

  private async commit(session: Session, epoch: number): Promise<void> {
    await this.storageOperation(async () => {
      if (epoch !== this.epoch) return;
      await this.storage.write(JSON.stringify(session));
    });
    if (epoch !== this.epoch) throw new ApiError('Sign-in was cancelled.');
    this.session = session;
  }

  async restore(): Promise<Account | null> {
    const epoch = ++this.epoch;
    const raw = await this.storage.read();
    if (epoch !== this.epoch || !raw) return null;
    let session: Session;
    try { session = JSON.parse(raw); } catch { await this.storageOperation(() => this.storage.remove()); return null; }
    if (!session || session.origin !== this.origin || typeof session.accessToken !== 'string' || !session.accessToken || !Number.isFinite(session.expiresAt) || session.expiresAt <= Date.now()) {
      await this.storageOperation(() => this.storage.remove());
      return null;
    }
    this.session = session;
    return this.request<Account>('/account/profile');
  }

  private async authenticate(action: 'login' | 'register', body: unknown): Promise<Account> {
    const epoch = ++this.epoch;
    const response = await this.send<{ data: TokenData }>(authPath + '/' + action, { method: 'POST', body });
    const session = this.tokenSession(response.data);
    try {
      const identity = await this.send<{ data: Omit<User, 'role'> & { role: string } }>(authPath + '/me', {}, session.accessToken);
      if (!['client', 'worker'].includes(identity.data.role)) throw new ApiError('Administrator accounts use the Hanaply web portal.', 403);
      const account = await this.send<Account>(mobilePath + '/account/profile', {}, session.accessToken);
      await this.commit(session, epoch);
      return account;
    } catch (error) {
      await this.send(authPath + '/logout', { method: 'POST' }, session.accessToken).catch(() => {});
      throw error;
    }
  }

  signIn(email: string, password: string): Promise<Account> { return this.authenticate('login', { email: email.trim(), password }); }
  register(body: Registration): Promise<Account> { return this.authenticate('register', body); }

  private async invalidate(epoch: number): Promise<void> {
    if (epoch !== this.epoch) return;
    ++this.epoch;
    this.session = null;
    this.onSessionLost('Your session expired. Please sign in again.');
    await this.storageOperation(() => this.storage.remove());
  }

  private async refresh(): Promise<void> {
    if (this.refreshTask) return this.refreshTask;
    const current = this.session;
    const epoch = this.epoch;
    if (!current || current.expiresAt <= Date.now()) {
      await this.invalidate(epoch);
      throw new ApiError('Your session expired. Please sign in again.', 401);
    }
    this.refreshTask = (async () => {
      try {
        const response = await this.send<{ data: TokenData }>(authPath + '/refresh', { method: 'POST' }, current.accessToken);
        await this.commit(this.tokenSession(response.data), epoch);
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) await this.invalidate(epoch);
        throw error;
      }
    })().finally(() => { this.refreshTask = null; });
    return this.refreshTask;
  }

  async request<T>(path: string, options: Options = {}): Promise<T> {
    if (!path.startsWith('/') || path.startsWith('//') || path.includes('..') || path.includes('://')) throw new ApiError('Invalid API path.');
    if (!this.session) throw new ApiError('Please sign in to continue.', 401);
    if (this.session.expiresAt - Date.now() < 90000) await this.refresh();
    if (!this.session) throw new ApiError('Please sign in to continue.', 401);
    const epoch = this.epoch;
    try {
      const result = await this.send<T>(mobilePath + path, options, this.session.accessToken);
      if (epoch !== this.epoch) throw new ApiError('Request cancelled.');
      return result;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) await this.invalidate(epoch);
      throw error;
    }
  }

  async signOut(notice?: string): Promise<void> {
    const token = this.session?.accessToken;
    const push = this.pushCleanup;
    const epoch = ++this.epoch;
    await this.storageOperation(() => this.storage.remove());
    if (epoch !== this.epoch) return;
    this.session = null;
    this.pushCleanup = null;
    this.onSessionLost(notice);
    await Promise.all([token ? this.send(authPath + '/logout', { method: 'POST' }, token).catch(() => {}) : undefined, push ? this.disablePush(push).catch(() => {}) : undefined]);
  }

  publicRequest<T>(path: '/api/appearance', signal?: AbortSignal): Promise<T> { return this.send<T>(path, { signal }); }
}
