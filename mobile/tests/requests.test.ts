import assert from 'node:assert/strict';
import test from 'node:test';
import { bookingPayload, canPropose, canReview, formatSchedule, jobActions, mutationFor, quoteAmount, scheduleInstant, scheduleParts } from '../src/lib/requests.ts';
import type { Job, Worker } from '../src/lib/types.ts';

const worker = { worker_id: 9, verification_status: 'Verified', is_available: true, skills: [{ category_id: 3, category_name: 'Plumbing' }] } as Worker;
const job = { request_id: 12, status: 'Pending', quote_status: 'Awaiting quote', quote_version: 0, quoted_amount: null, total_amount: 500 } as Job;

test('Philippine schedule conversion does not depend on the device timezone', () => {
  const moment = scheduleInstant('2026-11-02', '00:30')!;
  assert.equal(moment.toISOString(), '2026-11-01T16:30:00.000Z');
  assert.deepEqual(scheduleParts(moment), { date: '2026-11-02', time: '00:30' });
  assert.match(formatSchedule(moment), /Nov 2, 2026.*12:30.*AM PHT/);
  for (const [date, time] of [['2026-02-30', '12:00'], ['2026-13-01', '12:00'], ['2026-11-01', '24:00'], ['2026-11-01', '12:60'], ['', ''], ['2026-1-1', '9:00']]) assert.equal(scheduleInstant(date, time), null);
});

test('booking validates availability, actual offered skills, future schedules and descriptions', () => {
  const payload = () => bookingPayload(worker, 3, ' Bongabong ', ' Repair the kitchen faucet ', '2026-11-02', '09:00', Date.parse('2026-11-01T00:00:00Z'));
  assert.deepEqual(payload(), { worker_id: 9, category_id: 3, service_address: 'Bongabong', job_description: 'Repair the kitchen faucet', scheduled_date: '2026-11-02T01:00:00.000Z' });
  assert.throws(() => bookingPayload({ ...worker, is_available: false }, 3, 'Address', 'Valid description', '2026-11-02', '09:00'), /unavailable/);
  assert.throws(() => bookingPayload({ ...worker, verification_status: 'Pending' }, 3, 'Address', 'Valid description', '2026-11-02', '09:00'), /unavailable/);
  assert.throws(() => bookingPayload(worker, 4, 'Address', 'Valid description', '2026-11-02', '09:00'), /offered/);
  assert.throws(() => bookingPayload(worker, 3, '', 'Valid description', '2026-11-02', '09:00'), /address/);
  assert.throws(() => bookingPayload(worker, 3, 'Address', 'short', '2026-11-02', '09:00'), /Describe/);
  assert.throws(() => bookingPayload(worker, 3, 'Address', 'Valid description', '2020-11-02', '09:00'), /future/);
});

test('money entry rejects malformed amounts instead of rounding extra decimals', () => {
  for (const value of ['0', '-1', '1.001', '1e3', 'NaN', 'Infinity', '1,000', '1000000.01', '']) assert.throws(() => quoteAmount(value));
  assert.equal(quoteAmount(' 700.50 '), 700.5);
  assert.equal(quoteAmount('1000000'), 1000000);
});

test('request actions follow role, status and approved quote gates', () => {
  assert.deepEqual(jobActions(job, 'worker'), ['accept', 'decline']);
  assert.deepEqual(jobActions(job, 'client'), ['cancel']);
  assert.deepEqual(jobActions({ ...job, status: 'Accepted' }, 'worker'), []);
  assert.deepEqual(jobActions({ ...job, status: 'Accepted', quote_status: 'Accepted' }, 'worker'), ['start']);
  assert.deepEqual(jobActions({ ...job, status: 'Accepted', quote_status: 'Legacy' }, 'worker'), ['start']);
  assert.deepEqual(jobActions({ ...job, status: 'In Progress' }, 'worker'), ['complete']);
  for (const status of ['Completed', 'Cancelled', 'Declined'] as const) {
    assert.deepEqual(jobActions({ ...job, status }, 'client'), []);
    assert.deepEqual(jobActions({ ...job, status }, 'worker'), []);
  }
  assert.equal(canPropose(job, 'worker'), true); assert.equal(canPropose(job, 'client'), false);
  assert.equal(canPropose({ ...job, status: 'Completed' }, 'worker'), false);
  assert.equal(canReview({ ...job, status: 'Completed' }, 'client'), true);
  assert.equal(canReview({ ...job, status: 'Completed', submitted_rating: 5 }, 'client'), false);
});

test('quote acceptance submits the reviewed version and rejects cross-role mutations', () => {
  const proposal = { ...job, quote_status: 'Proposed', quote_version: 4, quoted_amount: 700 } as Job;
  const mutation = mutationFor(proposal, 'approve', 'client');
  assert.deepEqual(mutation, { path: '/client/requests/12/quote/accept', method: 'POST', body: { quote_version: 4 } });
  assert.deepEqual(mutationFor(job, 'accept', 'worker').body, { status: 'Accepted' });
  assert.throws(() => mutationFor(proposal, 'approve', 'worker'));
  assert.throws(() => mutationFor(job, 'start', 'worker'));
  assert.throws(() => mutationFor(job, 'complete', 'client'));
});
