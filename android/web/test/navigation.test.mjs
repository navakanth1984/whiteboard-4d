// Typed and spoken navigation commands.
import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadApp } from './load-app.mjs';

let app, V;
before(async () => {
  app = await loadApp('navigation-test');
  app.character.initAvatarSystem();
  V = (x, y, z) => new app.THREE.Vector3(x, y, z);
});
beforeEach(() => { app.flight.stopFlight(); app.clearAllObjects(); app.setMode('nav'); app.nav.setPOVMode('tps'); app.nav.resetNavigation(); });

const say = words => app.parseAndExecuteVoiceCommand(words).actionTaken;
const seconds = n => { for (let i = 0; i < n * 60; i++) { app.flight.updateFlight(1 / 60); app.nav.updateGamerNav(1 / 60); } };
const near = (a, b, eps = 0.05) => assert.ok(a.distanceTo(b) < eps, `expected ${b.toArray()} but got ${a.toArray().map(n => n.toFixed(2))}`);
const pose = () => app.nav.getPose();
const START = [0, 0, 5];

test('words become the right steps', () => {
  const lines = fs.readFileSync(new URL('./commands.txt', import.meta.url), 'utf8').split(/\r?\n/).filter(l => l.includes('=>') && !l.startsWith('#'));
  assert.ok(lines.length > 30);
  for (const line of lines) {
    const [words, want] = line.split(' => ');
    assert.deepEqual(app.parseNav(words), want === 'nothing' ? [] : JSON.parse(want), words);
  }
});

test('"go up and forward" is one diagonal move of the asked length', () => {
  say('go up and forward 10');
  seconds(5);
  const d = 10 / Math.SQRT2;
  near(pose().position, V(0, d, 5 - d));
});

test('directions follow the way you have turned, and steps run in order', () => {
  say('turn right 90 then go forward 8');
  seconds(6);
  near(pose().position, V(8, 0, 5));
  say('go right 4');
  seconds(3);
  near(pose().position, V(8, 0, 9));
});

test('"keep going" runs until stop, and touching the arrows also ends it', () => {
  say('keep going forward');
  seconds(2);
  const z = pose().position.z;
  assert.ok(z < -5, 'did not keep going');
  say('stop');
  seconds(1);
  assert.equal(pose().position.z, z);
  say('keep going up');
  seconds(1);
  app.nav.keysPressed.KeyS = true;
  seconds(0.1);
  app.nav.keysPressed.KeyS = false;
  assert.equal(app.flight.isFlying(), false);
});

test('you cannot fly off the edge of the world or under the floor', () => {
  say('go down 50');
  seconds(5);
  assert.equal(pose().position.y, 0);
  say('keep going forward');
  seconds(40);
  assert.equal(pose().position.z, -90);
  assert.equal(app.flight.isFlying(), false);
});

for (const view of ['tps', 'fps', 'orbit']) {
  test(`"go to" an object by name brings it in front of you (${view})`, () => {
    app.nav.setPOVMode(view);
    app.nav.resetNavigation();
    const o = app.addMiniBoard({ styleKey: 'chalkboard', position: V(20, 6, -15) });
    o.label = 'SKETCH';
    assert.match(say('go to sketch'), /Going to SKETCH/);
    seconds(6);
    app.camera.updateMatrixWorld();
    const to = o.root.position.clone().sub(app.camera.position);
    assert.ok(to.length() < 20, `still ${to.length().toFixed(0)} away`);
    assert.ok(to.length() > 3, 'too close to see it');
    const off = to.angleTo(app.camera.getWorldDirection(V(0, 0, 0))) * 180 / Math.PI;
    assert.ok(off < 20, `it is ${off.toFixed(0)} degrees off centre`);
  });
}

test('"move" moves the selected object and leaves you where you are', () => {
  const o = app.addMiniBoard({ styleKey: 'chalkboard', position: V(0, 5, 0) });
  app.selectObject(o);
  say('move up');
  assert.equal(o.root.position.y, 7);
  near(pose().position, V(...START));
  say('go up');
  seconds(2);
  assert.equal(o.root.position.y, 7);
  near(pose().position, V(0, 5, 5));
  app.deselectObject();
});

test('commands no longer do something else by mistake', () => {
  assert.match(say('go to the board'), /Can't find "board"/);
  assert.equal(app.objects.length, 0, 'it made a board instead');
  say('I think');
  assert.equal(app.getCurrentMode(), 'nav', '"think" turned on ink');
  say('draw');
  assert.equal(app.getCurrentMode(), 'draw');
});

test('a name from someone else\'s file cannot run code in the message', () => {
  const o = app.addMiniBoard({ styleKey: 'chalkboard', position: V(0, 5, 0) });
  o.label = 'x<img src=q onerror=alert(1)>';
  const hud = { classList: { add() {}, remove() {} } };
  const real = document.getElementById;
  document.getElementById = id => (id === 'voice-hud' ? hud : null);
  say('go to x');
  const forName = hud.innerHTML;
  say('<img src=q>');
  document.getElementById = real;
  assert.match(forName, /Going to x/);
  assert.ok(!forName.includes('<img'), 'the name was treated as HTML');
  assert.ok(!hud.innerHTML.includes('<img'), 'the typed words were treated as HTML');
});
