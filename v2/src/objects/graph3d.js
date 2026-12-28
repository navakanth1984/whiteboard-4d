// v2/src/objects/graph3d.js — A formula as a 3D object: a coloured surface or a glowing curve, with axes.
import * as THREE from 'three';
import { register } from '../core/history.js';
import { placeTargets } from '../core/scene.js';
import { readFormula } from '../math/formula.js';
import { nameTag } from './geo_map.js';

const HALF = 3.5, TALL = 4;      // size on the board: 7 wide, 7 deep, 4 high
const STEPS = 72, CURVE_STEPS = 600;
export const RANGE = 5;          // x and y run from -5 to 5

const round = n => String(+n.toPrecision(3));

// The heights to show. One spike, as in 1/x, must not flatten everything else.
function heightRange(values) {
  const v = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!v.length) throw new Error('This formula has no values between -5 and 5');
  let [low, high] = [v[0], v[v.length - 1]];
  const [a, b] = [v[Math.floor(v.length * 0.04)], v[Math.ceil(v.length * 0.96) - 1]];
  if (high - low > 8 * (b - a) && b > a) [low, high] = [a - (b - a) * 0.25, b + (b - a) * 0.25];
  if (high - low < 1e-9) [low, high] = [low - 1, high + 1];
  return [low, high];
}

function surface(f, [low, high]) {
  const n = STEPS + 1, position = [], colour = [], index = [], c = new THREE.Color(), shown = [];
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = (i / STEPS * 2 - 1) * RANGE, y = (j / STEPS * 2 - 1) * RANGE, z = f.at(x, y);
      const k = (z - low) / (high - low);
      shown.push(Number.isFinite(z) && k >= -0.001 && k <= 1.001);
      const h = Number.isFinite(k) ? THREE.MathUtils.clamp(k, 0, 1) : 0;
      // y runs away from the viewer.
      position.push(x / RANGE * HALF, h * TALL, -y / RANGE * HALF);
      c.setHSL(0.66 - 0.6 * h, 0.8, 0.5); // blue is low, orange is high
      colour.push(c.r, c.g, c.b);
    }
  }
  for (let j = 0; j < STEPS; j++) {
    for (let i = 0; i < STEPS; i++) {
      const a = j * n + i, b = a + 1, d = a + n, e = d + 1;
      if (shown[a] && shown[b] && shown[d] && shown[e]) index.push(a, b, d, b, e, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.55 }));
  mesh.castShadow = true;
  return [mesh];
}

function curve(f, [low, high]) {
  const pieces = [];
  let piece = [];
  const end = () => { if (piece.length > 1) pieces.push(piece); piece = []; };
  let last = NaN;
  for (let i = 0; i <= CURVE_STEPS; i++) {
    const x = (i / CURVE_STEPS * 2 - 1) * RANGE, y = f.at(x), k = (y - low) / (high - low);
    // A break in the curve, as in tan(x), must not be joined by a line.
    if (!Number.isFinite(k) || k < -0.001 || k > 1.001 || Math.abs(k - last) > 0.5) end();
    if (Number.isFinite(k) && k >= -0.001 && k <= 1.001) piece.push(new THREE.Vector3(x / RANGE * HALF, k * TALL, 0));
    last = k;
  }
  end();
  const material = new THREE.MeshStandardMaterial({ color: '#fbbf24', emissive: '#8a5a00', roughness: 0.4 });
  return pieces.map(p => new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), Math.min(600, p.length * 2), 0.07, 8, false), material));
}

function axes(kind, [low, high]) {
  const group = new THREE.Group(), pts = [], line = (...p) => pts.push(...p);
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const back = kind === 'surface' ? -HALF : 0, front = kind === 'surface' ? HALF : 0;
  const zero = THREE.MathUtils.clamp(-low / (high - low), 0, 1) * TALL;
  if (kind === 'surface') {
    line(V(-HALF, 0, back), V(HALF, 0, back), V(HALF, 0, back), V(HALF, 0, front), V(HALF, 0, front), V(-HALF, 0, front), V(-HALF, 0, front), V(-HALF, 0, back));
    line(V(-HALF, 0, back), V(-HALF, TALL, back));
  } else {
    line(V(-HALF, zero, 0), V(HALF, zero, 0), V(0, 0, 0), V(0, TALL, 0));
  }
  group.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x94a3b8 })));
  const tag = (text, x, y, z) => { const t = nameTag(text); t.scale.multiplyScalar(0.8); t.position.set(x, y, z); group.add(t); };
  const floor = kind === 'surface' ? 0 : zero;
  const up = kind === 'surface' ? 'z' : 'y', side = kind === 'surface' ? -HALF - 0.6 : 0.5;
  tag(`x ${-RANGE}`, -HALF, floor - 0.35, front);
  tag(`x ${RANGE}`, HALF, floor - 0.35, front);
  if (kind === 'surface') { tag(`y ${-RANGE}`, HALF + 0.6, 0, front - 0.4); tag(`y ${RANGE}`, HALF + 0.6, 0, back); }
  tag(`${up} ${round(low)}`, side, kind === 'surface' ? 0.2 : -0.1, back);
  tag(`${up} ${round(high)}`, side, TALL, back);
  return group;
}

/** Plots a formula. Throws a message for the user when it can't. */
export function addGraph(raw, position, ink = '#38bdf8') {
  const f = readFormula(raw);
  const samples = [];
  const n = f.kind === 'surface' ? STEPS : CURVE_STEPS;
  for (let i = 0; i <= n; i++) {
    const x = (i / n * 2 - 1) * RANGE;
    if (f.kind === 'curve') samples.push(f.at(x));
    else for (let j = 0; j <= n; j++) samples.push(f.at(x, (j / n * 2 - 1) * RANGE));
  }
  const range = heightRange(samples);

  const root = new THREE.Group();
  root.position.copy(position);
  (f.kind === 'surface' ? surface : curve)(f, range).forEach(m => root.add(m));
  root.add(axes(f.kind, range));
  const title = nameTag(f.text);
  title.position.set(0, TALL + 0.8, 0);
  root.add(title);

  // One simple box to tap and drag; a curve is too thin to hit.
  const box = new THREE.Mesh(new THREE.BoxGeometry(HALF * 2, TALL, f.kind === 'surface' ? HALF * 2 : 0.4), new THREE.MeshBasicMaterial({ visible: false }));
  box.position.y = TALL / 2;
  root.add(box);

  const o = register(root, 'graph', f.text, ink);
  o.formula = f.text;
  o.places = [{ label: 'Graph', root }]; // so "go to the graph" works too
  o.collider = box;
  placeTargets.push(box);
  return o;
}
