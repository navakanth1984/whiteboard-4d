// Inserting your own 3D models. rocket.glb was made in Blender for this test.
import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadApp } from './load-app.mjs';

let app, V;
before(async () => { app = await loadApp('model-test'); V = (x, y, z) => new app.THREE.Vector3(x, y, z); });
beforeEach(() => { app.clearAllObjects(); app.clearHistory(); });

const rocket = new Uint8Array(fs.readFileSync(new URL('./rocket.glb', import.meta.url)));
const bytes = s => new TextEncoder().encode(s);
const triangle = 'v 0 0 0\nv 2 0 0\nv 0 1 0\nf 1 2 3\n';
const box = o => { o.root.updateMatrixWorld(true); const b = new app.THREE.Box3(); o.root.children[0].traverse(n => { if (n.isMesh) b.expandByObject(n); }); return b; };

test('a Blender model stands on the spot, scaled to fit, in its own colours', async () => {
  const o = await app.addModel(rocket, 'glb', 'rocket', V(3, 0, -4));
  const b = box(o), s = b.getSize(V(0, 0, 0)), c = b.getCenter(V(0, 0, 0));
  assert.ok(Math.abs(Math.max(s.x, s.y, s.z) - 5) < 0.01, `size ${s.toArray()}`);
  assert.ok(Math.abs(b.min.y) < 0.01, 'it is not standing on the ground');
  assert.ok(Math.abs(c.x - 3) < 0.01 && Math.abs(c.z + 4) < 0.01);
  const colours = new Set(); o.root.traverse(n => { if (n.isMesh && n.material.visible) colours.add(n.material.color.getHexString()); });
  assert.ok(colours.size >= 3, 'the colours were lost');
});

test('.obj and .stl files work too', async () => {
  const obj = await app.addModel(bytes(triangle), 'obj', 'tri', V(0, 0, 0), '#ff0000');
  assert.equal(obj.root.children[0].children[0].children[0].material.color.getHexString(), 'ff0000');
  await app.addModel(bytes('solid a\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 1 0\nendloop\nendfacet\nendsolid a\n'), 'stl', 'print', V(0, 0, 0));
  assert.equal(app.objects.length, 2);
});

test('a model comes back from a saved board as it was, resized and all', async () => {
  const o = await app.addModel(rocket, 'glb', 'rocket', V(3, 0, -4));
  o.root.scale.set(2, 2, 2);
  o.root.rotation.y = 1;
  const want = box(o);
  await app.persist.loadSessionData(JSON.parse(JSON.stringify(app.persist.serializeSession())));
  assert.equal(app.persist.countUnsaved(), 0);
  const [r] = app.objects;
  assert.equal(r.label, 'rocket');
  assert.ok(box(r).min.distanceTo(want.min) < 0.01 && box(r).max.distanceTo(want.max) < 0.01);
  assert.deepEqual(app.fromBase64(app.toBase64(rocket)), rocket);
});

test('a model can be undone, and leaves no surface behind', async () => {
  const o = await app.addModel(rocket, 'glb', 'rocket', V(0, 0, 0));
  app.undoLast();
  assert.equal(app.objects.length, 0);
  assert.ok(!app.placeTargets.includes(o.collider));
  app.redoLast();
  assert.equal(app.objects[0], o);
});

test('a model from a stranger contacts nobody', async () => {
  const real = globalThis.fetch, asked = [];
  globalThis.fetch = async u => { asked.push(String(u?.url || u)); throw new Error('blocked'); };
  const gltf = uri => bytes(JSON.stringify({ asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], images: [{ uri }], buffers: [{ uri: 'http://example.com/x.bin', byteLength: 36 }] }));
  await assert.rejects(app.addModel(gltf('http://example.com/a.png'), 'gltf', 'x', V(0, 0, 0)), /one \.glb file/);
  // The same trick inside a .glb, where it is not refused up front.
  const j = bytes(JSON.stringify({ asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }], accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' }], bufferViews: [{ buffer: 0, byteLength: 36 }], buffers: [{ uri: 'http://example.com/x.bin', byteLength: 36 }] }).padEnd(600));
  const glb = new Uint8Array(20 + j.length), v = new DataView(glb.buffer);
  v.setUint32(0, 0x46546C67, true); v.setUint32(4, 2, true); v.setUint32(8, glb.length, true); v.setUint32(12, j.length, true); v.setUint32(16, 0x4E4F534A, true); glb.set(j, 20);
  await assert.rejects(app.addModel(glb, 'glb', 'x', V(0, 0, 0)));
  globalThis.fetch = real;
  assert.deepEqual(asked.filter(u => /^https?:/.test(u)), []);
  assert.equal(app.objects.length, 0);
});

for (const [what, data, type, message] of [
  ['another kind of file', triangle, 'blend', /Blender can export \.glb/], ['a damaged file', 'nonsense', 'glb', /could not be read/],
  ['an empty model', '# nothing\n', 'obj', /nothing to show/]
]) {
  test(`${what}: explains the problem and adds nothing`, async () => {
    await assert.rejects(app.addModel(bytes(data), type, 'x', V(0, 0, 0)), message);
    assert.equal(app.objects.length, 0);
  });
}

test('too big or too detailed is refused', async () => {
  await assert.rejects(app.addModel(new Uint8Array(10 * 1024 * 1024 + 1), 'glb', 'x', V(0, 0, 0)), /under 10 MB/);
  const stl = new Uint8Array(84 + 50 * 200000); // 200,000 triangles is fine
  new DataView(stl.buffer).setUint32(80, 200000, true);
  for (let i = 0; i < 200000; i++) new DataView(stl.buffer).setFloat32(84 + 50 * i + 24, i % 7, true);
  assert.ok(await app.addModel(stl, 'stl', 'big', V(0, 0, 0)));
});

test('a damaged model does not stop the rest of a board from opening', async () => {
  await app.addModel(rocket, 'glb', 'rocket', V(0, 0, 0));
  const data = JSON.parse(JSON.stringify(app.persist.serializeSession()));
  data.objects.unshift({ ...data.objects[0], id: 77, file: { type: 'glb', data: 'AAAA' } });
  await app.persist.loadSessionData(data);
  assert.equal(app.objects.length, 1);
});
