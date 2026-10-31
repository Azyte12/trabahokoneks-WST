import assert from 'node:assert/strict';
import test from 'node:test';
import { isBookable, matchingWorkers } from '../src/lib/discovery.ts';
import { mapDocument } from '../src/lib/map.ts';
import { defaultPalette, foreground, normalizePalette } from '../src/lib/theme.ts';
import type { Worker } from '../src/lib/types.ts';

const worker = (id: number, changes: Partial<Worker> = {}): Worker => ({ worker_id: id, user_id: id, full_name: 'Worker ' + id,
  bio: 'Local services', base_rate: 500, years_experience: 2, verification_status: 'Verified', is_available: true,
  latitude: 12.75, longitude: 121.49, distance_km: 2, ranking_score: 50, rating_avg: null, rating_count: 0, completed_jobs: 0,
  skills: [{ category_id: 1, category_name: 'Plumbing' }], ...changes });
const origin = { latitude: 12.75, longitude: 121.49, label: 'Bongabong reference point' };

test('discovery preserves server rankings while applying skill, name and saved filters', () => {
  const workers = [worker(1, { ranking_score: 30 }), worker(2, { full_name: 'Alice', ranking_score: 75 }), worker(3, { skills: [{ category_id: 2, category_name: 'Painting' }] })];
  assert.deepEqual(matchingWorkers(workers, '', 'All trades', 'ranking', false, []).map(row => row.worker_id), [2, 3, 1]);
  assert.deepEqual(matchingWorkers(workers, 'plumb', 'Plumbing', 'ranking', true, [1]).map(row => row.worker_id), [1]);
  assert.deepEqual(matchingWorkers(workers, 'alice', 'All trades', 'ranking', false, []).map(row => row.worker_id), [2]);
  assert.deepEqual(workers.map(row => row.worker_id), [1, 2, 3]);
  assert.equal(isBookable(worker(4, { verification_status: 'Pending' })), false);
  assert.equal(isBookable(worker(5, { is_available: false })), false);
});

test('the map keeps all matching markers when the list displays two workers', () => {
  const workers = matchingWorkers([worker(1), worker(2), worker(3)], '', 'All trades', 'ranking', false, []);
  const payload = JSON.parse(mapDocument(workers, origin, defaultPalette.primary).match(/const payload=(.*);\n/)![1]);
  assert.equal(workers.slice(0, 2).length, 2);
  assert.equal(payload.markers.length, 3);
  assert.equal(payload.origin.label, 'Bongabong reference point');
});

test('map names cannot inject scripts and invalid locations never become markers', () => {
  const html = mapDocument([worker(1, { full_name: '</script><script>attack()</script>' }), worker(2, { latitude: null }), worker(3, { longitude: 181 })], origin, 'javascript:attack()');
  assert.equal(html.includes('</script><script>attack()'), false);
  assert.equal(html.includes('text.textContent=worker.name'), true);
  const payload = JSON.parse(html.match(/const payload=(.*);\n/)![1]);
  assert.equal(payload.markers.length, 1);
  assert.equal(payload.markers[0].name, '</script><script>attack()</script>');
  assert.equal(payload.primary, defaultPalette.primary);
  assert.match(html, /OpenStreetMap/);
});

test('shared theme accepts only valid color values and selects readable button text', () => {
  assert.equal(normalizePalette({ primary: '#6543ab' }).primary, '#6543ab');
  assert.equal(normalizePalette({ primary: 'red; background:url(evil)' }).primary, defaultPalette.primary);
  assert.equal(foreground('#ffffff'), '#10292c');
  assert.equal(foreground('#000000'), '#ffffff');
});
