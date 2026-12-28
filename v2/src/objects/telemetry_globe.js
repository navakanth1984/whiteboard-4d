// v2/src/objects/telemetry_globe.js — A turning Earth that shows today's earthquakes from the USGS.
// Only the earthquakes are live. The city rings and flight paths are decoration.
import * as THREE from 'three';
import { objects, register } from '../core/history.js';

const QUAKES_URL = 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson';
const MOST_QUAKES = 35;
const TURN = 0.25; // radians a second
export const GLOBE_RADIUS = 2.4;

const CITIES = [[37.77, -122.42], [40.71, -74.01], [51.5, -0.12], [35.68, 139.76], [25.2, 55.27], [-33.86, 151.2]];
const ROUTES = [
  [[37.62, -122.37], [35.77, 140.39]], // San Francisco to Tokyo
  [[40.64, -73.77], [51.47, -0.45]],   // New York to London
  [[50.03, 8.57], [28.55, 77.1]]       // Frankfurt to Delhi
];

/** Where a place is on a globe: the poles are up and down, and east is to the right seen from outside. */
export function placeOnGlobe(lat, lon, radius) {
  const phi = THREE.MathUtils.degToRad(90 - lat), theta = THREE.MathUtils.degToRad(lon + 180);
  return new THREE.Vector3(-radius * Math.sin(phi) * Math.cos(theta), radius * Math.cos(phi), radius * Math.sin(phi) * Math.sin(theta));
}

const glow = (color, opacity, more) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, ...more });

function flatOn(mesh, spot) {
  mesh.position.copy(spot);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), spot.clone().normalize());
  return mesh;
}

function quakeMarks(quakes, radius) {
  return quakes.flatMap(({ lat, lon, mag }) => {
    const spot = placeOnGlobe(lat, lon, radius * 1.01), out = spot.clone().normalize();
    const color = mag >= 5 ? 0xff0055 : mag >= 3 ? 0xffaa00 : 0x00f0ff;
    const tall = 0.2 + mag / 7 * 0.8;
    const spire = new THREE.Mesh(new THREE.ConeGeometry(0.06, tall, 8), new THREE.MeshBasicMaterial({ color }));
    spire.position.copy(spot).addScaledVector(out, tall / 2); // it stands on the ground, not half in it
    spire.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), out);
    return [spire, flatOn(new THREE.Mesh(new THREE.RingGeometry(0.04, 0.08 + mag * 0.02, 16), glow(color, 0.6)), spot)];
  });
}

/** The newest earthquakes of the last day, leaving out any without a place. */
async function newestQuakes() {
  const reply = await fetch(QUAKES_URL);
  if (!reply.ok) throw new Error(`the USGS answered ${reply.status}`);
  return ((await reply.json()).features || [])
    .map(f => ({ lon: f.geometry?.coordinates?.[0], lat: f.geometry?.coordinates?.[1], mag: Math.max(0.5, f.properties?.mag || 1) }))
    .filter(q => Number.isFinite(q.lat) && Number.isFinite(q.lon))
    .slice(0, MOST_QUAKES);
}

/** Adds a globe with its middle at `position`. It works offline, without the earthquakes. */
export function addTelemetryGlobe(position, ink = '#38bdf8') {
  const r = GLOBE_RADIUS, root = new THREE.Group(), earth = new THREE.Group();
  root.position.copy(position);
  root.add(earth);

  earth.add(new THREE.Mesh(new THREE.SphereGeometry(r, 40, 40),
    new THREE.MeshStandardMaterial({ color: 0x030d22, emissive: 0x011b3b, emissiveIntensity: 0.6, roughness: 0.25, metalness: 0.8 })));
  earth.add(new THREE.LineSegments(new THREE.WireframeGeometry(new THREE.SphereGeometry(r * 1.006, 28, 18)),
    new THREE.LineBasicMaterial({ color: 0x00f0ff, transparent: true, opacity: 0.35 })));
  const equator = Array.from({ length: 64 }, (_, i) => placeOnGlobe(0, i / 64 * 360, r * 1.015));
  earth.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(equator),
    new THREE.LineBasicMaterial({ color: 0x39ff14, transparent: true, opacity: 0.75 })));
  CITIES.forEach(([lat, lon]) => earth.add(flatOn(new THREE.Mesh(new THREE.RingGeometry(0.05, 0.09, 16), glow(0x00ffcc, 0.8)), placeOnGlobe(lat, lon, r * 1.025))));
  ROUTES.forEach(([from, to]) => {
    const a = placeOnGlobe(...from, r * 1.02), b = placeOnGlobe(...to, r * 1.02);
    const top = a.clone().add(b).normalize().multiplyScalar(r * 1.6);
    earth.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(new THREE.QuadraticBezierCurve3(a, top, b).getPoints(32)),
      new THREE.LineBasicMaterial({ color: 0x00f0ff, transparent: true, opacity: 0.55 })));
  });

  root.add(new THREE.Mesh(new THREE.SphereGeometry(r * 1.1, 32, 32), glow(0x00f0ff, 0.16, { side: THREE.BackSide, blending: THREE.AdditiveBlending })));
  const ring = new THREE.Mesh(new THREE.RingGeometry(r * 1.25, r * 1.28, 64), glow(0xff007f, 0.5));
  ring.rotation.x = Math.PI / 2 + 0.41;
  root.add(ring);

  const o = register(root, 'globe', 'Earth Globe', ink);
  o.turning = earth;
  o.quakes = newestQuakes()
    .then(quakes => { quakeMarks(quakes, r).forEach(m => earth.add(m)); return quakes.length; })
    .catch(err => { console.warn('No live earthquakes on the globe:', err.message); return 0; });
  return o;
}

/** Turns every globe, and the ones on Earth boards. */
export function tickGlobes(dt) {
  objects.forEach(o => o.turning?.rotateY(TURN * dt));
}
