// v2/src/nav/build_tools.js — Building with the selected object: copy, colour, mirror, snap, group, save.
import * as THREE from 'three';
import { getSceneState } from '../core/scene.js';
import { placeOf, record, recordMove } from '../core/history.js';
import { copyObject, canCopy } from '../session/persist.js';
import { playHapticSynth } from '../audio/haptics.js';
import { selectedObject, selectObject, settle, snapOn, setSnap, transformControl } from './transform.js';
import { groupObjects, ungroup } from '../objects/group.js';
import { keepModel } from '../session/my_models.js';

export { setSnap };

/** The world axis that runs left to right as you look at the board now. */
function sideways() {
  const { camera } = getSceneState();
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
  return Math.abs(right.x) >= Math.abs(right.z)
    ? { axis: 'x', way: Math.sign(right.x) || 1 }
    : { axis: 'z', way: Math.sign(right.z) };
}

/** Puts a copy beside an object and selects it. */
export async function duplicateSelected(o) {
  const { axis, way } = sideways();
  const width = new THREE.Box3().setFromObject(o.root).getSize(new THREE.Vector3())[axis];
  const offset = new THREE.Vector3();
  // Whole half-steps, so copies of things on the grid stay on it.
  offset[axis] = way * Math.max(1, Math.ceil(width * 2 - 0.01) / 2);
  const copy = await copyObject(o, offset);
  if (!copy) return null;
  settle(copy);
  selectObject(copy);
  return copy;
}

// The kinds whose own colour is on their surface. The rest are pictures, or use it only for a border.
const COLOURED = ['shape', 'block', 'stroke', 'text', 'text-cursive', 'text-ring'];
const inkOf = o => o.root.children.find(c => c.userData.stroke)?.userData.stroke;
function tinted(o) {
  if (!COLOURED.includes(o.type)) return [];
  const now = new THREE.Color(inkOf(o)?.color || o.color), found = new Set();
  o.root.traverse(m => [m.material].flat().forEach(mat => { if (mat?.color?.equals(now)) found.add(mat); }));
  return [...found];
}

/** Returns false if this object has no colour to change. */
export function recolour(o, hex) {
  const mats = tinted(o), ink = inkOf(o);
  if (!mats.length) return false;
  const old = { hex: ink?.color || o.color, looks: mats.map(m => [m.color.clone(), m.emissive?.clone()]) };
  const from = new THREE.Color(old.hex), to = new THREE.Color(hex);
  const name = c => { if (ink) ink.color = c; else o.color = c; };
  const redo = () => {
    name(hex);
    mats.forEach((m, i) => {
      m.color.copy(to);
      // The glow is the colour, dimmed: keep it as dim as it was.
      const glow = old.looks[i][1], most = Math.max(from.r, from.g, from.b);
      if (glow && most) m.emissive.copy(to).multiplyScalar(Math.max(glow.r, glow.g, glow.b) / most);
    });
  };
  const undo = () => {
    name(old.hex);
    mats.forEach((m, i) => { m.color.copy(old.looks[i][0]); if (old.looks[i][1]) m.emissive.copy(old.looks[i][1]); });
  };
  redo();
  record({ undo, redo });
  return true;
}

/** Flips an object left to right, as seen from where you are. */
export function mirror(o) {
  const from = placeOf(o), { axis } = sideways(), { quaternion: q, scale } = o.root;
  scale[axis] *= -1;
  // The turn is mirrored as well, or a tilted part would still lean the same way.
  if (axis === 'x') q.set(q.x, -q.y, -q.z, q.w); else q.set(-q.x, -q.y, q.z, q.w);
  settle(o);
  recordMove(o, from, settle);
}

// ── Group: tap the parts, then Done ──
// Not boards, videos and cards: you write on them, play them, or they turn to face you.
const PARTS = ['shape', 'block', 'stroke', 'text', 'text-cursive', 'text-ring', 'sticker', 'image', 'model', 'group'];
export const canGroup = o => PARTS.includes(o.type) && canCopy(o);

let picking = null; // object -> the frame drawn round it, while parts are being picked
export const isPicking = () => !!picking;

function removeFrame(frame) {
  getSceneState().scene.remove(frame);
  frame.geometry.dispose();
  frame.material.dispose();
}

export function togglePart(o) {
  if (!canGroup(o)) return;
  const frame = picking.get(o);
  if (frame) {
    removeFrame(frame);
    picking.delete(o);
  } else {
    const box = new THREE.BoxHelper(o.root, 0xfbbf24);
    getSceneState().scene.add(box);
    picking.set(o, box);
  }
  updateBuildButtons(selectedObject);
}

function startPicking(o) {
  picking = new Map();
  transformControl?.detach(); // its arrows would catch the taps
  togglePart(o);
}

export function stopPicking() {
  const picked = picking || new Map();
  picking = null;
  picked.forEach(removeFrame);
  return [...picked.keys()];
}

function group(o) {
  if (!picking) {
    if (o.type === 'group') selectObject(ungroup(o)[0]);
    else startPicking(o);
    return;
  }
  const parts = stopPicking();
  selectObject(parts.length > 1 ? groupObjects(parts) : o);
}

async function keep(o) {
  let said;
  try { said = `Saved as ${(await keepModel(o)).name}`; } catch (e) { console.error('Could not save the model:', e); said = 'Could not save it'; }
  const label = button('obj-dock-label');
  if (label && selectedObject === o) label.textContent = said;
}

const button = id => document.getElementById(id);

/** Greys out the tools that can't do anything to this object. */
export function updateBuildButtons(o) {
  const set = (id, on) => { const b = button(id); if (b) b.disabled = !on; };
  if (!o) stopPicking(); // the toolbar was closed, or a part has gone
  const name = button('btn-obj-group')?.lastElementChild;
  if (name) name.textContent = picking ? 'Done' : o?.type === 'group' ? 'Ungroup' : 'Group';
  button('btn-obj-group')?.classList.toggle('active', !!picking);
  if (picking) {
    ['btn-gizmo-move', 'btn-gizmo-rotate', 'btn-gizmo-scale', 'btn-gizmo-delete', 'btn-obj-copy', 'btn-obj-colour', 'btn-obj-mirror', 'btn-obj-snap', 'btn-obj-keep'].forEach(id => set(id, false));
    set('btn-obj-group', true);
    const label = button('obj-dock-label');
    if (label) label.textContent = `Tap the parts, then Done (${picking.size})`;
    return;
  }
  ['btn-gizmo-move', 'btn-gizmo-rotate', 'btn-gizmo-scale', 'btn-gizmo-delete'].forEach(id => set(id, true));
  set('btn-obj-group', o && canGroup(o));
  set('btn-obj-keep', o && canGroup(o));
  set('btn-obj-copy', o && canCopy(o));
  set('btn-obj-colour', o && tinted(o).length > 0);
  set('btn-obj-mirror', o && o.type !== 'sticker'); // a sticker always faces you, so it looks the same
  const snap = button('btn-obj-snap');
  snap?.classList.toggle('active', snapOn);
  snap?.setAttribute('aria-pressed', String(snapOn));
}

export function initBuildTools() {
  const on = (id, run) => button(id)?.addEventListener('click', () => {
    if (!selectedObject) return;
    run(selectedObject);
    playHapticSynth('pop');
  });
  on('btn-obj-copy', duplicateSelected);
  on('btn-obj-colour', o => recolour(o, button('pick-ink')?.value || '#00ccff'));
  on('btn-obj-mirror', mirror);
  on('btn-obj-snap', () => setSnap(!snapOn));
  on('btn-obj-group', group);
  on('btn-obj-keep', keep);
}
