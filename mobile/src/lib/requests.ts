import type { Job, User, Worker } from './types.ts';

export const bookingTimezone = 'Asia/Manila';
const offset = 8 * 60 * 60 * 1000;
const pad = (value: number) => String(value).padStart(2, '0');

export function scheduleParts(value: Date): { date: string; time: string } {
  const local = new Date(value.getTime() + offset);
  return { date: `${local.getUTCFullYear()}-${pad(local.getUTCMonth() + 1)}-${pad(local.getUTCDate())}`, time: `${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}` };
}

export function scheduleInstant(date: string, time: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const result = new Date(`${date}T${time}:00+08:00`);
  if (!Number.isFinite(result.getTime())) return null;
  const parts = scheduleParts(result);
  return parts.date === date && parts.time === time ? result : null;
}

export function formatSchedule(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) return 'Schedule unavailable';
  return date.toLocaleString('en-PH', { timeZone: bookingTimezone, year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' PHT';
}

export function bookingPayload(worker: Worker, category: number, address: string, description: string, date: string, time: string, now = Date.now()) {
  if (worker.verification_status !== 'Verified' || !worker.is_available) throw new Error('This Worker is currently unavailable.');
  if (!worker.skills.some(skill => skill.category_id === category)) throw new Error('Choose a service offered by this Worker.');
  if (!address.trim() || address.trim().length > 255) throw new Error('Enter a service address of up to 255 characters.');
  if (description.trim().length < 10 || description.trim().length > 3000) throw new Error('Describe the job using 10 to 3,000 characters.');
  const scheduled = scheduleInstant(date, time);
  if (!scheduled || scheduled.getTime() <= now) throw new Error('Choose a valid future date and time.');
  return { worker_id: worker.worker_id, category_id: category, service_address: address.trim(), job_description: description.trim(), scheduled_date: scheduled.toISOString() };
}

export function quoteAmount(value: string): number {
  if (!/^\d+(?:\.\d{1,2})?$/.test(value.trim())) throw new Error('Use a valid amount with up to two decimal places.');
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 1 || amount > 1000000) throw new Error('Enter an amount between ₱1 and ₱1,000,000.');
  return amount;
}

export type JobAction = 'accept' | 'decline' | 'start' | 'complete' | 'cancel' | 'approve';
export function jobActions(job: Job, role: User['role']): JobAction[] {
  if (role === 'client') return [
    ...(['Pending', 'Accepted'].includes(job.status) && job.quote_status === 'Proposed' ? ['approve' as const] : []),
    ...(['Pending', 'Accepted'].includes(job.status) ? ['cancel' as const] : []),
  ];
  if (job.status === 'Pending') return ['accept', 'decline'];
  if (job.status === 'Accepted' && ['Accepted', 'Legacy'].includes(job.quote_status)) return ['start'];
  return job.status === 'In Progress' ? ['complete'] : [];
}

export function canPropose(job: Job, role: User['role']): boolean { return role === 'worker' && ['Pending', 'Accepted'].includes(job.status); }
export function canReview(job: Job, role: User['role']): boolean { return role === 'client' && job.status === 'Completed' && job.submitted_rating == null; }

export function mutationFor(job: Job, action: JobAction, role: User['role']) {
  if (!jobActions(job, role).includes(action)) throw new Error('This action is no longer available. Refresh the request.');
  if (action === 'approve') return { path: `/client/requests/${job.request_id}/quote/accept`, method: 'POST', body: { quote_version: job.quote_version } };
  if (action === 'cancel') return { path: `/client/requests/${job.request_id}/cancel`, method: 'POST', body: {} };
  const statuses = { accept: 'Accepted', decline: 'Declined', start: 'In Progress', complete: 'Completed' };
  return { path: `/worker/requests/${job.request_id}/status`, method: 'PATCH', body: { status: statuses[action] } };
}
