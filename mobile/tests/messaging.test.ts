import assert from 'node:assert/strict';
import test from 'node:test';
import { ApiError } from '../src/lib/client.ts';
import { MessageOutbox, messageDate, readSnapshot, requestNumber } from '../src/lib/messaging.ts';

const id = 'e268170a-afbc-4ca4-b22e-05b42b8329a3';
const deferred = () => { let resolve!: () => void; const promise = new Promise<void>(done => { resolve = done; }); return { promise, resolve }; };

test('request links accept only positive safe integer identifiers', () => {
  assert.equal(requestNumber('38'), 38); assert.equal(requestNumber(38), 38);
  for (const value of [undefined, null, [], ['38'], '1e3', '0', '-1', '1/../../2', '9007199254740992', '1.5']) assert.equal(requestNumber(value), null);
});

test('message timestamps are interpreted as UTC before displaying Philippine time', () => {
  assert.equal(messageDate('2026-11-01 01:30:00'), messageDate('2026-11-01T01:30:00Z'));
  assert.match(messageDate('2026-11-01 01:30:00'), /9:30 AM PHT/);
});

test('only the latest visible history page can acknowledge its notification snapshot', () => {
  assert.equal(readSnapshot(1, 12, true), 12);
  for (const cutoff of [undefined, null, '12', 0, -1, 1.5]) assert.equal(readSnapshot(1, cutoff, true), null);
  assert.equal(readSnapshot(2, 12, true), null); assert.equal(readSnapshot(1, 12, false), null);
});

test('double taps send once and completion preserves a newer draft and another conversation', async () => {
  const pending = deferred(); let calls = 0;
  const outbox = new MessageOutbox(async (requestId, body) => { calls++; assert.equal(requestId, 4); assert.deepEqual(body, { body: 'Hello Worker', client_message_id: id }); await pending.promise; }, () => id);
  outbox.setDraft(4, ' Hello Worker '); outbox.setDraft(5, 'Different request');
  const send = outbox.send(4);
  assert.equal(await outbox.send(4), false); assert.equal(calls, 1);
  outbox.setDraft(4, 'A follow-up draft'); pending.resolve(); assert.equal(await send, true);
  assert.equal(outbox.get(4).draft, 'A follow-up draft'); assert.equal(outbox.get(4).revision, 1);
  assert.equal(outbox.get(5).draft, 'Different request'); assert.equal(outbox.get(5).revision, 0);
});

test('an uncertain send can retry only the exact original body and identifier', async () => {
  let calls = 0, uuids = 0; const sent: unknown[] = [];
  const outbox = new MessageOutbox(async (_requestId, body) => { sent.push(body); if (++calls === 1) throw new ApiError('Network unavailable'); }, () => { uuids++; return id; });
  outbox.setDraft(4, 'Appointment confirmed'); assert.equal(await outbox.send(4), false);
  assert.equal(outbox.get(4).pending?.status, 'uncertain'); assert.equal(await outbox.send(4), false);
  assert.equal(await outbox.retry(4), true); assert.equal(uuids, 1); assert.equal(calls, 2);
  assert.deepEqual(sent[0], sent[1]); assert.equal(outbox.get(4).draft, ''); assert.equal(outbox.get(4).pending, undefined);
});

test('rejected messages keep their draft editable and do not create automatic retries', async () => {
  let calls = 0;
  const outbox = new MessageOutbox(async () => { calls++; throw new ApiError('Validation rejected', 422); }, () => id);
  outbox.setDraft(4, 'My original draft'); assert.equal(await outbox.send(4), false);
  assert.equal(outbox.get(4).pending, undefined); assert.equal(outbox.get(4).draft, 'My original draft'); assert.equal(calls, 1);
  assert.equal(await outbox.retry(4), false);
  outbox.setDraft(4, ''); assert.equal(await outbox.send(4), false); assert.equal(calls, 1);
});

test('a rate-limited retry preserves the original identifier until delivery is confirmed', async () => {
  let calls = 0; const sent: unknown[] = [];
  const outbox = new MessageOutbox(async (_requestId, body) => {
    sent.push(body); calls++;
    if (calls === 1) throw new ApiError('Network unavailable');
    if (calls === 2) throw new ApiError('Rate limited', 429);
  }, () => id);
  outbox.setDraft(4, 'Do not duplicate'); await outbox.send(4); await outbox.retry(4);
  assert.equal(outbox.get(4).pending?.status, 'uncertain'); assert.equal(await outbox.send(4), false);
  assert.equal(await outbox.retry(4), true); assert.deepEqual(sent[0], sent[1]); assert.deepEqual(sent[1], sent[2]);
});

test('pending sends survive closing a subscriber and each account owns its own outbox', async () => {
  const pending = deferred();
  const outbox = new MessageOutbox(() => pending.promise, () => id);
  let updates = 0; const close = outbox.subscribe(() => { updates++; });
  outbox.setDraft(4, 'Keep until delivered'); const send = outbox.send(4); close();
  const replacement = new MessageOutbox(async () => {}, () => id);
  assert.equal(replacement.get(4).draft, ''); assert.equal(replacement.get(4).pending, undefined);
  assert.equal(outbox.get(4).pending?.status, 'sending'); pending.resolve(); assert.equal(await send, true);
  assert.equal(updates, 2); assert.equal(outbox.get(4).notice, 'Message sent.');
});
