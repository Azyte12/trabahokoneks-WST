import assert from 'node:assert/strict';
import test from 'node:test';
import { canRequestPayout, checkoutUrl, paymentPolicy, prepareCheckout, receivingDraft, receivingPayload } from '../src/lib/payments.ts';
import type { Earning, PayableRequest, ReceivingAccount } from '../src/lib/types.ts';

const booking: PayableRequest = { request_id: 7, total_amount: 650, job_description: 'Repair service', completed_at: '2026-10-31T10:00:00Z', payment_id: null, payment_status: null, payment_method: null, payment_provider: null };
test('checkout links allow only the two HTTPS sandbox hosts without credentials or custom ports', () => {
  assert.equal(checkoutUrl('https://dev.xen.to/test-session'), 'https://dev.xen.to/test-session');
  assert.equal(checkoutUrl('https://checkout-staging.xendit.co/sessions/ps-test'), 'https://checkout-staging.xendit.co/sessions/ps-test');
  for (const url of ['http://dev.xen.to/test', 'https://checkout.xendit.co/test', 'https://dev.xen.to.attacker.test', 'https://attacker.test/dev.xen.to', 'https://user:secret@dev.xen.to/test', 'https://dev.xen.to:8443/test', 'javascript:alert(1)', null]) assert.throws(() => checkoutUrl(url));
});
test('paid, refunded, cash history and unresolved older-provider records cannot create a new checkout', async () => {
  for (const changes of [{ payment_status: 'Paid' }, { payment_status: 'Refunded' }, { payment_method: 'cash' }, { payment_status: 'Processing', payment_provider: 'PayMongo' }] as Partial<PayableRequest>[]) {
    const row = { ...booking, ...changes };
    assert.notEqual(paymentPolicy(row), 'pay'); assert.notEqual(paymentPolicy(row), 'resume');
    await assert.rejects(prepareCheckout(row, async () => { throw new Error('Must not contact the API'); }), /cannot start/);
  }
});
test('resuming checkout verifies the existing provider payment before creating or opening anything', async () => {
  const calls: string[] = [];
  const result = await prepareCheckout({ ...booking, payment_status: 'Processing', payment_provider: 'Xendit' }, async <T>(path: string) => { calls.push(path); return { payment_status: 'Paid' } as T; });
  assert.deepEqual(result, { status: 'Paid' }); assert.deepEqual(calls, ['/client/requests/7/payment-status']);
  await assert.rejects(prepareCheckout({ ...booking, payment_status: 'Processing' }, async () => { throw new Error('Provider unavailable'); }), /Provider unavailable/);
});
test('preparing checkout sends no browser amount or payment status and never retries a rejected result', async () => {
  const calls: [string, unknown][] = [];
  const result = await prepareCheckout(booking, async <T>(path: string, options: unknown) => { calls.push([path, options]); return { checkout_url: 'https://dev.xen.to/session' } as T; });
  assert.deepEqual(result, { url: 'https://dev.xen.to/session' }); assert.deepEqual(calls, [['/client/requests/7/checkout', { method: 'POST' }]]);
  let attempts = 0;
  await assert.rejects(prepareCheckout(booking, async <T>() => { ++attempts; return { checkout_url: 'https://attacker.test' } as T; }), /Unexpected checkout URL/);
  assert.equal(attempts, 1);
});
test('GCash forms never prefill masked numbers or passwords and require owner details', () => {
  const account = { account_name: 'Alice Worker', masked_number: '*******6789', revision: 3, street_line_1: 'Anilao', city: 'Bongabong' } as ReceivingAccount;
  const draft = receivingDraft(account, 'Fallback Name');
  assert.equal(draft.account_number, ''); assert.equal(draft.current_password, ''); assert.equal(draft.revision, 3);
  assert.throws(() => receivingPayload(draft), /mobile number/);
  assert.throws(() => receivingPayload({ ...draft, account_number: '09123456789' }), /current password/);
  assert.equal(receivingPayload({ ...draft, account_number: '+639123456789', current_password: 'private' }).account_number, '+639123456789');
});
test('payout eligibility separates confirmed PHP earnings from pending payments and existing transfers', () => {
  const row = { request_status: 'Completed', payment_status: 'Paid', payment_method: 'online', payment_provider: 'Xendit', currency: 'PHP', amount: '650.00', payout_status: null } as Earning;
  assert.equal(canRequestPayout(row), true);
  for (const changes of [{ payment_status: 'Processing' }, { request_status: 'In Progress' }, { payment_method: 'cash' }, { currency: 'USD' }, { amount: 50001 }, { payout_status: 'Processing' }, { payout_status: 'Succeeded' }] as Partial<Earning>[]) assert.equal(canRequestPayout({ ...row, ...changes }), false);
});
