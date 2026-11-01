import { ApiError } from './client.ts';
import { formatSchedule } from './requests.ts';

export function requestNumber(value: unknown): number | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  if (!/^[1-9][0-9]*$/.test(String(value))) return null;
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : null;
}

export function messageDate(value: string | null): string {
  if (!value) return 'No activity yet';
  const normalized = value.replace(' ', 'T');
  return formatSchedule(/(?:Z|[+-][0-9]{2}:[0-9]{2})$/i.test(normalized) ? normalized : normalized + 'Z');
}

export function readSnapshot(page: number, cutoff: unknown, foreground: boolean): number | null {
  return page === 1 && foreground && typeof cutoff === 'number' && Number.isSafeInteger(cutoff) && cutoff > 0 ? cutoff : null;
}

type PendingMessage = { id: string; body: string; draft: string; status: 'sending' | 'uncertain' };
export type Composer = { draft: string; pending?: PendingMessage; error: string; notice: string; revision: number };
type Send = (requestId: number, body: { body: string; client_message_id: string }) => Promise<unknown>;
const empty: Composer = { draft: '', error: '', notice: '', revision: 0 };

export class MessageOutbox {
  private entries: Record<number, Composer> = {};
  private listeners = new Set<() => void>();
  private transport: Send;
  private uuid: () => string;
  constructor(transport: Send, uuid: () => string) { this.transport = transport; this.uuid = uuid; }
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  snapshot = () => this.entries;
  get = (requestId: number): Composer => this.entries[requestId] || empty;
  private update(requestId: number, changes: Partial<Composer>) {
    this.entries = { ...this.entries, [requestId]: { ...this.get(requestId), ...changes } };
    for (const listener of [...this.listeners]) listener();
  }
  setDraft(requestId: number, draft: string) { this.update(requestId, { draft, error: '', notice: '' }); }
  async send(requestId: number): Promise<boolean> {
    const state = this.get(requestId);
    if (state.pending) return false;
    const body = state.draft.trim();
    if (!body || body.length > 3000) { this.update(requestId, { error: 'Enter a message of 1 to 3,000 characters.' }); return false; }
    let id: string;
    try { id = this.uuid(); } catch { this.update(requestId, { error: 'Unable to prepare the message. Please try again.' }); return false; }
    return this.deliver(requestId, { id, body, draft: state.draft, status: 'sending' });
  }
  async retry(requestId: number): Promise<boolean> {
    const pending = this.get(requestId).pending;
    if (!pending || pending.status !== 'uncertain') return false;
    return this.deliver(requestId, { ...pending, status: 'sending' }, true);
  }
  private async deliver(requestId: number, pending: PendingMessage, retrying = false): Promise<boolean> {
    this.update(requestId, { pending, error: '', notice: '' });
    try {
      await this.transport(requestId, { body: pending.body, client_message_id: pending.id });
      const current = this.get(requestId);
      this.update(requestId, { draft: current.draft === pending.draft ? '' : current.draft, pending: undefined, error: '', notice: 'Message sent.', revision: current.revision + 1 });
      return true;
    } catch (error) {
      const uncertain = retrying || !(error instanceof ApiError) || error.status === 0 || error.status >= 500;
      this.update(requestId, { pending: uncertain ? { ...pending, status: 'uncertain' } : undefined,
        error: uncertain ? 'We could not confirm delivery. Use Retry send to check safely.' : error.message });
      return false;
    }
  }
}
