// v2/src/objects/group.js — Several objects joined into one that moves, saves and copies as one.
import * as THREE from 'three';
import { register, record, quietly, putOn, takeOff, forgetMaking, placeOf } from '../core/history.js';
import { syncBodyTransform, holdBody } from '../physics/rapier_engine.js';

const put = (o, place) => {
  o.root.position.copy(place.position);
  o.root.quaternion.copy(place.quaternion);
  o.root.scale.copy(place.scale);
};

function close(g, inside) {
  g.parts.forEach((p, i) => {
    takeOff(p);
    holdBody(p.id); // a tossed part would otherwise go on flying inside the group
    put(p, inside[i]);
    g.root.add(p.root);
  });
}

function open(g, outside) {
  takeOff(g);
  g.parts.forEach((p, i) => { g.root.remove(p.root); put(p, outside[i]); });
  putOn(g.parts);
  g.parts.forEach(p => syncBodyTransform(p.id, p.root.position, p.root.quaternion));
}

/** Joins objects that are on the board. One step to undo. */
export function groupObjects(parts) {
  const box = new THREE.Box3();
  parts.forEach(p => { p.root.updateWorldMatrix(true, true); box.expandByObject(p.root); });
  // On the half-unit grid, so parts that were lined up still are when the group snaps.
  const middle = new THREE.Vector3(...box.getCenter(new THREE.Vector3()).toArray().map(n => Math.round(n * 2) / 2));
  const outside = parts.map(placeOf);
  const inside = outside.map(p => ({ ...p, position: p.position.clone().sub(middle) }));

  const root = new THREE.Group();
  root.position.copy(middle);
  close({ root, parts }, inside);
  const g = quietly(() => register(root, 'group', 'Group', parts[0].color || '#38bdf8', { parts }));
  record({ undo: () => open(g, outside), redo: () => { close(g, inside); putOn([g]); } });
  return g;
}

/** Takes a group apart, leaving every part where it is seen. (Turned parts of a group that was
    stretched in one direction only can come out slightly different: they would have to be skewed.) */
export function ungroup(g) {
  g.root.updateWorldMatrix(true, true);
  const inside = g.parts.map(placeOf);
  const outside = g.parts.map(p => {
    const place = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), scale: new THREE.Vector3() };
    p.root.matrixWorld.decompose(place.position, place.quaternion, place.scale);
    return place;
  });
  open(g, outside);
  record({ undo: () => { close(g, inside); putOn([g]); }, redo: () => open(g, outside) });
  return g.parts;
}

/** Makes a saved group, or nothing if a part can't be made: saving a group with a part missing
    would lose that part for good. `make` makes one saved object, or gives a promise of it. */
export function loadGroup(rec, point, make) {
  // Each part arrives on the board like anything else, and is taken straight off it again.
  const take = p => { if (p) { forgetMaking(p); takeOff(p); } return p; };
  const build = made => {
    const parts = made;
    if (!parts.length || !parts.every(Boolean)) return null;
    const root = new THREE.Group();
    root.position.copy(point);
    parts.forEach(p => root.add(p.root));
    return register(root, 'group', rec.label || 'Group', rec.color, { parts });
  };
  const coming = rec.parts.map(r => { const m = make(r); return m instanceof Promise ? m.then(take) : take(m); });
  return coming.some(m => m instanceof Promise) ? Promise.all(coming).then(build) : build(coming);
}
