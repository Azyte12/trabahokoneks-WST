import assert from 'node:assert/strict';
import test from 'node:test';
import { addressDraft, addressPayload, passwordPayload, photoPath, photoVersion, profilePayload, validatePhoto } from '../src/lib/settings.ts';
import { adjacentMonth, monthGrid, philippineDay, reportPayload, workingHours } from '../src/lib/calendar.ts';
import type { Account } from '../src/lib/types.ts';

test('account edits send only editable fields and the reviewed account revision', () => {
  const account = { profile_revision: 'revision', user: { full_name: 'Alice', email: 'private@example.test', role: 'worker' } } as Account;
  assert.deepEqual(profilePayload(account, ' Alice Worker ', ' 09123456789 '), { full_name: 'Alice Worker', contact_number: '09123456789', expected_revision: 'revision' });
  assert.throws(() => profilePayload({ ...account, profile_revision: undefined }, 'Alice', '09123456789'), /Refresh/);
  assert.throws(() => passwordPayload('old-password', 'new-password', 'different'), /do not match/);
  assert.throws(() => passwordPayload('', 'new-password', 'new-password'), /current password/);
});
test('private picture paths ignore remote origins and never copy credential query parameters', () => {
  assert.equal(photoPath('http://localhost:19000/api/mobile/v1/profile-photos/7?v=0123456789abcdef', 7), '/profile-photos/7?v=0123456789abcdef');
  assert.equal(photoPath('https://attacker.test/api/mobile/v1/profile-photos/7?v=0123456789abcdef&token=private', 7), '/profile-photos/7?v=0123456789abcdef');
  for (const value of ['/api/mobile/v1/documents/7/download?v=0123456789abcdef', '/api/mobile/v1/profile-photos/8?v=0123456789abcdef', 'javascript:alert(1)', 'https://user:secret@api.example/api/mobile/v1/profile-photos/7?v=0123456789abcdef']) assert.equal(photoPath(value, 7), null);
  assert.equal(photoVersion(null), null);
  assert.throws(() => validatePhoto({ uri: 'local', name: 'avatar.png', size: 3 * 1024 * 1024 + 1, mimeType: 'image/png' }), /3 MB/);
  assert.throws(() => validatePhoto({ uri: 'local', name: 'avatar.png', size: 20, mimeType: 'image/jpeg' }), /JPG or PNG/);
});
test('saved addresses preserve genuine zero coordinates and require an explicitly chosen point', () => {
  const empty = addressDraft({ location: null, address_revision: 'new' });
  assert.equal(empty.point, null);
  const draft = { ...empty, address_details: 'Anilao street', barangay: 'Anilao', point: { latitude: 0, longitude: 0 } };
  assert.equal(addressPayload(draft).latitude, 0);
  assert.equal(addressPayload(draft).expected_revision, 'new');
  assert.throws(() => addressPayload({ ...draft, point: null }), /map/);
});
test('calendar dates use Philippine time and handle leap months and year boundaries', () => {
  assert.equal(philippineDay('2026-10-31T16:15:00Z'), '2026-11-01');
  assert.equal(monthGrid('2028-02').filter(Boolean).length, 29);
  assert.equal(adjacentMonth('2026-12', 1), '2027-01');
  assert.equal(adjacentMonth('2027-01', -1), '2026-12');
  assert.throws(() => monthGrid('2026-13'));
});
test('weekly hours allow adjacent intervals and reject overlaps, invalid times and excessive slots', () => {
  const slot = { day_of_week: 1, start_time: '08:00', end_time: '12:00' };
  assert.equal(workingHours([slot, { ...slot, start_time: '12:00', end_time: '17:00' }]).length, 2);
  assert.throws(() => workingHours([slot, { ...slot, start_time: '11:59', end_time: '17:00' }]), /overlap/);
  assert.throws(() => workingHours([{ ...slot, end_time: '24:00' }]), /valid hours/);
  assert.throws(() => workingHours(Array(22).fill(slot)), /21/);
  assert.deepEqual(workingHours([]), []);
});
test('support reports require a positive safe request number and a supported category', () => {
  assert.deepEqual(reportPayload('38', 'Payment issue', ' Please review my payment. '), { request_id: 38, report_category: 'Payment issue', description: 'Please review my payment.' });
  for (const request of ['0', '-1', '1e2', '99999999999999999']) assert.throws(() => reportPayload(request, 'Other', 'Please review this request.'));
  assert.throws(() => reportPayload('38', 'Admin override', 'Please review this request.'));
});
