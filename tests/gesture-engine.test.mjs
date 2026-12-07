import test from 'node:test';
import assert from 'node:assert/strict';
import { GestureEngine } from '../src/gestures/gesture-engine.js';

function lifecycle(status, id = 'hand-1') {
  return { tracks: [{ id, status, source: status === 'predicted' ? 'predicted' : status, missedFrames: status === 'predicted' ? 1 : 0 }], removedTrackIds: [] };
}
function frameHands(hands, info) {
  Object.defineProperty(hands, 'lifecycle', { value: info, enumerable: false });
  return hands;
}
function pose() {
  const points = Array.from({ length: 21 }, (_, i) => ({ x: 0.5 + (i % 4) * 0.01, y: 0.5 + Math.floor(i / 4) * 0.01, z: 0 }));
  return points;
}

test('gesture state remains attached to track ID across changing slots', () => {
  const engine = new GestureEngine();
  const first = { trackId: 'hand-1', slot: 0, source: 'detected', points: pose(), handedness: 'Left' };
  engine.update(frameHands([first], { tracks: [{ id: 'hand-1', status: 'tracked' }], removedTrackIds: [] }), 10, true);
  const state = engine.states.get('hand-1');
  state.gesture = 'POINT'; state.candidate = 'POINT'; state.candFrames = 3;
  const moved = { ...first, slot: 1 };
  const result = engine.update(frameHands([moved], { tracks: [{ id: 'hand-1', status: 'tracked' }], removedTrackIds: [] }), 20, true);
  assert.equal(engine.states.get('hand-1'), state);
  assert.equal(result.hands[0].trackId, 'hand-1');
  assert.equal(result.hands[0].slot, 1);
});

test('predicted input neither advances gesture recognition nor appears as a live hand', () => {
  const engine = new GestureEngine();
  const hand = { trackId: 'hand-1', slot: 0, source: 'detected', points: pose(), handedness: 'Left' };
  engine.update(frameHands([hand], { tracks: [{ id: 'hand-1', status: 'tracked' }], removedTrackIds: [] }), 10, true);
  const state = engine.states.get('hand-1');
  state.gesture = 'POINT'; state.candFrames = 2;
  const predicted = { trackId: 'hand-1', slot: 0, source: 'predicted', status: 'predicted', points: pose() };
  const result = engine.update(frameHands([predicted], lifecycle('predicted')), 20, true);
  assert.equal(engine.states.get('hand-1'), state);
  assert.equal(state.candFrames, 2);
  assert.equal(result.hands.length, 0);
  assert.equal(result.events.length, 0);
});

test('predicted-to-detected reacquisition retains that hand state without mixing a second hand', () => {
  const engine = new GestureEngine();
  const a = { trackId: 'hand-1', slot: 0, source: 'detected', points: pose() };
  const b = { trackId: 'hand-2', slot: 1, source: 'detected', points: pose() };
  engine.update(frameHands([a, b], { tracks: [{ id: 'hand-1', status: 'tracked' }, { id: 'hand-2', status: 'tracked' }], removedTrackIds: [] }), 10, true);
  const aState = engine.states.get('hand-1');
  const bState = engine.states.get('hand-2');
  const predicted = { trackId: 'hand-1', source: 'predicted', status: 'predicted' };
  engine.update(frameHands([b, predicted], { tracks: [{ id: 'hand-1', status: 'predicted' }, { id: 'hand-2', status: 'tracked' }], removedTrackIds: [] }), 20, true);
  const reacquired = { ...a, slot: 1 };
  engine.update(frameHands([reacquired, { ...b, slot: 0 }], { tracks: [{ id: 'hand-1', status: 'tracked' }, { id: 'hand-2', status: 'tracked' }], removedTrackIds: [] }), 30, true);
  assert.equal(engine.states.get('hand-1'), aState);
  assert.equal(engine.states.get('hand-2'), bState);
});

test('lost and removed track lifecycle closes its active gesture exactly once', () => {
  const engine = new GestureEngine();
  const hand = { trackId: 'hand-1', slot: 0, source: 'detected', points: pose() };
  engine.update(frameHands([hand], { tracks: [{ id: 'hand-1', status: 'tracked' }], removedTrackIds: [] }), 10, true);
  const state = engine.states.get('hand-1');
  state.gesture = 'POINT';
  const lost = engine.update(frameHands([], { tracks: [{ id: 'hand-1', status: 'lost' }], removedTrackIds: [] }), 20, true);
  assert.equal(lost.events.filter((event) => event.type === 'exit').length, 1);
  assert.equal(engine.states.has('hand-1'), false);
  const removed = engine.update(frameHands([], { tracks: [], removedTrackIds: ['hand-1'] }), 30, true);
  assert.equal(removed.events.length, 0);
});
