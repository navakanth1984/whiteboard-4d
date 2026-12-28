// The Earth globe, and the board that carries a small one.
import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from './load-app.mjs';

let app, V, answer, asked;
const quake = (lon, lat, mag = 4) => ({ geometry: { coordinates: [lon, lat, 10] }, properties: { mag } });
before(async () => { app = await loadApp('globe-test'); V = (x, y, z) => new app.THREE.Vector3(x, y, z); });
beforeEach(() => {
  app.clearAllObjects(); app.clearHistory();
  asked = 0;
  answer = async () => ({ ok: true, json: async () => ({ features: [quake(0, 0), quake(90, 0)] }) });
  globalThis.fetch = (...a) => { asked++; return answer(...a); };
});
const add = () => app.globe.addTelemetryGlobe(V(1, 3.6, -9), '#ff8800');
const spires = o => o.turning.children.filter(m => m.geometry?.type === 'ConeGeometry');
const reload = () => app.persist.loadSessionData(JSON.parse(JSON.stringify(app.persist.serializeSession())));
const quietly = async run => { const { warn } = console; console.warn = () => {}; try { return await run(); } finally { console.warn = warn; } };

test('places are where they are on Earth', () => {
  const near = (v, w) => assert.ok(v.distanceTo(V(...w)) < 1e-9, `${v.toArray()} is not ${w}`);
  near(app.globe.placeOnGlobe(90, 0, 2), [0, 2, 0]);
  near(app.globe.placeOnGlobe(0, 0, 2), [2, 0, 0]);
  near(app.globe.placeOnGlobe(0, 90, 2), [0, 0, -2]); // seen from longitude 0, east is to the right
});

test('earthquakes stand on the ground at their place, and turn with the Earth', async () => {
  const o = add();
  assert.equal(await o.quakes, 2);
  const [a] = spires(o), foot = a.position.clone().addScaledVector(V(1, 0, 0), -a.geometry.parameters.height / 2);
  assert.ok(Math.abs(foot.x - app.globe.GLOBE_RADIUS * 1.01) < 1e-9 && Math.abs(foot.y) < 1e-9, `the foot is at ${foot.toArray()}`);
  const seen = () => { o.root.updateMatrixWorld(true); return a.getWorldPosition(V(0, 0, 0)); };
  const was = seen();
  app.globe.tickGlobes(1);
  assert.ok(seen().distanceTo(was) > 0.3, 'the marks did not turn');
  assert.ok(Math.abs(seen().y - was.y) < 1e-9, 'the Earth tumbled');
});

test('no connection, an error page or broken data leaves a globe without earthquakes', async () => {
  const bad = [
    async () => { throw new Error('offline'); },
    async () => ({ ok: false, status: 503, json: async () => ({ features: [quake(0, 0)] }) }),
    async () => ({ ok: true, json: async () => ({ features: [{}, { geometry: null }, { geometry: { coordinates: ['x', 1] } }] }) }),
    async () => ({ ok: true, json: async () => ({}) })
  ];
  for (const reply of bad) {
    answer = reply;
    const o = add();
    assert.equal(await quietly(() => o.quakes), 0);
    assert.equal(spires(o).length, 0);
  }
  assert.equal(app.objects.length, bad.length);
});

test('a busy day is cut to the newest 35', async () => {
  answer = async () => ({ ok: true, json: async () => ({ features: Array.from({ length: 200 }, (_, i) => quake(i % 180, 10)) }) });
  assert.equal(await add().quakes, 35);
});

test('a moved globe is saved and comes back, with new earthquakes', async () => {
  const o = add();
  o.root.position.set(4, 5, -6); o.root.scale.setScalar(1.5);
  assert.equal(app.persist.countUnsaved(), 0);
  await reload();
  const [back] = app.objects;
  assert.notEqual(back, o);
  assert.deepEqual([back.type, back.label, back.color], ['globe', 'Earth Globe', '#ff8800']);
  assert.deepEqual(back.root.position.toArray(), [4, 5, -6]);
  assert.deepEqual(back.root.scale.toArray(), [1.5, 1.5, 1.5]);
  assert.equal(asked, 2);
});

test('adding a globe is one step to undo', () => {
  const o = add();
  app.undoLast();
  assert.equal(app.objects.length, 0);
  app.redoLast();
  assert.deepEqual(app.objects, [o]);
});

test('the Earth board turns its globe, and keeps its style and ink when saved', async () => {
  const b = app.addMiniBoard({ styleKey: 'holodeck_earth', position: V(0, 4, -5) });
  app.globe.tickGlobes(1);
  assert.ok(b.turning.rotation.y > 0.1, 'its globe did not turn');
  await reload();
  assert.equal(app.objects[0].boardStyle, 'holodeck_earth');
  assert.ok(app.objects[0].turning && app.placeTargets.includes(app.objects[0].collider), 'it lost its globe or can not be drawn on');
  assert.equal(app.addMiniBoard({ styleKey: 'whiteboard' }).turning, null);
});
