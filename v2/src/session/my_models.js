// v2/src/session/my_models.js — Objects the user has kept, to place again on any board.
import * as THREE from 'three';
import { store } from './db.js';
import { recordOf } from './persist.js';
import { getSceneState } from '../core/scene.js';

const KEYS = () => IDBKeyRange.bound('model:', 'model:\uffff');
const SIZE = 128;

export async function listModels() {
  const all = await store('readonly', s => s.getAll(KEYS()));
  return all.map(text => JSON.parse(text)).sort((a, b) => a.id - b.id);
}

export async function keepModel(o) {
  const last = (await listModels()).at(-1);
  const id = (last?.id || 0) + 1;
  const kept = { id, name: `My model ${id}`, picture: pictureOf(o), rec: recordOf(o) };
  // The label of a shape says which shape it is, so only a group can take the new name.
  if (kept.rec.type === 'group') kept.rec.label = kept.name;
  await store('readwrite', s => s.put(JSON.stringify(kept), `model:${String(id).padStart(6, '0')}`));
  return kept;
}

export const dropModel = id => store('readwrite', s => s.delete(`model:${String(id).padStart(6, '0')}`));

/** A small picture of an object on its own, or null if it can't be drawn. */
function pictureOf(o) {
  const { renderer } = getSceneState();
  const target = new THREE.WebGLRenderTarget(SIZE, SIZE);
  const before = renderer.getRenderTarget();
  try {
    const stage = new THREE.Scene(), copy = o.root.clone(true);
    stage.background = new THREE.Color(0x0b1220);
    copy.position.set(0, 0, 0);
    stage.add(copy, new THREE.HemisphereLight(0xffffff, 0x334155, 2.5));
    const sun = new THREE.DirectionalLight(0xffffff, 2.5);
    sun.position.set(2, 4, 3);
    stage.add(sun);
    const ball = new THREE.Box3().setFromObject(copy).getBoundingSphere(new THREE.Sphere());
    const camera = new THREE.PerspectiveCamera(35, 1, 0.01, 1000);
    camera.position.set(0.5, 0.45, 1).normalize().multiplyScalar(ball.radius * 3.5).add(ball.center);
    camera.lookAt(ball.center);
    renderer.setRenderTarget(target);
    renderer.render(stage, camera);
    const raw = new Uint8Array(SIZE * SIZE * 4);
    renderer.readRenderTargetPixels(target, 0, 0, SIZE, SIZE, raw);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    const ctx = canvas.getContext('2d'), image = ctx.createImageData(SIZE, SIZE);
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      const from = ((SIZE - 1 - y) * SIZE + x) * 4, to = (y * SIZE + x) * 4; // read bottom row first
      for (let c = 0; c < 3; c++) image.data[to + c] = 255 * (raw[from + c] / 255) ** (1 / 2.2); // off-screen pictures come out in linear light
      image.data[to + 3] = 255;
    }
    ctx.putImageData(image, 0, 0);
    return canvas.toDataURL('image/webp', 0.8);
  } catch (e) {
    console.warn('No picture for this model:', e);
    return null;
  } finally {
    renderer.setRenderTarget(before);
    target.dispose();
  }
}
