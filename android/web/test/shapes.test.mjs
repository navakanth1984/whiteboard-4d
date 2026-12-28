// Placing shapes, blocks and stickers with a tap.
import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from './load-app.mjs';

let app, V;
before(async () => { app = await loadApp('shapes-test'); V = (x, y, z) => new app.THREE.Vector3(x, y, z); });
beforeEach(() => { app.clearAllObjects(); app.clearHistory(); });

const at = o => o.root.position.toArray();
const screen = v => { const p = v.clone().project(app.camera); return [(p.x + 1) * 200, (1 - p.y) * 400]; };
const tapBlock = v => { const o = app.placeBlock(app.hitToSurface(...screen(v)), '#fff'); app.scene.updateMatrixWorld(true); return o; };

test('a block stands on the floor, not in it or above it', () => {
  for (const y of [0, 1e-15, -1e-15]) {
    assert.deepEqual(at(app.placeBlock({ point: V(2.2, y, -3.4), normal: V(0, 1, 0) }, '#fff')), [2, 0.5, -3]);
  }
});

test('a block goes in front of the wall, never into it', () => {
  for (const off of [0, 2e-15, -2e-15]) {
    assert.deepEqual(at(app.placeBlock({ point: V(2.2, 4.3, -12 + off), normal: V(0, 0, 1) }, '#fff')), [2, 4.5, -11]);
  }
});

test('tapping a block puts the next one on that side, right up to its edges', () => {
  const first = app.placeBlock({ point: V(0, 0, 0), normal: V(0, 1, 0) }, '#fff');
  app.scene.updateMatrixWorld(true);
  for (const [spot, want] of [[V(0, 1, 0), [0, 1.5, 0]], [V(0.45, 1, 0.45), [0, 1.5, 0]], [V(0, 0.5, 0.5), [0, 0.5, 1]], [V(-0.45, 0.95, 0.5), [0, 0.5, 1]]]) {
    const next = tapBlock(spot);
    assert.deepEqual(at(next), want, `tapped ${spot.toArray()}`);
    app.removeObj(next);
  }
  assert.deepEqual(app.objects, [first]);
});

test('every shape stands on the floor, and flat ones lie close to a wall', () => {
  for (const key of Object.keys(app.SHAPES)) {
    const low = new app.THREE.Box3().setFromObject(app.addShape(key, { point: V(0, 0, 0), normal: V(0, 1, 0) }, '#fff').root).min.y;
    assert.ok(low >= -0.001, `${key} goes ${-low} into the floor`);
    if (!app.SHAPES[key].d3) assert.deepEqual(at(app.addShape(key, { point: V(0, 4, -12), normal: V(0, 0, 1) }, '#fff')), [0, 4, -11.95]);
  }
});

test('every shape and sticker can be placed, undone, saved and loaded', async () => {
  const surf = { point: V(0, 0, 0), normal: V(0, 1, 0) };
  const all = [...Object.keys(app.SHAPES).map(k => ['shape', k]), ...app.STICKERS.map(s => ['sticker', s])];
  assert.ok(all.length >= 60);
  for (const [type, key] of all) type === 'shape' ? app.addShape(key, surf, '#fff') : app.addSticker(key, surf, '#fff');
  app.undoLast();
  assert.equal(app.objects.length, all.length - 1);
  app.redoLast();
  await app.persist.loadSessionData(JSON.parse(JSON.stringify(app.persist.serializeSession())));
  assert.deepEqual(app.objects.map(o => [o.type, o.label]), all);
});
