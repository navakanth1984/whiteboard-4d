// v2/src/objects/geo_map.js — A GeoJSON map as a 3D object: markers, glowing routes, raised areas.
import * as THREE from 'three';
import { inColour } from '../core/textures.js';
import { register } from '../core/history.js';
import { placeTargets } from '../core/scene.js';
import { readGeoJSON, fitMap, simplify } from '../geo/geojson.js';

const SIZE = 14, THICK = 0.25, MOST_LABELS = 40;
const COLOURS = ['#38bdf8', '#f472b6', '#34d399', '#fbbf24', '#a78bfa', '#fb7185', '#22d3ee', '#f97316'];

const glow = colour => new THREE.MeshStandardMaterial({ color: colour, emissive: new THREE.Color(colour).multiplyScalar(0.45), roughness: 0.4 });

export function nameTag(name) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const font = '600 44px Outfit, system-ui, sans-serif';
  ctx.font = font;
  canvas.width = Math.min(900, Math.ceil(ctx.measureText(name).width) + 40);
  canvas.height = 68;
  ctx.font = font;
  ctx.fillStyle = 'rgba(2, 6, 23, 0.82)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name, canvas.width / 2, canvas.height / 2 + 2, canvas.width - 24);
  const texture = inColour(new THREE.CanvasTexture(canvas));
  texture.minFilter = THREE.LinearFilter;
  const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false }));
  tag.scale.set(canvas.width / canvas.height * 0.5, 0.5, 1);
  return tag;
}

/** `flat` is what fitMap and simplify return; it is also what a saved board keeps. */
export function addGeoMap(flat, label, position, ink = '#38bdf8') {
  const root = new THREE.Group();
  root.position.copy(position);
  // Leaning back like a drawing table, so it can be read while standing in front of it.
  const table = new THREE.Group();
  table.rotation.x = -Math.PI / 5;
  root.add(table);

  const slab = new THREE.Mesh(
    new THREE.BoxGeometry(flat.width + 1, flat.height + 1, 0.12),
    new THREE.MeshStandardMaterial({ color: 0x0b1733, roughness: 0.8 })
  );
  slab.position.z = -0.08;
  slab.receiveShadow = true;
  table.add(slab);
  table.add(new THREE.LineSegments(new THREE.EdgesGeometry(slab.geometry), new THREE.LineBasicMaterial({ color: ink })).translateZ(-0.08));

  const places = []; // so "go to Hyderabad" can find them
  let tags = 0;
  const named = (name, mesh, x, y, z) => {
    if (!name) return;
    if (!places.some(p => p.label === name)) {
      places.push({ label: name, root: mesh });
      if (tags++ < MOST_LABELS) {
        const tag = nameTag(name);
        tag.position.set(x, y, z);
        table.add(tag);
      }
    }
  };

  const colourOf = new Map();
  flat.areas.forEach(({ name, rings }, i) => {
    const key = name || `#${i}`;
    if (!colourOf.has(key)) colourOf.set(key, COLOURS[colourOf.size % COLOURS.length]);
    const v = ring => ring.map(([x, y]) => new THREE.Vector2(x, y));
    const shape = new THREE.Shape(v(rings[0]));
    shape.holes = rings.slice(1).map(r => new THREE.Path(v(r)));
    const mesh = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: THICK, bevelEnabled: false }),
      // Muted and not glowing: a large bright area drowns the names on it.
      new THREE.MeshStandardMaterial({ color: new THREE.Color(colourOf.get(key)).multiplyScalar(0.45), roughness: 0.75 }));
    mesh.castShadow = true;
    table.add(mesh);
    const edge = new THREE.BufferGeometry().setFromPoints(rings[0].map(([x, y]) => new THREE.Vector3(x, y, THICK + 0.01)));
    table.add(new THREE.Line(edge, new THREE.LineBasicMaterial({ color: 0xe0f2fe })));
    mesh.geometry.computeBoundingBox();
    const c = mesh.geometry.boundingBox.getCenter(new THREE.Vector3());
    named(name, mesh, c.x, c.y, THICK + 0.45);
  });

  const lineMat = glow('#fbbf24');
  flat.lines.forEach(({ name, path }) => {
    const curve = new THREE.CurvePath();
    const at = path.map(([x, y]) => new THREE.Vector3(x, y, THICK + 0.08));
    for (let i = 1; i < at.length; i++) if (at[i].distanceTo(at[i - 1]) > 1e-5) curve.add(new THREE.LineCurve3(at[i - 1], at[i]));
    if (!curve.curves.length) return;
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, Math.min(600, at.length * 2), 0.05, 5, false), lineMat);
    table.add(mesh);
    const mid = at[at.length >> 1];
    named(name, mesh, mid.x, mid.y, THICK + 0.5);
  });

  const pin = new THREE.ConeGeometry(0.14, 0.6, 12).rotateX(-Math.PI / 2);
  const pinMat = glow('#fb7185');
  flat.points.forEach(({ name, at: [x, y] }) => {
    const mesh = new THREE.Mesh(pin, pinMat);
    mesh.position.set(x, y, THICK + 0.3);
    table.add(mesh);
    named(name, mesh, x, y, THICK + 0.95);
  });

  const o = register(root, 'geo_map', label, ink);
  o.geo = flat;
  o.places = places;
  o.collider = slab;
  placeTargets.push(slab);
  return o;
}

const short = n => Math.round(n * 1000) / 1000;

/** Reads the text of a GeoJSON file and puts it on the board. Throws a message for the user. */
export function addGeoJSON(text, label, position) {
  const flat = simplify(fitMap(readGeoJSON(text), SIZE));
  // Three decimals is finer than the screen shows, and keeps the saved board small.
  const p = ([x, y]) => [short(x), short(y)];
  flat.points = flat.points.map(o => ({ ...o, at: p(o.at) }));
  flat.lines = flat.lines.map(o => ({ ...o, path: o.path.map(p) }));
  flat.areas = flat.areas.map(o => ({ ...o, rings: o.rings.map(r => r.map(p)) }));
  flat.width = short(flat.width);
  flat.height = short(flat.height);
  return addGeoMap(flat, label, position);
}
