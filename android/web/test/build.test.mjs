// The building tools on the toolbar of a selected object: Duplicate, Recolour, Mirror and Snap.
import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from './load-app.mjs';

let app, V, floor;
before(async () => { app = await loadApp('build-test'); V = (x, y, z) => new app.THREE.Vector3(x, y, z); floor = (x = 0, z = 0) => ({ point: V(x, 0, z), normal: V(0, 1, 0) }); });
beforeEach(() => { app.setSnap(false); app.deselectObject(); app.clearAllObjects(); app.clearHistory(); });

const at = o => o.root.position.toArray().map(n => +n.toFixed(4) + 0);
const reload = () => app.persist.loadSessionData(JSON.parse(JSON.stringify(app.persist.serializeSession())));
const colours = o => { const c = new Set(); o.root.traverse(m => m.material?.color && c.add(m.material.color.getHexString())); return c; };
const kinds = {
  solid: () => app.addShape('cone', floor(), '#ff0000'),
  flat: () => app.addShape('star', floor(), '#ff0000'),
  block: () => app.placeBlock(floor(), '#ff0000'),
  ink: () => app.registerStroke(app.meshFromStrokeData({ points: [[0, 1, 0], [1, 2, 0], [2, 1, 0]], brush: 'neon', color: '#ff0000' }), '#ff0000')
};

test('a duplicate stands beside the original, looks the same, and is one step to undo', async () => {
  for (const [name, make] of Object.entries(kinds)) {
    app.clearAllObjects(); app.clearHistory();
    const o = make();
    o.root.rotation.set(0.3, 0.2, 0.1); o.root.scale.set(1, 2, 1);
    const copy = await app.duplicateSelected(o);
    assert.equal(app.objects.length, 2, name);
    assert.notEqual(copy.root, o.root);
    assert.deepEqual([copy.type, copy.label], [o.type, o.label]);
    assert.deepEqual(copy.root.scale.toArray(), [1, 2, 1], name);
    assert.ok(copy.root.quaternion.angleTo(o.root.quaternion) < 1e-6, name);
    assert.ok(copy.root.position.distanceTo(o.root.position) >= 1, `${name}: the copy is on top of the original`);
    assert.deepEqual([...colours(copy)], [...colours(o)], name);
    app.undoLast();
    assert.deepEqual(app.objects, [o], name);
  }
});

test('duplicated blocks touch, so a row can be built', async () => {
  const a = app.placeBlock(floor(), '#fff');
  const b = await app.duplicateSelected(a);
  assert.deepEqual(at(b), [1, 0.5, 0]);
  assert.deepEqual(at(await app.duplicateSelected(b)), [2, 0.5, 0]);
});

test('recolour changes the colour you see and the one that is saved, and can be undone', async () => {
  for (const [name, make] of Object.entries(kinds)) {
    app.clearAllObjects(); app.clearHistory();
    const o = make(), was = [...colours(o)];
    assert.ok(was.includes('ff0000'), `test setup: ${name} is not red`);
    assert.ok(app.recolour(o, '#00ff00'), name);
    assert.ok(colours(o).has('00ff00') && !colours(o).has('ff0000'), `${name} still looks red`);
    app.undoLast(); assert.deepEqual([...colours(o)], was, name);
    app.redoLast(); await reload();
    assert.ok(colours(app.objects[0]).has('00ff00') && !colours(app.objects[0]).has('ff0000'), `${name} was saved red`);
  }
});

test('recolour leaves other objects alone, and says no to what it cannot colour', () => {
  const a = kinds.solid(), b = kinds.solid();
  app.recolour(a, '#00ff00');
  assert.ok(colours(b).has('ff0000'));
  const steps = app.undoStack.length;
  assert.equal(app.recolour(app.addSticker('🚀', floor(), '#ff0000'), '#00ff00'), false);
  assert.equal(app.undoStack.length, steps + 1, 'a step was added for nothing');
});

test('mirror flips a turned object left to right, twice puts it back, and it survives saving', async () => {
  const o = kinds.solid();
  o.root.rotation.set(0.4, 0.5, 0.6); o.root.scale.set(1, 2, 3);
  const tip = () => { app.scene.updateMatrixWorld(true); return app.objects[0].root.localToWorld(V(0.3, 0.8, 0.2)).sub(app.objects[0].root.position); };
  const p = tip(), want = V(-p.x, p.y, p.z);
  app.mirror(o);
  assert.ok(tip().distanceTo(want) < 1e-6, 'not a mirror image');
  await reload();
  assert.ok(tip().distanceTo(want) < 1e-5, 'lost in saving');
  app.mirror(app.objects[0]);
  assert.ok(tip().distanceTo(p) < 1e-5, 'mirroring twice is not the same as before');
  app.undoLast();
  assert.ok(tip().distanceTo(want) < 1e-5, 'undo did not work');
});

test('snap lines up what is selected and what is dragged, and off means free', () => {
  const o = app.addShape('cube', floor(0.3, 0.2), '#fff');
  app.selectObject(o);
  app.setSnap(true);
  assert.deepEqual(at(o), [0.5, 1, 0]);
  app.undoLast(); assert.deepEqual(at(o), [0.3, 1, 0.2]);
  const drag = dx => {
    app.selectObject(o); app.scene.updateMatrixWorld(true);
    const from = o.root.position.clone(), ray = new app.THREE.Raycaster();
    app.startDirectObjectDrag(o, from);
    ray.set(app.camera.position, from.clone().add(V(dx, 0, 0)).sub(app.camera.position).normalize());
    app.updateDirectObjectDrag(0, 0, ray); app.endDirectObjectDrag();
    return at(o);
  };
  for (const n of drag(1.13)) assert.equal(n * 2 % 1, 0, `not on the grid: ${at(o)}`);
  app.setSnap(false);
  assert.ok(drag(0.13).some(n => n * 2 % 1 !== 0), 'still snapping when off');
});

test('solid shapes stay still, so they can be lined up', () => {
  assert.ok(!kinds.solid().root.userData.spin);
});
