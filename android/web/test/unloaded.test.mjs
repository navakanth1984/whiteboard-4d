// Something that can't be loaded today must still be in the board when it is saved again.
import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from './load-app.mjs';

let app, brokenPictures;
before(async () => {
  app = await loadApp('unloaded-test');
  // Stands in for the browser's picture loading.
  app.THREE.TextureLoader.prototype.load = function (url, done, _, failed) {
    queueMicrotask(() => brokenPictures ? failed?.(new Error('no picture')) : done(Object.assign(new app.THREE.Texture(), { image: { width: 4, height: 3 } })));
  };
});
beforeEach(() => { brokenPictures = false; app.deselectObject(); app.clearAllObjects(); app.clearHistory(); });

const copyOf = x => JSON.parse(JSON.stringify(x));
const save = () => copyOf(app.persist.serializeSession());
const soon = p => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('loading never finished')), 1500))]);
const load = data => soon(app.persist.loadSessionData(copyOf(data)));
const quietly = async run => { const { error, warn } = console; console.error = console.warn = () => {}; try { return await run(); } finally { Object.assign(console, { error, warn }); } };

const block = (id, x) => ({ id, type: 'block', label: 'Block', color: '#ff0000', pos: [x, 0.5, 0], rot: [0, 0, 0], scale: [1, 1, 1] });
const badModel = (id, label = 'chair') => ({ id, type: 'model', label, color: '#fff', pos: [1, 2, 3], rot: [0, 0, 0], scale: [2, 2, 2], file: { type: 'glb', data: 'AAAA' } });
const picture = id => ({ id, type: 'image', label: 'Image Panel', color: '#fff', pos: [0, 3, 0], src: 'data:image/png;base64,AAAA' });
const group = (id, ...parts) => ({ id, type: 'group', label: 'My model 1', color: '#fff', pos: [4, 1, 0], rot: [0, 0, 0], scale: [1, 1, 1], parts });
const board = (objects, links = []) => ({ v: 2, objects, links });
const without = ({ id, ...rest }) => rest;
const labels = data => data.objects.map(o => o.label).sort();

test('a group with a part that fails is kept whole in the saved board, and not shown with a hole in it', async () => {
  const g = group(7, block(1, 0), badModel(2), block(3, 1));
  await quietly(() => load(board([g, block(8, 5)])));
  assert.deepEqual(app.objects.map(o => o.type), ['block']);
  const saved = save().objects.filter(o => o.type === 'group').map(without);
  assert.deepEqual(saved, [without(g)]);
});

test('a single object that fails is kept too, however often the board is reloaded', async () => {
  let data = board([badModel(1), { id: 2, type: 'from-the-future', label: 'new thing', pos: [0, 0, 0] }, block(3, 0)]);
  for (let i = 0; i < 3; i++) { await quietly(() => load(data)); data = save(); }
  assert.deepEqual(labels(data), ['Block', 'chair', 'new thing']);
  assert.equal(new Set(data.objects.map(o => o.id)).size, 3, 'two objects share a number');
});

test('it comes back, with its links, once it can be loaded', async () => {
  brokenPictures = true;
  await quietly(() => load(board([picture(1), block(2, 0)], [{ a: 1, b: 2, ink: '#00ff00' }])));
  assert.deepEqual([app.objects.length, app.links.length], [1, 0]);
  const data = save();
  brokenPictures = false;
  await load(data);
  assert.deepEqual(app.objects.map(o => o.type).sort(), ['block', 'image']);
  assert.equal(app.links.length, 1);
  assert.equal(save().objects.length, 2);
});

test('an object that breaks while it is made stops nothing, and leaves no half-made one', async () => {
  const half = { id: 1, type: 'mini_board', label: 'Whiteboard', color: '#fff', boardStyle: 'whiteboard', pos: [0, 4, 0], strokes: [null] };
  await quietly(() => load(board([half, block(2, 0)])));
  assert.deepEqual(app.objects.map(o => o.type), ['block']);
  assert.deepEqual(labels(save()), ['Block', 'Whiteboard']);
});

test('saving while pictures are still loading misses nothing', async () => {
  const loading = load(board([picture(1), block(2, 0)], [{ a: 1, b: 2 }]));
  const early = save();
  assert.deepEqual([early.objects.length, early.links.length], [2, 1]);
  await loading;
  assert.deepEqual([save().objects.length, save().links.length], [2, 1]);
});

test('Clear All also clears what could not be loaded, and Undo brings it back', async () => {
  await quietly(() => load(board([badModel(1), block(2, 0)])));
  app.clearAllObjects();
  assert.equal(save().objects.length, 0);
  app.undoLast();
  assert.deepEqual(labels(save()), ['Block', 'chair']);
  app.redoLast();
  assert.equal(save().objects.length, 0);
});

test('opening another board does not carry it over', async () => {
  await quietly(() => load(board([badModel(1)])));
  await load(board([block(2, 0)]));
  assert.deepEqual(labels(save()), ['Block']);
});

test('a kept link goes when the object it was tied to is deleted', async () => {
  await quietly(() => load(board([badModel(1), block(2, 0)], [{ a: 1, b: 2 }])));
  assert.equal(save().links.length, 1);
  app.removeObj(app.objects[0]);
  assert.deepEqual([save().objects.length, save().links.length], [1, 0]);
});

test('a saved model with a broken part places nothing rather than half of it', async () => {
  const before = app.undoStack.length;
  const o = await quietly(() => soon(app.persist.placeRecord(group(1, block(1, 0), badModel(2)), { point: new app.THREE.Vector3(), normal: new app.THREE.Vector3(0, 1, 0) })));
  assert.equal(o, null);
  assert.deepEqual([app.objects.length, app.undoStack.length], [0, before]);
});

test('objects that share a number, or have none, are all loaded and kept', async () => {
  const { id, ...bare } = block(1, 6);
  await quietly(() => load(board([block(1, 0), block(1, 2), bare, badModel(1), badModel(1, 'table')])));
  assert.equal(app.objects.length, 3);
  assert.deepEqual(labels(save()), ['Block', 'Block', 'Block', 'chair', 'table']);
});
