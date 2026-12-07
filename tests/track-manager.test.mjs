import test from 'node:test';
import assert from 'node:assert/strict';
import { TrackManager } from '../src/tracking/track-manager.js';

function hand(x, y = 0.5, handedness = '') {
  const points = Array.from({ length: 21 }, (_, i) => ({
    x: x + ((i % 5) - 2) * 0.012,
    y: y + (Math.floor(i / 5) - 2) * 0.012,
    z: 0,
  }));
  points[0] = { x, y, z: 0 };
  points[9] = { x: x + 0.04, y: y - 0.02, z: 0 };
  return { points, handedness, score: 0.9 };
}

const ids = (result) => result.tracks.filter((track) => track.source === 'detected').map((track) => track.id);

test('IDs remain stable when detector order changes', () => {
  const manager = new TrackManager();
  const first = manager.update([hand(0.2), hand(0.8)], 100);
  const leftId = ids(first)[0];
  const rightId = ids(first)[1];
  const second = manager.update([hand(0.79), hand(0.21)], 133);
  assert.equal(second.tracks.find((track) => track.position.x < 0.5).id, leftId);
  assert.equal(second.tracks.find((track) => track.position.x > 0.5).id, rightId);
});

test('IDs follow two hands through crossing trajectories', () => {
  const manager = new TrackManager({ maxDistance: 0.4 });
  const first = manager.update([hand(0.3), hand(0.7)], 0);
  const a = ids(first)[0];
  const b = ids(first)[1];
  manager.update([hand(0.42), hand(0.58)], 33);
  manager.update([hand(0.5), hand(0.5)], 66);
  const crossed = manager.update([hand(0.38), hand(0.62)], 99);
  assert.equal(crossed.tracks.find((track) => track.position.x < 0.5).id, a);
  assert.equal(crossed.tracks.find((track) => track.position.x > 0.5).id, b);
});

test('brief dropout preserves identity and exposes bounded predicted state without stale detection payload', () => {
  const manager = new TrackManager();
  const initial = manager.update([hand(0.4)], 100);
  const id = ids(initial)[0];
  const predicted = manager.update([], 133);
  assert.equal(predicted.tracks[0].id, id);
  assert.equal(predicted.tracks[0].status, 'predicted');
  assert.equal(predicted.tracks[0].detection, null);
  assert.equal(manager.update([hand(0.41)], 166).tracks[0].id, id);
});

test('a detection is associated with at most one track', () => {
  const manager = new TrackManager();
  manager.update([hand(0.3), hand(0.7)], 100);
  const result = manager.update([hand(0.5)], 133);
  const detected = result.tracks.filter((track) => track.source === 'detected');
  assert.equal(detected.length, 1);
  assert.equal(new Set(detected.map((track) => track.id)).size, 1);
});

test('tracks transition to lost and are removed after the bounded retention window', () => {
  const manager = new TrackManager({ maxPredictionFrames: 1, maxLostFrames: 3 });
  const id = ids(manager.update([hand(0.45)], 0))[0];
  assert.equal(manager.update([], 33).tracks[0].status, 'predicted');
  assert.equal(manager.update([], 66).tracks[0].status, 'lost');
  manager.update([], 99);
  const expired = manager.update([], 132);
  assert.deepEqual(expired.removedTrackIds, [id]);
  assert.equal(expired.tracks.length, 0);
});

test('tentative tracks are removed immediately on first miss', () => {
  const manager = new TrackManager({ confirmationHits: 2 });
  const tentativeId = ids(manager.update([hand(0.4)], 0))[0];
  const missed = manager.update([], 33);
  assert.deepEqual(missed.removedTrackIds, [tentativeId]);
  assert.equal(missed.tracks.length, 0);
});

test('reset reports removed IDs and never reuses IDs', () => {
  const manager = new TrackManager();
  const oldId = ids(manager.update([hand(0.5)], 0))[0];
  manager.reset();
  const next = manager.update([hand(0.5)], 33);
  assert.deepEqual(next.removedTrackIds, [oldId]);
  assert.notEqual(ids(next)[0], oldId);
});
