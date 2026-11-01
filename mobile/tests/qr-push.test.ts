import assert from 'node:assert/strict';
import test from 'node:test';
import { parsePaymentQr, paymentRequestId } from '../src/lib/qr.ts';
import { ownPush, pushData, validPushIdentity, type PushIdentity } from '../src/lib/push.ts';

test('payment QR accepts only a versioned Hanaply booking identifier without payment claims', () => {
  assert.equal(parsePaymentQr('hanaply://payments?requestId=38&v=1'), 38);
  for (const value of ['https://gcash.com/pay', 'https://hanaply.example/payments?requestId=38&v=1', 'hanaply://payments?requestId=38&v=1&amount=1', 'hanaply://payments?requestId=38&v=1&status=Paid', 'hanaply://payments?requestId=38&requestId=39&v=1', 'hanaply://payments?requestId=038&v=1', 'hanaply://payments?requestId=-1&v=1', 'hanaply://payments?requestId=38&v=1#Paid', 'hanaply://payments?requestId=38&v=2', 'hanaply://payments/path?requestId=38&v=1', 'hanaply://user:secret@payments?requestId=38&v=1', 'hanaply://payments?requestId=9007199254740992&v=1']) assert.throws(() => parsePaymentQr(value));
  for (const value of [undefined, ['38'], '38x', '0', '1e2', ' 38', 38]) assert.equal(paymentRequestId(value), null);
});

const identity: PushIdentity = { origin: 'https://api.hanaply.example', installation_id: '5d05c730-9124-407b-9caf-2ff1b34fc4b3', installation_secret: 'a'.repeat(64), binding_ids: ['e535393c-38b2-451e-9453-d15ad683ea28'], user_id: 7, opt_in: true };
const data = { kind: 'hanaply_notification', version: 1, notification_id: 38, user_id: 7, binding_id: identity.binding_ids[0] };
test('push metadata only opens alerts for the current account and its installation binding', () => {
  assert.deepEqual(ownPush(data, 7, identity), data);
  assert.equal(ownPush(data, null, identity), null);
  assert.equal(ownPush(data, 8, { ...identity, user_id: 8 }), null);
  assert.equal(ownPush(data, 7, { ...identity, binding_ids: [] }), null);
  for (const changes of [{ notification_id: '38' }, { notification_id: -1 }, { notification_id: Infinity }, { user_id: 0 }, { version: 2 }, { kind: 'payment_success' }, { binding_id: 'unknown' }]) assert.equal(pushData({ ...data, ...changes }), null);
});
test('saved device capability is pinned to its API origin and validated before use', () => {
  assert.equal(validPushIdentity(identity, identity.origin), true);
  assert.equal(validPushIdentity(identity, 'https://other.example'), false);
  for (const changes of [{ installation_secret: 'invalid' }, { installation_id: 'bad' }, { binding_ids: ['bad'] }, { user_id: -1 }, { opt_in: 'yes' }]) assert.equal(validPushIdentity({ ...identity, ...changes }, identity.origin), false);
});
