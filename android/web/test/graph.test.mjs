// 3D graphs from typed or spoken formulas.
import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from './load-app.mjs';

let app;
before(async () => { app = await loadApp('graph-test'); app.character.initAvatarSystem(); });
beforeEach(() => { app.flight.stopFlight(); app.clearAllObjects(); app.nav.setPOVMode('tps'); app.nav.resetNavigation(); });
const V = (x, y, z) => new app.THREE.Vector3(x, y, z);
const plot = f => app.addGraph(f, V(0, 0, 0));
const say = words => app.parseAndExecuteVoiceCommand(words).actionTaken;

test('formulas are read as people write and say them', () => {
  const at23 = {
    'z = sin(x) * cos(y)': Math.sin(2) * Math.cos(3), 'sine x times cosine y': Math.sin(2) * Math.cos(3), 'x² + y²': 13, 'x squared plus y squared': 13,
    '2x + 3y': 13, 'square root of x': Math.SQRT2, 'sin 2x': Math.sin(4), 'y = x^2': 4, '-x^2': -4, 'e^x': Math.exp(2), 'π * x': 2 * Math.PI,
    'x over y': 2 / 3, 'f(x,y) = x*y': 6, 'z = 3': 3, 'absolute value of x minus 5': -3
  };
  for (const [f, want] of Object.entries(at23)) assert.ok(Math.abs(app.readFormula(f).at(2, 3) - want) < 1e-9, `${f} gave ${app.readFormula(f).at(2, 3)}`);
  assert.equal(app.readFormula('x^2').kind, 'curve');
  assert.equal(app.readFormula('z = x^2').kind, 'surface');
  assert.equal(app.readFormula('x + y').kind, 'surface');
});

test('anything that is not plain arithmetic is refused', () => {
  for (const bad of ['import("x")', 'x.constructor', 'cos.constructor("a")()', '[1,2]', '{a:1}', 'x; y', 'f(x)=x; g(x)=1', 'x > 1', '"a"', 'q', 'sin(', '', 'foo(x)', 'y = x + y', 'x^2 + y^2 = 25', 'x'.repeat(201), 'evaluate("1")', 'cos = 1', 'sin']) {
    assert.throws(() => app.readFormula(bad), e => typeof e.message === 'string' && !(e instanceof TypeError), bad);
  }
});

test('the surface has the right height at the right place', () => {
  const mesh = plot('z = x').root.children[0], p = mesh.geometry.attributes.position;
  const height = (x, z) => { for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i) - x) < 1e-6 && Math.abs(p.getZ(i) - z) < 1e-6) return p.getY(i); return NaN; };
  assert.equal(height(-3.5, 0), 0);
  assert.ok(Math.abs(height(0, 0) - 2) < 1e-6);
  assert.equal(height(3.5, 0), 4);
  app.clearAllObjects();
  const q = plot('z = y').root.children[0].geometry.attributes.position;
  let far; for (let i = 0; i < q.count; i++) if (q.getZ(i) === -3.5) far = q.getY(i);
  assert.equal(far, 4, 'y should grow away from you');
});

test('gaps stay open and spikes do not flatten the rest', () => {
  const pieces = plot('y = tan(x)').root.children.filter(c => c.geometry?.type === 'TubeGeometry');
  assert.ok(pieces.length >= 3, `tan(x) was joined up: ${pieces.length} pieces`);
  app.clearAllObjects();
  const count = m => m.geometry.index.count;
  const full = count(plot('z = x').root.children[0]);
  const half = count(plot('z = sqrt(x)').root.children[0]);
  assert.ok(half > full * 0.4 && half < full * 0.6, 'sqrt(x) should cover only the right half');
  app.clearAllObjects();
  const hill = plot('y = 1/x').root.children.filter(c => c.geometry?.type === 'TubeGeometry');
  hill.forEach(m => m.geometry.computeBoundingBox());
  assert.equal(hill.length, 2);
  assert.ok(hill.every(m => m.geometry.boundingBox.max.y - m.geometry.boundingBox.min.y > 1), '1/x was flattened by its spike');
});

test('a formula with no values says so, and adds nothing', () => {
  assert.match(say('graph sqrt(-1 - x^2)'), /no values/);
  assert.match(say('graph import("x")'), /can't/);
  assert.match(say('graph'), /Type a formula/);
  assert.equal(app.objects.length, 0);
});

test('typing "graph ..." plots it in front of you and takes you there', () => {
  assert.equal(say('graph z = sin(x) * cos(y)'), 'Plotted z = sin(x) * cos(y)');
  assert.equal(app.objects[0].type, 'graph');
  assert.ok(app.objects[0].root.position.z < 0, 'not in front of you');
  assert.ok(app.flight.isFlying());
  assert.equal(say('plot x squared'), 'Plotted y = x ^2');
  assert.match(say('go to the graph'), /Going to Graph/);
});

test('graphs come back from a saved board, and a bad one does not break it', async () => {
  const o = plot('z = x * y');
  o.root.position.set(4, 2, -6);
  const data = JSON.parse(JSON.stringify(app.persist.serializeSession()));
  assert.equal(app.persist.countUnsaved(), 0);
  await app.persist.loadSessionData(data);
  assert.equal(app.objects[0].formula, 'z = x * y');
  assert.ok(app.objects[0].root.position.distanceTo(V(4, 2, -6)) < 0.001);
  data.objects.unshift({ ...data.objects[0], id: 99, formula: 'import("x")' });
  await app.persist.loadSessionData(data);
  assert.equal(app.objects.filter(x => x.type === 'graph').length, 1, 'one bad graph took the good one with it');
});

test('a graph leaves no surface behind when it is deleted', () => {
  const o = plot('z = x');
  app.removeObj(o);
  assert.ok(!app.placeTargets.includes(o.collider));
});
