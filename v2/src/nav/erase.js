// v2/src/nav/erase.js — Works out what a tap with the Erase tool was aimed at, and removes it.
import { getSceneState } from '../core/scene.js';
import { ray, m2, setMouse } from '../core/input.js';
import { objects, links, removeObj, detachLink, attachLink, record } from '../core/history.js';

/** The object on the board that a mesh is part of. */
export function ownerOf(mesh) {
  let top = mesh;
  while (top.parent && !objects.some(o => o.root === top)) top = top.parent;
  return objects.find(o => o.root === top || o.collider === mesh);
}

// Ink and links are thinner than a fingertip, so a miss is looked for around the touch.
const NEAR = [9, 18].flatMap(r => Array.from({ length: 8 }, (_, i) => [r * Math.cos(i * Math.PI / 4), r * Math.sin(i * Math.PI / 4)]));

function look(cx, cy) {
  const { camera } = getSceneState();
  setMouse(cx, cy);
  ray.setFromCamera(m2, camera);
  const mesh = ray.intersectObjects([...objects.map(o => o.root), ...links.map(l => l.line)], true)[0]?.object;
  if (!mesh) return null;
  return { mesh, link: links.find(l => l.line === mesh), ink: !!mesh.userData.stroke, owner: ownerOf(mesh) };
}

/** Returns true if something was erased. */
export function eraseAt(cx, cy) {
  let target = look(cx, cy);
  // A tap on a board may be a near miss on a word: never delete the whole board for that.
  if (!target || (target.owner?.type === 'mini_board' && !target.ink)) {
    target = NEAR.map(([dx, dy]) => look(cx + dx, cy + dy)).find(t => t && (t.ink || t.link)) || target;
  }
  if (!target) return false;
  const { mesh, link, ink, owner } = target;
  if (link) {
    detachLink(link);
    record({ undo: () => attachLink(link), redo: () => detachLink(link) });
  } else if (ink && owner?.type === 'mini_board') {
    const page = mesh.parent;
    page.remove(mesh);
    record({ undo: () => page.add(mesh), redo: () => page.remove(mesh) });
  } else if (owner) removeObj(owner);
  else return false;
  return true;
}
