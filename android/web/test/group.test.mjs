// Grouping parts into one object, and placing saved models again.
import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from './load-app.mjs';

let app, V;
before(async () => { app = await loadApp('group-test'); V = (x, y, z) => new app.THREE.Vector3(x, y, z); });
beforeEach(() => { app.deselectObject(); app.clearAllObjects(); app.clearHistory(); });

const UP = () => V(0, 1, 0);
const block = (x, y = 0, z = 0) => app.placeBlock({ point: V(x, y, z), normal: UP() }, '#ff0000');
const cone = x => app.addShape('cone', { point: V(x, 0, 0), normal: UP() }, '#00ff00');
const copyOf = x => JSON.parse(JSON.stringify(x));
const reload = () => app.persist.loadSessionData(copyOf(app.persist.serializeSession()));
const world = o => { app.scene.updateMatrixWorld(true); return o.root.getWorldPosition(V(0, 0, 0)).toArray().map(n => +n.toFixed(4) + 0); };
const spots = g => g.parts.map(world);

test('grouping makes one object and nothing moves; undo gives the parts back', () => {
  const a = block(0), b = block(1), c = cone(3);
  c.root.rotation.set(0.3, 0, 0.2);
  const was = [a, b, c].map(world), turn = c.root.quaternion.clone();
  const g = app.groupObjects([a, b, c]);
  assert.deepEqual(app.objects, [g]);
  assert.deepEqual(spots(g), was);
  assert.ok(app.placeTargets.includes(a.collider), 'nothing can be built on the group');
  app.undoLast();
  assert.deepEqual(new Set(app.objects), new Set([a, b, c]));
  assert.deepEqual([a, b, c].map(world), was);
  assert.ok(c.root.quaternion.angleTo(turn) < 1e-6);
  app.redoLast();
  assert.deepEqual(app.objects, [g]);
  assert.deepEqual(spots(g), was);
});

test('a tap on any part finds the group, and deleting it leaves nothing behind', () => {
  const a = block(0), b = block(1), g = app.groupObjects([a, b]);
  assert.equal(app.ownerOf(b.collider), g);
  app.removeObj(g);
  assert.equal(app.objects.length, 0);
  assert.ok(![a, b].some(o => app.placeTargets.includes(o.collider)), 'an invisible surface was left');
  app.undoLast();
  assert.ok([a, b].every(o => app.placeTargets.includes(o.collider)));
});

test('ungrouping a moved, turned and resized group leaves the parts where they look', () => {
  const g = app.groupObjects([block(0), cone(2)]);
  g.root.position.set(5, 3, -2); g.root.rotation.set(0, 0.7, 0); g.root.scale.setScalar(2);
  const seen = spots(g), parts = [...g.parts];
  app.ungroup(g);
  assert.deepEqual(new Set(app.objects), new Set(parts));
  assert.deepEqual(parts.map(world), seen);
  assert.deepEqual(parts[0].root.scale.toArray().map(n => +n.toFixed(4)), [2, 2, 2]);
  app.undoLast();
  assert.deepEqual(app.objects, [g]);
  assert.deepEqual(spots(g), seen);
});

test('a group is saved and loaded whole, even a group within a group', async () => {
  const inner = app.groupObjects([block(0), block(1)]);
  const g = app.groupObjects([inner, cone(3)]);
  g.root.position.x += 4; g.root.scale.x = -1;
  const seen = [...spots(inner), world(g.parts[1])];
  await reload();
  assert.equal(app.objects.length, 1);
  const again = app.objects[0];
  assert.equal(again.type, 'group');
  assert.deepEqual([...spots(again.parts[0]), world(again.parts[1])], seen);
  assert.equal(app.undoLast(), null);
});

test('a copy of a group is separate, and one step to undo', async () => {
  const g = app.groupObjects([block(0), cone(2)]);
  const steps = app.undoStack.length;
  const copy = await app.duplicateSelected(g);
  assert.equal(app.objects.length, 2);
  assert.equal(app.undoStack.length, steps + 1);
  assert.ok(!copy.parts.some(p => g.parts.includes(p)));
  app.undoLast();
  assert.deepEqual(app.objects, [g]);
});

test('a link between two parts comes back when they are ungrouped', () => {
  const a = block(0), b = block(3);
  app.createLink(a, b);
  const g = app.groupObjects([a, b]);
  assert.equal(app.links.length, 0);
  app.ungroup(g);
  assert.equal(app.links.length, 1);
});

test('a saved model stands on what was tapped, whichever side is up', async () => {
  const g = app.groupObjects([block(0), block(0, 1), cone(2)]);
  g.root.rotation.z = 0.4;
  const rec = copyOf(app.persist.recordOf(g));
  app.clearAllObjects(); app.clearHistory();
  const lowest = (o, k) => { app.scene.updateMatrixWorld(true); return new app.THREE.Box3().setFromObject(o.root).min[k]; };
  const onFloor = await app.persist.placeRecord(rec, { point: V(4, 0, -3), normal: UP() });
  assert.ok(Math.abs(lowest(onFloor, 'y')) < 0.02, `its lowest point is at ${lowest(onFloor, 'y')}`);
  const onWall = await app.persist.placeRecord(rec, { point: V(0, 6, -12), normal: V(0, 0, 1) });
  assert.ok(Math.abs(lowest(onWall, 'z') + 12) < 0.02);
  assert.equal(app.undoStack.length, 2);
});

test('only things that can be kept and moved as one can be grouped', () => {
  assert.ok(app.canGroup(block(0)) && app.canGroup(cone(1)));
  assert.ok(!app.canGroup(app.addMiniBoard({ styleKey: 'chalkboard', position: V(0, 5, 0) })), 'a board in a group could not be drawn on');
});

test('an animated model keeps moving inside a group', () => {
  const a = block(0); let ticks = 0;
  a.mixer = { update: () => ticks++ };
  app.groupObjects([a, block(1)]);
  app.tickModels(0.1);
  assert.equal(ticks, 1);
});
