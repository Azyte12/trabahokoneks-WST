import { scheduleParts } from './requests.ts';
import type { WorkingHours } from './types.ts';

export const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export function monthGrid(month: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month.startsWith('0000')) throw new Error('Choose a valid calendar month.');
  const first = new Date(`${month}-01T12:00:00Z`), next = new Date(first); next.setUTCMonth(next.getUTCMonth() + 1); next.setUTCDate(0);
  return [...Array<null>(first.getUTCDay()).fill(null), ...Array.from({ length: next.getUTCDate() }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)];
}
export function adjacentMonth(month: string, offset: number) {
  monthGrid(month);
  const date = new Date(`${month}-01T12:00:00Z`); date.setUTCMonth(date.getUTCMonth() + offset);
  const result = date.toISOString().slice(0, 7); monthGrid(result); return result;
}
export function philippineDay(value: string | Date) { return scheduleParts(typeof value === 'string' ? new Date(value) : value).date; }
export function workingHours(slots: WorkingHours[]): WorkingHours[] {
  if (slots.length > 21) throw new Error('Set up to 21 working-hour intervals.');
  const data = slots.map(slot => ({ day_of_week: Number(slot.day_of_week), start_time: slot.start_time.slice(0, 5), end_time: slot.end_time.slice(0, 5) }));
  const ends = new Map<number, string>();
  for (const slot of [...data].sort((a, b) => a.day_of_week - b.day_of_week || a.start_time.localeCompare(b.start_time))) {
    if (!Number.isInteger(slot.day_of_week) || slot.day_of_week < 0 || slot.day_of_week > 6 || !/^([01]\d|2[0-3]):[0-5]\d$/.test(slot.start_time) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(slot.end_time) || slot.start_time >= slot.end_time || (ends.has(slot.day_of_week) && slot.start_time < ends.get(slot.day_of_week)!)) throw new Error('Choose valid hours that end after they start and do not overlap on the same day.');
    ends.set(slot.day_of_week, slot.end_time);
  }
  return data;
}
export const reportCategories = ['Service issue', 'Payment issue', 'Safety concern', 'Other'] as const;
export function reportPayload(request: string, category: string, description: string) {
  const request_id = Number(request);
  if (!/^\d+$/.test(request.trim()) || !Number.isSafeInteger(request_id) || request_id < 1) throw new Error('Enter a valid request number from My requests.');
  if (!reportCategories.includes(category as typeof reportCategories[number])) throw new Error('Choose a report category.');
  if (description.trim().length < 10 || description.trim().length > 3000) throw new Error('Describe the issue using 10 to 3,000 characters.');
  return { request_id, report_category: category, description: description.trim() };
}
