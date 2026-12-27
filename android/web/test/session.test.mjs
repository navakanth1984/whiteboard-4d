// Saving and reloading a board must bring back what the user made, where they put it.
import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const here = path.dirname(fileURLToPath(import.meta.url));
let app;

const ctx2d = new Proxy({}, {
  get: (t, k) => k in t ? t[k] : k === 'measureText' ? () => ({ width: 10 })
    : /Gradient$/.test(String(k)) ? () => ({ addColorStop() {} }) : () => {},
  set: (t, k, v) => { t[k] = v; return true; }
});
const element = () => ({
  style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {} },
  getContext: () => ctx2d, addEventListener() {}, appendChild() {}, setAttribute() {}
});

before(async () => {
  globalThis.window = globalThis;
  Object.assign(globalThis, { innerWidth: 400, innerHeight: 800 });
  globalThis.document = { getElementById: () => null, createElement: element, createElementNS: element,
    querySelectorAll: () => [], body: element(), addEventListener() {} };
  const outfile = path.join(here, '../node_modules/.cache/session-test.mjs');
  await build({
    entryPoints: [path.join(here, 'entry.mjs')], outfile, bundle: true, format: 'esm', platform: 'browser',
    nodePaths: [path.join(here, '../node_modules')], logLevel: 'error',
    plugins: [{ name: 'stub-scene', setup(b) {
      b.onResolve({ filter: /core\/scene\.js$|^\.\/scene\.js$/ }, () => ({ path: path.join(here, 'scene-stub.mjs') }));
      b.onResolve({ filter: /^@sparkjsdev\/spark$/ }, () => ({ path: 'spark', namespace: 'stub' }));
      b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({
        contents: 'import {Group} from "three";export class SplatMesh extends Group{};export class SparkRenderer extends Group{}',
        resolveDir: here }));
    } }]
  });
  app = await import(pathToFileURL(outfile));
});
beforeEach(() => app.clearAllObjects());

const V = (x, y, z) => new app.THREE.Vector3(x, y, z);
const roundTrip = () => {
  const data = JSON.parse(JSON.stringify(app.persist.serializeSession()));
  app.persist.loadSessionData(data);
  return app.objects;
};
function draw(points) {
  app.strokes.beginStroke(...points[0]);
  points.slice(1).forEach(p => app.strokes.addStrokePoint(...p));
  return app.strokes.endStroke();
}
const boxOf = root => { root.updateMatrixWorld(true); return new app.THREE.Box3().setFromObject(root); };
const near = (a, b, eps = 0.02) => assert.ok(a.distanceTo(b) < eps, `expected ${b.toArray()} but got ${a.toArray()}`);

test('a freehand stroke keeps its shape, brush and colour', () => {
  app.strokes.setBrushStyle('marker');
  app.strokes.setInkColor('#ff0000');
  const o = draw([[100, 300], [160, 340], [220, 300], [280, 360]]);
  o.root.position.set(1, 2, 3);
  const beforeBox = boxOf(o.root);
  // The current brush must not leak into the reloaded stroke.
  app.strokes.setBrushStyle('pencil');
  app.strokes.setInkColor('#00ff00');
  roundTrip(); // twice: the second save must not pick up the current brush
  const [r, ...rest] = roundTrip();
  assert.ok(r, 'the stroke was lost');
  assert.equal(rest.length, 0);
  assert.equal(r.type, 'stroke');
  const mesh = r.root.children[0];
  assert.equal(mesh.material.color.getHexString(), 'ff0000');
  assert.equal(mesh.geometry.parameters.radius, app.strokes.BRUSHES.marker.radius);
  const afterBox = boxOf(r.root);
  near(afterBox.min, beforeBox.min);
  near(afterBox.max, beforeBox.max);
});

test('a board comes back with what was written on it', () => {
  const b = app.addMiniBoard({ styleKey: 'chalkboard', position: V(0, 5, 0) });
  app.scene.updateMatrixWorld(true);
  draw([[170, 390], [190, 400], [210, 390], [230, 400]]);
  assert.equal(b.strokeGroup.children.length, 1, 'test setup: the stroke should land on the board');
  const local = b.strokeGroup.children[0].position.clone();
  const [r] = roundTrip();
  assert.equal(r?.type, 'mini_board');
  assert.equal(r.boardStyle, 'chalkboard');
  assert.equal(r.strokeGroup.children.length, 1);
  near(r.strokeGroup.children[0].position, local);
});

test('objects stay where they were after repeated reloads', () => {
  const surf = { point: V(1, 2, 3), normal: V(0, 1, 0) };
  app.addSticker('🚀', surf);
  app.addSpatialCard('database', surf);
  app.addShape('cube', surf, '#38bdf8');
  app.addBlock(4, 0, 0, '#38bdf8');
  app.addMiniBoard({ styleKey: 'whiteboard', position: V(3, 5, 0) });
  app.create3DCodeCard('return 42;', V(2, 9, 2), { title: 'Mine' });
  app.createFlipDeck([{ title: 'A', body: 'B', bg: '#000000' }], V(0, 7, 1));
  const want = app.objects.map(o => [o.type, o.root.position.clone()]);
  roundTrip(); roundTrip();
  assert.deepEqual(app.objects.map(o => o.type), want.map(w => w[0]));
  app.objects.forEach((o, i) => near(o.root.position, want[i][1], 0.001));
  assert.equal(app.objects[5].cardState.code, 'return 42;');
  assert.equal(app.objects[5].cardState.title, 'Mine');
  assert.equal(app.objects[6].pages[0].title, 'A');
});

test('a text ring is not dropped', () => {
  app.persist.loadSessionData({ v: 2, objects: [{ id: 1, type: 'text-ring', label: 'HELLO', color: '#fff', pos: [0, 1, 0] }] });
  assert.equal(app.objects.length, 1);
});

test('items a session cannot hold are counted, not silently dropped', () => {
  app.addBlock(0, 0, 0, '#38bdf8');
  app.register(new app.THREE.Group(), 'video', 'Video Player', '#fff');
  assert.equal(app.persist.countUnsaved(), 1);
});

test('scale survives for objects whose creator returns its own record', async () => {
  app.createFlipDeck(null, V(0, 7, 1));
  app.objects[0].userScale = 2;
  await app.persist.loadSessionData(JSON.parse(JSON.stringify(app.persist.serializeSession())));
  assert.equal(app.objects[0].userScale, 2);
  assert.equal(app.objects[0].root.scale.x, 2);
});

const twoSeconds = () => { for (let i = 0; i < 120; i++) app.physics.updatePhysics(1 / 60); };

test('drawings and objects stay put, even when they touch', async () => {
  await app.physics.initPhysics();
  for (const y of [60, 100, 140]) draw([[100, y], [160, y + 10], [220, y], [280, y + 10]]);
  const surf = { point: V(0, 5, 0), normal: V(0, 1, 0) };
  app.addShape('sphere', surf, '#38bdf8');
  app.addSpatialCard('gateway', surf);
  const want = app.objects.map(o => [o.root.position.clone(), o.root.quaternion.clone()]);
  assert.equal(want.length, 5);
  twoSeconds();
  app.objects.forEach((o, i) => {
    near(o.root.position, want[i][0], 0.001);
    assert.ok(o.root.quaternion.angleTo(want[i][1]) < 0.001, `${o.type} turned`);
  });
});

test('a loaded object stays where, and how, it was saved', async () => {
  await app.physics.initPhysics();
  await app.persist.loadSessionData({ v: 2, objects: [
    { id: 1, type: 'shape', label: 'sphere', color: '#fff', pos: [1, 8, 2], rot: [0.5, 0, 0.3] }] });
  twoSeconds();
  near(app.objects[0].root.position, V(1, 8, 2), 0.001);
  assert.ok(Math.abs(app.objects[0].root.rotation.x - 0.5) < 0.001, 'the saved rotation was lost');
});

test('a toss moves the tossed object from where it is, and nothing else', async () => {
  await app.physics.initPhysics();
  const [a, b] = [V(20, 5, 0), V(-20, 5, 0)].map(point => app.addShape('sphere', { point, normal: V(0, 1, 0) }, '#fff'));
  a.root.position.set(20, 9, 0);
  const still = b.root.position.clone();
  app.physics.applyImpulse(a.id, { x: 0, y: 0, z: -20 });
  twoSeconds();
  assert.ok(a.root.position.z < -0.5, 'the tossed object did not move');
  assert.ok(Math.abs(a.root.position.y - 9) < 0.01, 'the toss started from an old position');
  near(b.root.position, still, 0.001);
});

const onBoard = [[170, 390], [190, 400], [210, 390], [230, 400]];
const removals = {
  'deleting a board': b => app.removeObj(b),
  'clearing everything': () => app.clearAllObjects(),
  'undoing a board': () => app.undoLast()
};
for (const [name, remove] of Object.entries(removals)) {
  test(`${name} leaves nothing behind that swallows ink`, () => {
    const b = app.addMiniBoard({ styleKey: 'chalkboard', position: V(0, 5, 0) });
    app.scene.updateMatrixWorld(true);
    remove(b);
    draw(onBoard);
    assert.deepEqual(app.objects.map(o => o.type), ['stroke'], 'the ink went onto the removed board');
    assert.equal(app.objects[0].root.parent, app.scene, 'the ink is not on screen');
  });
}

test('a board brought back with redo can be written on again', () => {
  const b = app.addMiniBoard({ styleKey: 'chalkboard', position: V(0, 5, 0) });
  app.undoLast();
  app.redoLast();
  app.scene.updateMatrixWorld(true);
  draw(onBoard);
  assert.equal(b.strokeGroup.children.length, 1);
});

for (const view of ['fps', 'tps']) {
  test(`arrows follow where you look, whichever way you have turned (${view})`, () => {
    const { nav, character, camera, THREE } = app;
    if (!character.avatarRoot) character.initAvatarSystem();
    nav.setPOVMode(view);
    const frames = n => { for (let i = 0; i < n; i++) nav.updateGamerNav(1 / 60); };
    for (const degrees of [0, 45, 90, 180, -90]) {
      nav.resetNavigation();
      window.__currentMode = 'nav';
      nav.handlePointerDown({ button: 0, clientX: 0, clientY: 0 });
      nav.handlePointerMove({ clientX: -THREE.MathUtils.degToRad(degrees) / 0.0035, clientY: 0 });
      nav.handlePointerUp();
      frames(200);
      const you = character.avatarRoot.position;
      const look = camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
      if (view === 'tps') {
        const toYou = you.clone().sub(camera.position).setY(0).normalize();
        assert.ok(toYou.dot(look) > 0.8, `turned ${degrees}: the camera is not behind you`);
      }
      const expected = { KeyW: look, KeyD: new THREE.Vector3(-look.z, 0, look.x) };
      for (const [key, want] of Object.entries(expected)) {
        const from = you.clone();
        nav.keysPressed[key] = true;
        frames(30);
        nav.keysPressed[key] = false;
        frames(200);
        const went = you.clone().sub(from).setY(0).normalize();
        const off = THREE.MathUtils.radToDeg(went.angleTo(want));
        assert.ok(off < 8, `turned ${degrees}: ${key} goes ${off.toFixed(0)} degrees off`);
      }
    }
  });
}
