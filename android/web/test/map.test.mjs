// Importing a GeoJSON map.
import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from './load-app.mjs';

let app;
before(async () => { app = await loadApp('map-test'); app.character.initAvatarSystem(); });
beforeEach(() => { app.flight.stopFlight(); app.clearAllObjects(); app.nav.setPOVMode('tps'); app.nav.resetNavigation(); });

const feature = (type, coordinates, name) => ({ type: 'Feature', properties: name ? { NAME: name } : null, geometry: { type, coordinates } });
const file = (...features) => JSON.stringify({ type: 'FeatureCollection', features });
const square = (x, y, s) => [[x, y], [x + s, y], [x + s, y + s], [x, y + s], [x, y]];
const V = (x, y, z) => new app.THREE.Vector3(x, y, z);
const sample = () => file(
  feature('Point', [78.4867, 17.385], 'Hyderabad'), feature('Point', [79.5941, 17.9689], 'Warangal'),
  feature('LineString', [[78.4867, 17.385], [79.5941, 17.9689]], 'Highway'),
  feature('Polygon', [square(78, 17, 2), square(78.5, 17.5, 0.5)], 'District'),
  feature('MultiPolygon', [[square(80.5, 17, 1)], [square(80.5, 18.5, 0.5)]], 'Islands'));

test('points, routes and areas all arrive, with their names', () => {
  const o = app.addGeoJSON(sample(), 'Telangana', V(0, 6, -10));
  assert.equal(o.geo.points.length, 2);
  assert.equal(o.geo.lines.length, 1);
  assert.equal(o.geo.areas.length, 3);
  assert.equal(o.geo.areas[0].rings.length, 2, 'the hole was lost');
  assert.deepEqual(o.places.map(p => p.label).sort(), ['District', 'Highway', 'Hyderabad', 'Islands', 'Warangal']);
});

test('east is right, north is up, and shapes are not stretched', () => {
  const at60 = app.geo.fitMap(app.geo.readGeoJSON(file(feature('Point', [10, 60]), feature('Point', [12, 60]), feature('Point', [10, 61]))), 14).points.map(p => p.at);
  assert.ok(at60[1][0] > at60[0][0] && at60[2][1] > at60[0][1]);
  const wide = at60[1][0] - at60[0][0], tall = at60[2][1] - at60[0][1];
  assert.ok(Math.abs(wide / tall - 1) < 0.03, `2 degrees east at 60 north is as long as 1 degree north, got ${wide / tall}`);
});

test('a map across the date line stays in one piece', () => {
  const fit = app.geo.fitMap(app.geo.readGeoJSON(file(feature('Point', [178, -17]), feature('Point', [-179, -17]), feature('Point', [178, -19]))), 14);
  assert.ok(fit.points[1].at[0] > fit.points[0].at[0], 'the east side went to the far west');
  assert.ok(fit.width / fit.height < 2, 'the map spans the whole world');
});

test('a map comes back from a saved board as it was', () => {
  const o = app.addGeoJSON(sample(), 'Telangana', V(3, 6, -10));
  o.root.rotation.y = 0.7;
  app.persist.loadSessionData(JSON.parse(JSON.stringify(app.persist.serializeSession())));
  const [r] = app.objects;
  assert.equal(app.persist.countUnsaved(), 0);
  assert.equal(r.type, 'geo_map');
  assert.equal(r.label, 'Telangana');
  assert.deepEqual(r.geo, o.geo);
  assert.ok(r.root.position.distanceTo(V(3, 6, -10)) < 0.001);
  assert.ok(Math.abs(r.root.rotation.y - 0.7) < 0.001);
});

test('"go to" flies to a place on the map', () => {
  const o = app.addGeoJSON(sample(), 'Telangana', V(30, 6, -20));
  assert.match(app.parseAndExecuteVoiceCommand('go to warangal').actionTaken, /Going to Warangal/);
  for (let i = 0; i < 360; i++) { app.flight.updateFlight(1 / 60); app.nav.updateGamerNav(1 / 60); }
  const pin = o.places.find(p => p.label === 'Warangal').root.getWorldPosition(V(0, 0, 0));
  assert.ok(app.nav.getPose().position.distanceTo(pin) < 8);
});

test('a map leaves no surface behind when it is deleted', () => {
  const o = app.addGeoJSON(sample(), 'Telangana', V(0, 6, -10));
  assert.ok(app.placeTargets.includes(o.collider));
  app.removeObj(o);
  assert.ok(!app.placeTargets.includes(o.collider));
});

test('a very detailed map is thinned but keeps its shape', () => {
  const ring = Array.from({ length: 90001 }, (_, i) => [Math.cos(i / 90000 * 2 * Math.PI) * 5, Math.sin(i / 90000 * 2 * Math.PI) * 5]);
  const o = app.addGeoJSON(file(feature('Polygon', [ring], 'Circle')), 'Big', V(0, 6, 0));
  const kept = o.geo.areas[0].rings[0];
  assert.ok(kept.length <= app.geo.LIMITS.vertices && kept.length > 100, `${kept.length} corners`);
  const radii = kept.map(([x, y]) => Math.hypot(x, y));
  assert.ok(Math.max(...radii) - Math.min(...radii) < 0.1);
});

for (const [what, text, message] of [
  ['not JSON', 'hello', /not a GeoJSON/], ['a saved board', '{"v":2,"objects":[]}', /not a GeoJSON/], ['null', 'null', /not a GeoJSON/],
  ['an empty map', file(), /empty/], ['only empty features', file({ type: 'Feature', properties: {}, geometry: null }), /empty/],
  ['metres instead of degrees', file(feature('Point', [8737000, 1960000])), /longitude and latitude/],
  ['a damaged position', file(feature('Point', ['a', null])), /damaged/],
  ['too many features', file(...Array.from({ length: 3001 }, () => feature('Point', [1, 1]))), /3001 features/]
]) {
  test(`${what}: explains the problem and adds nothing`, () => {
    assert.throws(() => app.addGeoJSON(text, 'x', V(0, 0, 0)), message);
    assert.equal(app.objects.length, 0);
  });
}

test('one single point is fine', () => {
  const o = app.addGeoJSON(JSON.stringify({ type: 'Point', coordinates: [78, 17] }), 'Dot', V(0, 6, 0));
  assert.deepEqual(o.geo.points[0].at, [0, 0]);
});

test('many detailed shapes together stay under the limit, and none disappears', () => {
  const circle = n => Array.from({ length: 1001 }, (_, i) => [n % 20 + 0.45 * Math.cos(i / 500 * Math.PI), Math.floor(n / 20) + 0.45 * Math.sin(i / 500 * Math.PI)].map(v => +v.toFixed(5)));
  const o = app.addGeoJSON(file(...Array.from({ length: 300 }, (_, n) => feature('Polygon', [circle(n)], `c${n}`))), 'Many', V(0, 6, 0));
  assert.equal(o.geo.areas.length, 300);
  const corners = o.geo.areas.reduce((n, a) => n + a.rings[0].length, 0);
  assert.ok(corners <= app.geo.LIMITS.vertices, `${corners} corners`);
});

test('a hole in an area is really open', () => {
  const o = app.addGeoJSON(file(feature('Polygon', [square(0, 0, 4), square(1, 1, 2)], 'Ring')), 'Ring', V(5, 6, -7));
  o.root.updateMatrixWorld(true);
  const mesh = o.places[0].root;
  const hits = (x, y) => {
    const from = mesh.localToWorld(V(x, y, 5)), to = mesh.localToWorld(V(x, y, 0));
    return new app.THREE.Raycaster(from, to.sub(from).normalize()).intersectObject(mesh).length > 0;
  };
  assert.equal(hits(0, 0), false, 'the hole is filled in');
  assert.equal(hits(5.5, 0), true, 'test setup: the solid part should be hit');
});
