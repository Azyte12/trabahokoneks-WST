import assert from 'node:assert/strict';
import test from 'node:test';
import { ApiError } from '../src/lib/client.ts';
import { DocumentSubmission, serviceDraft, servicePayload, validPoint, validateAttachment, workerPoint, type Attachment } from '../src/lib/onboarding.ts';
import { locationMapDocument } from '../src/lib/locationMap.ts';
import type { Onboarding } from '../src/lib/types.ts';

const file: Attachment = { uri: 'file:///private/cache/identity.pdf', name: 'identity.pdf', mimeType: 'application/pdf', size: 512 };
const data = { worker: { bio: 'Local repairs', base_rate: '650.00', operating_radius_km: '10.00', years_experience: 2, latitude: null, longitude: null },
  skills: [1, 99], categories: [{ category_id: 1, category_name: 'Electrical Repair' }], profile_revision: 'revision', documents: [] } as unknown as Onboarding;

test('service drafts retain zero coordinates and drop disabled skills without inventing a location', () => {
  assert.equal(workerPoint(data), null); assert.deepEqual(serviceDraft(data).skills, [1]);
  assert.deepEqual(workerPoint({ ...data, worker: { ...data.worker, latitude: '0', longitude: '0' } }), { latitude: 0, longitude: 0 });
  const draft = serviceDraft(data); assert.throws(() => servicePayload(draft, data.categories), /location/);
  assert.deepEqual(servicePayload({ ...draft, point: { latitude: 12.750123456, longitude: 121.490123456 } }, data.categories), {
    bio: 'Local repairs', base_rate: 650, operating_radius_km: 10, years_experience: 2, skills: [1], latitude: 12.75012346, longitude: 121.49012346, expected_revision: 'revision',
  });
  assert.throws(() => servicePayload({ ...draft, point: { latitude: 12, longitude: 121 }, base_rate: '650.001' }, data.categories), /base rate/);
  assert.throws(() => servicePayload({ ...draft, point: { latitude: 12, longitude: 121 }, skills: [99] }, data.categories), /currently offered/);
});

test('location messages accept only finite numeric coordinates and generated map payloads cannot inject scripts', () => {
  for (const point of [null, { latitude: '12', longitude: 121 }, { latitude: Infinity, longitude: 121 }, { latitude: 91, longitude: 121 }]) assert.equal(validPoint(point), false);
  const html = locationMapDocument({ latitude: 12, longitude: 121, extra: '</script><script>untrusted()</script>' } as never, 'bad-color');
  assert.equal(html.includes('untrusted()'), false); assert.match(html, /#087f76/); assert.match(html, /OpenStreetMap/);
  assert.match(locationMapDocument(null, '#123456'), /"point":null/);
});

test('document selection checks content type and the 5 MB upload limit', () => {
  assert.equal(validateAttachment(file).mimeType, 'application/pdf');
  for (const invalid of [{ ...file, name: 'file.exe' }, { ...file, size: 5 * 1024 * 1024 + 1 }, { ...file, size: 0 }, { ...file, mimeType: 'image/jpeg' }]) assert.throws(() => validateAttachment(invalid));
});

test('uncertain document uploads reuse the same selection and identifier, then release only the cached copy', async () => {
  let calls = 0, ids = 0; const sent: unknown[] = [], removed: string[] = [];
  const submission = new DocumentSubmission(async (attachment, type, id) => { sent.push([attachment, type, id]); calls++; if (calls === 1) throw new ApiError('Network unavailable'); }, async attachment => { removed.push(attachment.uri); }, () => 'upload-' + ++ids);
  await submission.select(file); assert.equal(await submission.submit(), false); assert.equal(submission.snapshot().uncertain, true);
  submission.setType('Training certificate'); assert.equal(submission.snapshot().type, 'Government ID');
  assert.equal(await submission.submit(), true); assert.deepEqual(sent[0], sent[1]); assert.equal(ids, 1); assert.deepEqual(removed, [file.uri]); assert.equal(submission.snapshot().file, null);
});

test('duplicate taps cannot start parallel uploads and cleanup survives an account leaving the screen', async () => {
  let finish!: () => void, calls = 0, removed = 0;
  const pending = new Promise<void>(resolve => { finish = resolve; });
  const submission = new DocumentSubmission(async () => { calls++; await pending; }, async () => { removed++; }, () => 'one-id');
  submission.activate(); await submission.dispose(); submission.activate(); await submission.select(file);
  const first = submission.submit(); assert.equal(await submission.submit(), false); assert.equal(calls, 1);
  await submission.dispose(); assert.equal(removed, 0); finish(); await first; assert.equal(removed, 1);
});
