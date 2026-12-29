// v2/src/objects/model3d.js — Your own 3D models on the board, from .glb, .gltf, .obj or .stl files.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { register, objects } from '../core/history.js';
import { placeTargets } from '../core/scene.js';
import { sharp } from '../core/textures.js';
import { detectDeviceTier } from '../core/device_tier.js';

const SIZE = 5; // the longest side, so a model in millimetres and one in metres both fit
export const MOST_BYTES = 10 * 1024 * 1024;
const MOST_TRIANGLES = { mobile: 500_000, desktop: 2_000_000 };

// A model may name pictures on the internet. Only what is inside the file is used, so
// opening one from a stranger contacts nobody.
const manager = new THREE.LoadingManager();
manager.setURLModifier(url => (/^(blob|data):/.test(url) ? url : 'data:,'));

const toText = bytes => new TextDecoder().decode(bytes);

async function read(bytes, type, ink) {
  if (type === 'glb' || type === 'gltf') {
    if (type === 'gltf' && /"uri"\s*:\s*"(?!data:)/.test(toText(bytes))) {
      throw new Error('This .gltf needs other files beside it. Export it as one .glb file instead.');
    }
    const { scene, animations } = await new GLTFLoader(manager).parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
    return { model: scene, animations };
  }
  const plain = () => new THREE.MeshStandardMaterial({ color: ink, roughness: 0.6, metalness: 0.1 });
  if (type === 'obj') {
    const model = new OBJLoader(manager).parse(toText(bytes));
    model.traverse(n => { if (n.isMesh) n.material = plain(); }); // its colours live in a separate .mtl file
    return { model, animations: [] };
  }
  const geometry = new STLLoader(manager).parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  geometry.rotateX(-Math.PI / 2); // 3D-printing files have z pointing up
  return { model: new THREE.Mesh(geometry, plain()), animations: [] };
}

function countTriangles(model) {
  let n = 0;
  model.traverse(({ isMesh, geometry }) => { if (isMesh) n += (geometry.index?.count ?? geometry.attributes.position?.count ?? 0) / 3; });
  return Math.round(n);
}

/** Puts a model on the board. Rejects with a message for the user. */
export async function addModel(bytes, type, label, position, ink = '#94a3b8') {
  if (!['glb', 'gltf', 'obj', 'stl'].includes(type)) throw new Error('Use a .glb, .gltf, .obj or .stl file. Blender can export .glb.');
  if (bytes.length > MOST_BYTES) throw new Error('This model is too big. Use a file under 10 MB.');
  let made;
  try {
    made = await read(bytes, type, ink);
  } catch (err) {
    if (/needs other files/.test(err.message)) throw err;
    if (/DRACO|meshopt|KTX2/i.test(err.message)) throw new Error('This model is compressed. Export it again with compression turned off.');
    throw new Error('This 3D model could not be read.');
  }
  const { model, animations } = made;
  const triangles = countTriangles(model), most = MOST_TRIANGLES[detectDeviceTier()];
  if (!triangles) throw new Error('There is nothing to show in this 3D model.');
  if (triangles > most) throw new Error(`This model is too detailed: ${triangles.toLocaleString('en')} triangles. The most is ${most.toLocaleString('en')}.`);

  // Same size for every model, standing on its base.
  const box = new THREE.Box3().setFromObject(model), size = box.getSize(new THREE.Vector3());
  const scale = SIZE / (Math.max(size.x, size.y, size.z) || 1);
  const middle = box.getCenter(new THREE.Vector3());
  const stand = new THREE.Group();
  stand.scale.setScalar(scale);
  stand.position.set(-middle.x * scale, -box.min.y * scale, -middle.z * scale);
  stand.add(model);
  model.traverse(n => {
    if (!n.isMesh) return;
    n.castShadow = n.receiveShadow = true;
    [n.material].flat().forEach(m => Object.values(m).forEach(v => { if (v?.isTexture) sharp(v); }));
  });

  const root = new THREE.Group();
  root.position.copy(position);
  root.add(stand);
  // Tapping a simple box is quicker than testing every triangle, and works for thin shapes.
  const s = size.multiplyScalar(scale);
  const body = new THREE.Mesh(new THREE.BoxGeometry(Math.max(s.x, 0.2), Math.max(s.y, 0.2), Math.max(s.z, 0.2)), new THREE.MeshBasicMaterial({ visible: false }));
  body.position.y = s.y / 2;
  root.add(body);

  const o = register(root, 'model', label, ink);
  o.collider = body;
  o.file = { type, bytes };
  placeTargets.push(body);
  if (animations.length) {
    o.mixer = new THREE.AnimationMixer(model);
    o.mixer.clipAction(animations[0]).play();
  }
  return o;
}

export function tickModels(dt) {
  const tick = o => { o.mixer?.update(dt); o.parts?.forEach(tick); };
  objects.forEach(tick);
}

export const typeOf = name => (name.split('.').pop() || '').toLowerCase();

/** Bytes as text and back, for saving in a session file. */
export function toBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export const fromBase64 = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));
