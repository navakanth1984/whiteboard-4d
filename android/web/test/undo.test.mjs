// Undo, redo and the Erase tool.
import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from './load-app.mjs';

let app, V;
before(async () => { app = await loadApp('undo-test'); app.character.initAvatarSystem(); V = (x, y, z) => new app.THREE.Vector3(x, y, z); });
beforeEach(() => { app.clearAllObjects(); app.clearHistory(); });

const { undo, redo } = { undo: () => app.undoLast(), redo: () => app.redoLast() };
const names = () => app.objects.map(o => o.label);
const board = (x = 0, y = 5) => { const b = app.addMiniBoard({ styleKey: 'chalkboard', position: V(x, y, 0) }); app.scene.updateMatrixWorld(true); return b; };
const ball = (x, y = 5) => { const o = app.addShape('sphere', { point: V(x, y - 1, 0), normal: V(0, 1, 0) }, '#fff'); app.scene.updateMatrixWorld(true); return o; };
const draw = pts => { app.strokes.beginStroke(...pts[0]); pts.slice(1).forEach(p => app.strokes.addStrokePoint(...p)); app.strokes.endStroke(); app.scene.updateMatrixWorld(true); };
const screen = v => { const p = v.clone().project(app.camera); return [(p.x + 1) * 200, (1 - p.y) * 400]; };
const onScreen = o => { let top = o.root; while (top.parent) top = top.parent; return top === app.scene; };

test('undo and redo bring back what was erased, not only what was added', () => {
  const a = ball(-2), b = ball(2);
  app.removeObj(a);
  assert.deepEqual(app.objects, [b]);
  undo();
  assert.ok(app.objects.includes(a) && onScreen(a) && app.placeTargets.includes(a.collider));
  redo();
  assert.deepEqual(app.objects, [b]);
  assert.ok(!app.placeTargets.includes(a.collider));
  undo(); undo(); undo();
  assert.deepEqual(app.objects, []);
  assert.equal(undo(), null);
  redo(); redo();
  assert.equal(app.objects.length, 2);
});

test('Clear All can be undone in one step, links included', () => {
  const a = ball(-2), b = ball(2);
  app.createLink(a, b);
  app.clearAllObjects();
  assert.equal(app.objects.length + app.links.length, 0);
  undo();
  assert.equal(app.objects.length, 2);
  assert.equal(app.links.length, 1, 'the link was lost');
  assert.equal(app.links[0].line.parent, app.scene);
  assert.ok(app.links[0].particles.every(p => p.parent === app.scene));
});

test('erasing one end of a link takes the link, and undo restores both', () => {
  const a = ball(-2), b = ball(2), l = app.createLink(a, b);
  app.removeObj(a); app.removeObj(b);
  assert.equal(l.line.parent, null);
  undo(); assert.equal(app.links.length, 0);
  undo(); assert.deepEqual(app.links, [l]);
});

test('a new step clears what could be redone', () => {
  ball(0); undo(); ball(1);
  assert.equal(redo(), null);
  assert.equal(app.objects.length, 1);
});

test('dragging is one step', () => {
  const o = ball(0);
  app.selectObject(o);
  app.startDirectObjectDrag(o, o.root.position.clone());
  for (const x of [220, 240, 260]) { const r = new app.THREE.Raycaster(); r.setFromCamera(new app.THREE.Vector2(x / 200 - 1, 0), app.camera); app.updateDirectObjectDrag(x, 400, r); }
  app.endDirectObjectDrag();
  const moved = o.root.position.x;
  assert.ok(moved > 0.5);
  undo(); assert.ok(Math.abs(o.root.position.x) < 1e-6);
  redo(); assert.ok(Math.abs(o.root.position.x - moved) < 1e-6);
  app.startDirectObjectDrag(o, o.root.position.clone()); app.endDirectObjectDrag();
  undo();
  assert.ok(Math.abs(o.root.position.x) < 1e-6, 'a tap that moved nothing counted as a step');
});

test('spoken moves can be undone', () => {
  const o = ball(0);
  app.selectObject(o);
  const y = o.root.position.y;
  app.parseAndExecuteVoiceCommand('move up');
  assert.equal(o.root.position.y, y + 2);
  app.parseAndExecuteVoiceCommand('undo');
  assert.equal(o.root.position.y, y);
  assert.equal(app.objects.length, 1);
});

test('ink on a board: undo takes back one stroke, not the board', () => {
  const b = board();
  draw([[170, 390], [200, 395], [230, 390]]);
  draw([[170, 420], [200, 425], [230, 420]]);
  assert.equal(b.strokeGroup.children.length, 2);
  undo();
  assert.equal(b.strokeGroup.children.length, 1);
  assert.deepEqual(app.objects, [b]);
  redo();
  assert.equal(b.strokeGroup.children.length, 2);
});

test('erase: a fingertip beside a word takes the word and leaves the board', () => {
  const b = board();
  draw([[160, 400], [200, 400], [240, 400]]);
  assert.ok(app.eraseAt(200, 408));
  assert.equal(b.strokeGroup.children.length, 0);
  assert.deepEqual(app.objects, [b]);
  undo();
  assert.equal(b.strokeGroup.children.length, 1);
  const [x, y] = screen(V(2.4, 6.4, 0));
  assert.ok(app.eraseAt(x, y));
  assert.deepEqual(app.objects, [], 'a tap on clear board should erase it');
});

test('erase: free ink, a link, an object squarely tapped, and nothing', () => {
  draw([[40, 100], [80, 104], [120, 100]]);
  assert.ok(app.eraseAt(80, 112));
  assert.equal(app.objects.length, 0);
  const a = ball(-2.2, 3), b = ball(2.2, 3), l = app.createLink(a, b);
  assert.ok(app.eraseAt(...screen(l.curve.getPoint(0.5))));
  assert.equal(app.links.length, 0);
  assert.equal(app.objects.length, 2);
  assert.ok(app.eraseAt(...screen(a.root.position)));
  assert.deepEqual(app.objects, [b]);
  assert.equal(app.eraseAt(200, 20), false);
  assert.deepEqual(app.objects, [b]);
});

test('the size set with the handles is saved', () => {
  const o = ball(0);
  o.root.scale.set(2, 1, 3);
  app.persist.loadSessionData(JSON.parse(JSON.stringify(app.persist.serializeSession())));
  assert.deepEqual(app.objects[0].root.scale.toArray(), [2, 1, 3]);
  app.persist.loadSessionData({ v: 2, objects: [{ id: 1, type: 'shape', label: 'sphere', color: '#fff', pos: [0, 1, 0], scale: 2 }] });
  assert.deepEqual(app.objects[0].root.scale.toArray(), [2, 2, 2]);
});

test('opening a board starts a fresh history, and history does not grow forever', async () => {
  ball(0);
  await app.persist.loadSessionData({ v: 2, objects: [{ id: 1, type: 'shape', label: 'sphere', color: '#fff', pos: [0, 1, 0] }] });
  assert.equal(undo(), null);
  for (let i = 0; i < 130; i++) ball(0);
  assert.equal(app.undoStack.length, 100);
});

test('a picture\'s file is let go only when it can no longer come back', () => {
  const real = URL.revokeObjectURL, gone = [];
  URL.revokeObjectURL = u => gone.push(u);
  const o = ball(0); o._blobUrl = 'blob:x';
  app.removeObj(o); assert.deepEqual(gone, []);
  undo(); assert.deepEqual(gone, []);
  app.removeObj(o); app.clearHistory(); assert.ok(gone.includes('blob:x'));
  URL.revokeObjectURL = real;
});
