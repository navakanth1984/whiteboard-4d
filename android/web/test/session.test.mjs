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
