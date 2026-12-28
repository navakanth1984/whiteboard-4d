import * as THREE from 'three';
import { objects, links, unloaded, clearAllObjects, clearHistory, forgetMaking, takeOff } from '../core/history.js';
import { addBlock, addShape, SHAPES } from '../objects/shapes.js';
import { addText3D, addCursiveText3D, addTextRing } from '../objects/text.js';
import { addSpatialCard, CARD_PRESETS } from '../objects/models.js';
import { addIconNode, addSticker } from '../objects/stickers.js';
import { addImagePanel } from '../objects/media.js';
import { addMiniBoard } from '../objects/board.js';
import { addGeoMap } from '../objects/geo_map.js';
import { addModel, toBase64, fromBase64 } from '../objects/model3d.js';
import { loadGroup } from '../objects/group.js';
import { addGraph } from '../objects/graph3d.js';
import { addTelemetryGlobe } from '../objects/telemetry_globe.js';
import { addSplatObject } from '../objects/splat.js';
import { create3DCodeCard } from '../objects/code_card.js';
import { createFlipDeck } from '../objects/flip_deck.js';
import { meshFromStrokeData, registerStroke } from '../draw/strokes.js';
import { createLink } from '../graph/links.js';

const strokeMeshOf = o => o.root.children.find(c => c.userData.stroke);

// Per type: `save` returns what is needed to rebuild the object (or null if that is
// impossible), `load` rebuilds it. Types not listed here cannot be saved yet.
const KINDS = {
  card: {
    save: o => o.preset && { presetId: o.preset.id },
    load: (rec, surf) => addSpatialCard(rec.presetId, surf, rec.color)
  },
  icon: {
    save: o => o.iconItem && { iconItem: o.iconItem },
    load: (rec, surf) => addIconNode(rec.iconItem, surf, rec.color)
  },
  text: {
    save: o => o.label && {},
    load: (rec, surf) => addText3D(rec.label, surf.point, rec.color)
  },
  'text-cursive': {
    save: o => o.label && {},
    load: (rec, surf) => addCursiveText3D(rec.label, surf.point, rec.color)
  },
  'text-ring': {
    save: o => o.label && {},
    load: (rec, surf) => addTextRing(rec.label, surf.point, rec.color)
  },
  shape: {
    save: o => SHAPES[o.label] && {},
    load: (rec, surf) => addShape(rec.label, surf, rec.color)
  },
  block: {
    save: () => ({}),
    load: (rec, { point }) => addBlock(point.x, point.y, point.z, rec.color)
  },
  sticker: {
    save: o => o.label && {},
    load: (rec, surf) => addSticker(rec.label, surf, rec.color)
  },
  image: {
    save: o => o.savedSrc && { src: o.savedSrc },
    load: (rec, surf) => new Promise(done => addImagePanel(rec.src, surf.point, rec.color, done))
  },
  geo_map: {
    save: o => o.geo && { geo: o.geo },
    load: (rec, surf) => addGeoMap(rec.geo, rec.label, surf.point, rec.color)
  },
  model: {
    // Turned into text once and kept: a model's file never changes.
    save: o => o.file && { file: { type: o.file.type, data: o.file.data ??= toBase64(o.file.bytes) } },
    load: (rec, surf) => addModel(fromBase64(rec.file.data), rec.file.type, rec.label, surf.point, rec.color)
      .catch(err => { console.error('A 3D model could not be loaded:', err); return null; })
  },
  group: {
    // All or nothing: a group that came back with a part missing would be a nasty surprise.
    save: o => { const parts = o.parts.map(recordOf); return parts.every(Boolean) && { parts }; },
    load: (rec, surf) => loadGroup(rec, surf.point, make)
  },
  graph: {
    save: o => o.formula && { formula: o.formula },
    // A formula that can't be read must not stop the rest of the board from loading.
    load: (rec, surf) => { try { return addGraph(String(rec.formula), surf.point, rec.color); } catch { return null; } }
  },
  globe: {
    save: () => ({}), // the earthquakes are fetched again, so they are today's
    load: (rec, surf) => addTelemetryGlobe(surf.point, rec.color)
  },
  splat: {
    save: o => o.preset && !o.isCustom && { presetId: o.preset.id },
    load: (rec, surf) => addSplatObject({ presetKey: rec.presetId, surf, ink: rec.color })
  },
  code_card: {
    save: o => o.cardState && { code: o.cardState.code, title: o.cardState.title, language: o.cardState.language },
    load: (rec, surf) => create3DCodeCard(rec.code, surf.point, rec)
  },
  flipdeck: {
    save: o => o.pages && { pages: o.pages },
    load: (rec, surf) => createFlipDeck(rec.pages, surf.point)
  },
  stroke: {
    save: o => strokeMeshOf(o) && { stroke: strokeMeshOf(o).userData.stroke },
    load: rec => registerStroke(meshFromStrokeData(rec.stroke), rec.stroke.color)
  },
  mini_board: {
    save: o => o.strokeGroup && {
      boardStyle: o.boardStyle,
      strokes: o.strokeGroup.children.map(m => ({ ...m.userData.stroke, offset: m.position.toArray() }))
    },
    load: (rec, surf) => {
      const board = addMiniBoard({ styleKey: rec.boardStyle, position: surf.point, colorHex: rec.color });
      rec.strokes.forEach(s => {
        const mesh = meshFromStrokeData(s);
        mesh.position.fromArray(s.offset);
        board.strokeGroup.add(mesh);
      });
      return board;
    }
  }
};
// Sessions saved by older versions used this name.
KINDS.textring = KINDS['text-ring'];

const savedFields = o => KINDS[o.type]?.save(o) || null;

export function countUnsaved() {
  return objects.filter(o => !savedFields(o)).length;
}

const saved = o => ({
  id: o.id,
  type: o.type,
  label: o.label,
  color: o.color,
  pos: o.root.position.toArray(),
  rot: o.root.rotation.toArray().slice(0, 3),
  scale: o.root.scale.toArray(),
  ...savedFields(o)
});

export function serializeSession() {
  const all = [...objects, ...unloaded.objects];
  return {
    v: 2,
    objects: [...objects.filter(savedFields).map(saved), ...unloaded.objects],
    links: [
      ...links.map(l => ({ a: l.a, b: l.b, ink: '#' + (l.lineCol?.getHexString() || '38bdf8') })),
      ...unloaded.links.filter(l => all.includes(l.a) && all.includes(l.b)).map(l => ({ ...l, a: l.a.id, b: l.b.id }))
    ]
  };
}

function placeAsSaved(o, rec) {
  // The add functions each apply their own offset, so put the object back exactly.
  if (rec.pos) {
    o.root.position.fromArray(rec.pos);
    o.basePos.copy(o.root.position);
  }
  if (rec.rot) o.root.rotation.fromArray(rec.rot);
  // Boards saved by older versions hold one number.
  if (Array.isArray(rec.scale)) o.root.scale.fromArray(rec.scale);
  else if (rec.scale) o.root.scale.setScalar(rec.scale);
}

// Makes one saved object, or nothing if it can't be made. Only what has to wait for a file
// gives a promise: everything else is in place at once.
function make(rec) {
  const already = new Set(objects);
  const failed = err => { console.error(`A saved ${rec.type} could not be loaded:`, err); return null; };
  try {
    const made = build(rec);
    return made instanceof Promise ? made.catch(failed) : made;
  } catch (err) {
    // It may have got as far as the board before it broke.
    objects.filter(o => !already.has(o)).forEach(o => { forgetMaking(o); takeOff(o); });
    return failed(err);
  }
}

function build(rec) {
  const point = new THREE.Vector3().fromArray(rec.pos || [0, 1, 0]);
  const surf = { point, normal: new THREE.Vector3(0, 1, 0) };
  const place = added => {
    if (!added) return null;
    // Code cards and decks return their own record, not the one on the board.
    const o = objects.find(x => x.root === added.root);
    placeAsSaved(o, rec);
    return o;
  };
  const made = KINDS[rec.type]?.load({ ...rec, color: rec.color || '#38bdf8' }, surf);
  return made instanceof Promise ? made.then(place) : place(made);
}

export const canCopy = o => !!savedFields(o);
/** What is saved for one object, or nothing if it can't be saved. */
export const recordOf = o => (canCopy(o) ? saved(o) : null);

/** Makes a saved object so that it stands on, or against, the surface that was tapped. */
export async function placeRecord(rec, { point, normal }) {
  const o = await make({ ...rec, pos: point.toArray() });
  if (!o) return null;
  o.root.updateWorldMatrix(true, true);
  const { min, max } = new THREE.Box3().setFromObject(o.root);
  const nearest = ['x', 'y', 'z'].reduce((sum, k) => sum + normal[k] * (normal[k] > 0 ? min : max)[k], 0);
  o.root.position.addScaledVector(normal, point.dot(normal) - nearest + 0.01);
  o.basePos.copy(o.root.position);
  return o;
}

/** Anything that can be saved can be copied: a copy is the saved object, made again. */
export function copyObject(o, offset) {
  if (!canCopy(o)) return null;
  const rec = JSON.parse(JSON.stringify(saved(o)));
  rec.pos = o.root.position.clone().add(offset).toArray();
  return make(rec);
}

let keptCount = 0;

/** Adds the saved objects to the scene. Resolves once pictures have loaded too, with how many
    objects could not be loaded. Those stay in `unloaded`, and so in the board when it is saved. */
export async function restoreObjects(data) {
  // Numbers from the file could clash with those of new objects.
  const mine = (data.objects || []).map(rec => ({ ...rec, id: `kept-${++keptCount}` }));
  const ends = new Map(mine.map((rec, i) => [data.objects[i].id, rec]));
  const linked = (data.links || []).filter(l => ends.has(l.a) && ends.has(l.b)).map(l => ({ ...l, a: ends.get(l.a), b: ends.get(l.b) }));
  unloaded.objects.push(...mine);
  unloaded.links.push(...linked);
  const leave = (list, x) => { const i = list.indexOf(x); if (i > -1) list.splice(i, 1); return i > -1; };

  await Promise.all(mine.map(async rec => {
    const made = make(rec);
    const o = made instanceof Promise ? await made : made;
    if (!o) return;
    leave(unloaded.objects, rec);
    linked.forEach(l => { if (l.a === rec) l.a = o; if (l.b === rec) l.b = o; });
  }));

  linked.filter(l => objects.includes(l.a) && objects.includes(l.b)).forEach(l => {
    if (leave(unloaded.links, l)) createLink(l.a, l.b, l.ink || '#38bdf8');
  });
  clearHistory();
  return mine.filter(rec => unloaded.objects.includes(rec)).length;
}

export function loadSessionData(data) {
  clearAllObjects();
  return restoreObjects(data);
}

export function saveSessionToDownload(name = 'bleuboard-session') {
  const data = serializeSession();
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${name}.json`;
  a.click();
}
