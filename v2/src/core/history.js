import * as THREE from 'three';
import { scene, placeTargets } from './scene.js';
import { recordTimelineEvent } from '../temporal/history4d.js';
import { registerPhysicsBody } from '../physics/rapier_engine.js';

export let idCtr = 0;
export const objects = [];
export const links = [];
export const undoStack = [];
export const redoStack = [];

// Session / 4D State flags
export let fourDOn = false;
export let curOrbitPattern = 'circle';
export let curOrbitRadius = 2.5;
export let moveTarget = null;

export function setFourDState(on, pattern = 'circle', radius = 2.5) {
  fourDOn = on;
  curOrbitPattern = pattern;
  curOrbitRadius = radius;
}

export function setMoveTarget(target) {
  moveTarget = target;
}

export function register(rootOrObj, type, label, color, opts = {}) {
  const id = idCtr++;
  let root = rootOrObj;
  let customOpts = opts;

  if (rootOrObj && rootOrObj.root) {
    root = rootOrObj.root;
    type = rootOrObj.type || type;
    label = rootOrObj.label || label;
    color = rootOrObj.color || color;
    customOpts = { ...rootOrObj, ...opts };
  }

  const basePos = (root && root.position) ? root.position.clone() : new THREE.Vector3();

  const o = {
    id,
    root,
    type,
    label,
    color,
    fourD: fourDOn,
    wPhase: Math.random() * Math.PI * 2,
    basePos,
    orbitPattern: curOrbitPattern,
    orbitRadius: curOrbitRadius,
    orbitSpeed: 0.38,
    ...customOpts
  };

  objects.push(o);
  if (scene) {
    scene.add(root);
  }
  o.parts?.flatMap(collidersOf).forEach(c => placeTargets.push(c));
  record({ undo: () => detach(o), redo: () => attach([o]), drop: () => release(o), made: o });

  recordTimelineEvent('create', o);
  registerPhysicsBody(o);

  updateUndoRedoBtns();
  if (window.compassViewport && typeof window.compassViewport.markDirty === 'function') {
    window.compassViewport.markDirty();
  }

  return o;
}

export function updateUndoRedoBtns() {
  const u = document.getElementById('btn-undo');
  const r = document.getElementById('btn-redo');
  const empty = undoStack.length === 0;
  const noRedo = redoStack.length === 0;

  if (u) {
    u.disabled = empty;
    u.style.opacity = empty ? '0.35' : '1';
  }
  if (r) {
    r.disabled = noRedo;
    r.style.opacity = noRedo ? '0.35' : '1';
  }
}

// ── Undo and redo: each step knows how to reverse and repeat itself ──
const MOST_STEPS = 100;
let paused = 0;

/** Remembers a step that has just been done. `drop` runs when it can no longer be undone. */
export function record(step) {
  if (paused) return;
  redoStack.splice(0).forEach(forget);
  undoStack.push(step);
  if (undoStack.length > MOST_STEPS) forget(undoStack.shift());
  updateUndoRedoBtns();
}
const forget = step => step.drop?.();

/** Runs something without adding a step for it. Only for work that is finished when it returns. */
export function quietly(run) {
  paused++;
  try { return run(); } finally { paused--; }
}
/** For an object that was only made to become part of another: making it is not a step of its own. */
export function forgetMaking(o) {
  const i = undoStack.findIndex(s => s.made === o);
  if (i > -1) undoStack.splice(i, 1);
  updateUndoRedoBtns();
}

/** Loading a board is not something to undo one object at a time. */
export function clearHistory() {
  undoStack.splice(0).forEach(forget);
  redoStack.splice(0).forEach(forget);
  updateUndoRedoBtns();
}

function step(from, to, way) {
  const s = from.pop();
  if (!s) return null;
  if (typeof window !== 'undefined') window.__deselectObject?.();
  paused++;
  try { s[way](); } finally { paused--; }
  to.push(s);
  updateUndoRedoBtns();
  window.compassViewport?.markDirty?.();
  return s;
}
export const undoLast = () => step(undoStack, redoStack, 'undo');
export const redoLast = () => step(redoStack, undoStack, 'redo');

const partsOf = link => [link.line, link.arrowHead, ...(link.particles || [])].filter(Boolean);

export function detachLink(link) {
  const i = links.indexOf(link);
  if (i > -1) links.splice(i, 1);
  partsOf(link).forEach(p => scene?.remove(p));
}
export function attachLink(link) {
  if (!links.includes(link)) links.push(link);
  partsOf(link).forEach(p => scene?.add(p));
}

// A group is built on, and hidden or shown, with all its parts.
const collidersOf = o => [o.collider, ...(o.parts || []).flatMap(collidersOf)].filter(Boolean);

function detach(o) {
  if (typeof window !== 'undefined' && window.__selectedObject === o) window.__deselectObject?.();
  scene?.remove(o.root);
  const i = objects.indexOf(o);
  if (i > -1) objects.splice(i, 1);
  collidersOf(o).forEach(c => { const ci = placeTargets.indexOf(c); if (ci > -1) placeTargets.splice(ci, 1); });
  o.video?.pause?.();
  try { o.sound?.pause?.(); } catch (e) {}
  o.cutLinks = links.filter(l => l.a === o.id || l.b === o.id);
  o.cutLinks.forEach(detachLink);
  if (moveTarget === o) moveTarget = null;
}

function attach(list) {
  list.filter(o => !objects.includes(o)).forEach(o => {
    scene?.add(o.root);
    o.root.visible = true;
    objects.push(o);
    collidersOf(o).forEach(c => { if (!placeTargets.includes(c)) placeTargets.push(c); });
    o.video?.play?.()?.catch?.(() => {});
    try { o.sound?.play?.(); } catch (e) {}
  });
  // Links last, once both ends are back on the board.
  list.flatMap(o => o.cutLinks || []).filter(l => [l.a, l.b].every(id => objects.some(x => x.id === id))).forEach(attachLink);
}

// The file behind a picture or video is only let go once the object can't come back.
function release(o) {
  const holds = x => x === o || !!x.parts?.some(holds);
  if (o._blobUrl && !objects.some(holds)) URL.revokeObjectURL(o._blobUrl);
  o.parts?.forEach(release);
}

export { attach as putOn, detach as takeOff };

function removeAll(list) {
  if (!list.length) return;
  list.forEach(detach);
  record({
    undo: () => attach(list),
    redo: () => list.forEach(detach),
    drop: () => list.forEach(release)
  });
}

export function removeObj(o) {
  if (o && objects.includes(o)) removeAll([o]);
}
export const removeObject = removeObj;

/** What is in the board's file but not on the board: still loading, or it couldn't be loaded.
    It is saved with the board again, so that a failed load never deletes anything. */
export const unloaded = { objects: [], links: [] };
const emptyUnloaded = () => ({ objects: unloaded.objects.splice(0), links: unloaded.links.splice(0) });

export function clearAllObjects() {
  const list = [...objects], kept = emptyUnloaded();
  if (!list.length && !kept.objects.length) return;
  list.forEach(detach);
  record({
    undo: () => { attach(list); unloaded.objects.push(...kept.objects); unloaded.links.push(...kept.links); },
    redo: () => { list.forEach(detach); emptyUnloaded(); },
    drop: () => list.forEach(release)
  });
}

/** Call with where an object was, once it has been moved, turned or resized. */
export const placeOf = o => ({ position: o.root.position.clone(), quaternion: o.root.quaternion.clone(), scale: o.root.scale.clone() });
export function recordMove(o, from, moved = () => {}) {
  const to = placeOf(o);
  if (from.position.distanceTo(to.position) < 1e-4 && from.quaternion.angleTo(to.quaternion) < 1e-4 && from.scale.distanceTo(to.scale) < 1e-4) return;
  const put = place => () => {
    o.root.position.copy(place.position);
    o.root.quaternion.copy(place.quaternion);
    o.root.scale.copy(place.scale);
    moved(o);
  };
  record({ undo: put(from), redo: put(to) });
}

export const undo = undoLast;
export const redo = redoLast;

