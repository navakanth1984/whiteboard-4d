// Pictures and models from outside must show in their own colours.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';

const src = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../../v2/src');
const read = f => fs.readFileSync(path.join(src, f), 'utf8');

test('every picture, video and drawn card is marked as being in colour', () => {
  const missed = fs.readdirSync(src, { recursive: true }).filter(f => f.endsWith('.js')).flatMap(f =>
    [...read(f).matchAll(/(.{0,12})new THREE\.(CanvasTexture|VideoTexture)\(/g)].filter(m => !m[1].endsWith('inColour(')).map(() => f));
  assert.deepEqual(missed, []);
  assert.match(read('objects/media.js'), /TextureLoader\(\)\.load\(url, tex => \{[\s\S]{0,200}inColour\(tex\)/);
});

test('three.js still has the place where the brightness curve goes', () => {
  // tone.js swaps this line. If an update changes it, very bright light would be cut off flat.
  const line = read('core/tone.js').match(/const NONE = '(.*)';/)[1];
  assert.ok(THREE.ShaderChunk.tonemapping_pars_fragment.includes(line));
});

test('the curve leaves ordinary colours alone and never goes past white', () => {
  const start = +read('core/tone.js').match(/const START = ([\d.]+)/)[1], room = 1 - start;
  const curve = p => (p <= start ? p : 1 - room * room / (p + room - start));
  assert.ok(start >= 0.8, 'photos would be changed');
  assert.ok(Math.abs(curve(start + 1e-6) - start) < 1e-5, 'there is a step in it');
  let last = 0;
  for (let p = 0; p < 50; p += 0.05) { const v = curve(p); assert.ok(v >= last && v <= 1); last = v; }
});

test('colours are turned into screen colours after the glow and before the vision effects', () => {
  const s = read('core/scene.js'), at = ['addPass(bloomPass)', 'addPass(new OutputPass())', "['thermal', FLIRThermalShader]"].map(t => s.indexOf(t));
  assert.ok(at[0] > 0 && at[0] < at[1] && at[1] < at[2], `order: ${at}`);
});
