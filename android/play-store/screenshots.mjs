// Takes the Play Store screenshots from the debug app on a running emulator.
//   node screenshots.mjs setup          1080x1920 screen, clean status bar, opens the app
//   node screenshots.mjs <scene> ...    solar, ideas, lesson, draw, timeline. Run setup again before repeating one
//   node screenshots.mjs restore        puts the emulator's screen and status bar back
// Scenes are loaded through the app's own "Load Session", or drawn with touches, so each
// picture is something a user can really have on screen. Use only objects that have a button:
// addShape() knows 20 shapes, but the only one users can add is the sphere. Replaces the debug app's board.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const adb = path.join(process.env.ANDROID_HOME, 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb');
const PKG = 'com.bleuboard.whiteboard4d.debug';
const OUT = path.join(import.meta.dirname, 'graphics');
const sh = (...a) => execFileSync(adb, a, { encoding: 'utf8', timeout: 20000 }).trim();
const wait = ms => new Promise(r => setTimeout(r, ms));
const demo = (...a) => sh('shell', 'am', 'broadcast', '-a', 'com.android.systemui.demo', ...a);

let ws, nextId = 0;
const waiting = new Map();
const send = (method, params = {}) => new Promise((ok, bad) => {
  const id = ++nextId;
  const timer = setTimeout(() => bad(new Error(`${method} got no reply`)), 20000);
  waiting.set(id, m => { clearTimeout(timer); ok(m.result); });
  ws.send(JSON.stringify({ id, method, params }));
});
const js = async expression => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || 'script error');
  return r.result.value;
};
const connect = async () => {
  for (const end = Date.now() + 45000; Date.now() < end; await wait(700)) {
    try {
      sh('forward', 'tcp:9333', `localabstract:webview_devtools_remote_${sh('shell', 'pidof', PKG)}`);
      const [page] = await (await fetch('http://127.0.0.1:9333/json')).json();
      ws = new WebSocket(page.webSocketDebuggerUrl);
      await new Promise((ok, bad) => { ws.onopen = ok; ws.onerror = bad; });
      ws.onmessage = e => { const m = JSON.parse(e.data); waiting.get(m.id)?.(m); waiting.delete(m.id); };
      if (await js(`!!window.__historyProbe && document.fonts.status === 'loaded'`)) return;
    } catch { /* still opening */ }
  }
  throw new Error('the app did not open');
};

// ---- Scenes, in the app's session file format ----
// Each scene has its own stretch of floor (dx).
let ids = 0;
const obj = (type, pos, color, more = {}) => ({ id: ids++, type, pos, color, ...more });
const ball = (pos, color, scale) => obj('shape', pos, color, { label: 'sphere', scale });
const text = (label, pos, color, scale) => obj('text', pos, color, { label, scale });
const curve = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n));
const link = (a, b, ink) => ({ a: a.id, b: b.id, ink });
const TAU = Math.PI * 2;

const scenes = {
  solar: () => ({
    dx: -22,
    objects: [
      text('SOLAR', [0, 16.2, 0], '#fbbf24', 1.2), text('SYSTEM', [0, 14, 0], '#38bdf8', 1),
      ball([-1.6, 9.4, -1], '#ff9d1c', 2), ball([1.9, 11.6, 0], '#f472b6', 0.45), ball([2.6, 8.9, 1], '#22d3ee', 0.75),
      ball([0.6, 6.4, 2], '#ef4444', 0.6), ball([4.1, 6.5, 0], '#a78bfa', 1), ball([-3.2, 7, 2.5], '#34d399', 0.5)
    ],
    camera: [-1.5, 11, 20.5], target: [0, 8.2, 0]
  }),
  ideas() {
    const c = ball([0, 10.4, 0], '#38bdf8', 1.5);
    const n = [ball([-3.4, 13.4, 0], '#f472b6', 0.95), ball([3.4, 13.4, 0], '#a78bfa', 0.95),
      ball([-3.4, 7.4, 0], '#34d399', 0.95), ball([3.4, 7.4, 0], '#fbbf24', 0.95)];
    return {
      dx: -11,
      objects: [c, ...n,
        text('IDEA', [0, 8, 2.2], '#e0f2fe', 0.8),
        text('SKETCH', [-3, 15.6, 0], '#f472b6', 0.6), text('BUILD', [3.2, 15.6, 0], '#a78bfa', 0.6),
        text('TEST', [-3.4, 5.2, 0], '#34d399', 0.6), text('SHARE', [3.2, 5.2, 0], '#fbbf24', 0.6)],
      links: n.map((x, i) => link(c, x, ['#f472b6', '#a78bfa', '#34d399', '#fbbf24'][i])),
      camera: [2.5, 8.5, 20], target: [0, 7.4, 0]
    };
  },
  lesson() {
    const line = (points, color) => ({ points: points.map(([x, y]) => [x, y, 0.07]), brush: 'pen', color, offset: [0, 0, 0] });
    const seg = (a, b, color) => line([a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], b], color);
    const A = [-2.7, -1.3], B = [0.3, -1.3], C = [-2.7, 1.3];
    const strokes = [
      seg(A, B, '#f8fafc'), seg(A, C, '#f8fafc'), seg(C, B, '#fbbf24'),
      seg([-2.7, -0.95], [-2.35, -0.95], '#38bdf8'), seg([-2.35, -0.95], [-2.35, -1.3], '#38bdf8')
    ];
    return {
      dx: 11,
      objects: [obj('mini_board', [0, 9.4, 0], '#38bdf8', { boardStyle: 'chalkboard', strokes }),
        text('a²+b²=c²', [0.9, 10.2, 2.2], '#fbbf24', 0.42),
        text('GEOMETRY', [0, 14, 0], '#38bdf8', 0.8)],
      camera: [-3, 10.5, 15.5], target: [0, 8.8, 0]
    };
  },
  board: () => ({
    dx: 22,
    objects: [obj('mini_board', [0, 9.4, 0], '#38bdf8', { boardStyle: 'glassboard', strokes: [] })],
    camera: [0, 8, 11.5], target: [0, 8, 0]
  })
};

const openScene = async name => {
  const { dx, camera, target, ...session } = scenes[name]();
  for (const o of session.objects) o.pos[0] += dx;
  camera[0] += dx;
  target[0] += dx;
  await js(`(async () => {
    const f = new File([${JSON.stringify(JSON.stringify({ v: 2, ...session }))}], 'scene.json', { type: 'application/json' });
    const d = new DataTransfer(); d.items.add(f);
    const i = document.getElementById('import-input');
    i.files = d.files; i.dispatchEvent(new Event('change'));
    for (let n = 0; n < 60 && window.__historyProbe.objects.length !== ${session.objects.length}; n++) await new Promise(r => setTimeout(r, 150));
    if (window.__historyProbe.objects.length !== ${session.objects.length}) throw new Error('scene has ' + window.__historyProbe.objects.length + ' objects');
  })()`);
  await look(camera, target);
};
const look = (camera, target) => js(`(() => {
  document.querySelector('[data-pov=orbit]').click();
  const { camera, controls } = window.__sceneProbe;
  camera.position.set(${camera}); controls.target.set(${target}); controls.update();
})()`);
const tidy = () => js(`(() => {
  const g = document.getElementById('guide-overlay');
  if (g && getComputedStyle(g).display !== 'none') document.getElementById('guide-skip-btn')?.click();
  const pad = document.getElementById('spatial-dpad');
  if (pad && !pad.classList.contains('hidden')) document.getElementById('btn-toggle-dpad').click();
  document.querySelector('[data-mode=nav]').click();
})()`);
const places = () => js(`window.__historyProbe.objects.map(o => o.root.position.toArray().concat(o.root.quaternion.x, o.root.quaternion.z))`);
const shoot = async name => {
  await wait(1500);
  const before = await places();
  await wait(1500);
  const moved = Math.max(...(await places()).map((now, i) => Math.max(...now.map((v, k) => Math.abs(v - before[i][k])))));
  if (moved > 0.02) throw new Error(`${name}: something moved by ${moved.toFixed(2)}. Objects should stay put.`);
  mkdirSync(OUT, { recursive: true });
  const png = execFileSync(adb, ['exec-out', 'screencap', '-p'], { maxBuffer: 1 << 26, timeout: 20000 });
  writeFileSync(path.join(OUT, `raw-${name}.png`), png);
  console.log(`${name}: ${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`);
};
const stroke = async pts => {
  const p = pts.map(([x, y]) => ({ x: Math.round(x), y: Math.round(y) }));
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [p[0]] });
  for (const q of p.slice(1)) await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [q] });
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await wait(250);
  // The app offers to convert some shapes; its popup would catch the next touch.
  await js(`document.getElementById('btn-conv-dismiss')?.click()`);
};

const steps = {
  async setup() {
    sh('shell', 'wm', 'size', '1080x1920');
    sh('shell', 'wm', 'density', '360');
    sh('shell', 'settings', 'put', 'global', 'sysui_demo_allowed', '1');
    demo('-e', 'command', 'enter');
    demo('-e', 'command', 'clock', '-e', 'hhmm', '1000');
    demo('-e', 'command', 'battery', '-e', 'level', '100', '-e', 'plugged', 'false');
    demo('-e', 'command', 'network', '-e', 'wifi', 'show', '-e', 'level', '4', '-e', 'fully', 'true');
    demo('-e', 'command', 'network', '-e', 'mobile', 'show', '-e', 'level', '4', '-e', 'datatype', 'none', '-e', 'fully', 'true');
    demo('-e', 'command', 'notifications', '-e', 'visible', 'false');
    sh('shell', 'am', 'start', '-n', `${PKG}/com.bleuboard.whiteboard4d.MainActivity`);
    await connect();
    await tidy();
    // Reopen with an empty board: it saves every 5 seconds.
    await js(`document.getElementById('btn-clear').click()`);
    await wait(6000);
    ws.close();
    sh('shell', 'am', 'force-stop', PKG);
    sh('shell', 'am', 'start', '-n', `${PKG}/com.bleuboard.whiteboard4d.MainActivity`);
    await connect();
    await tidy();
    console.log(await js(`innerWidth + 'x' + innerHeight + ' css px'`));
  },
  restore() {
    demo('-e', 'command', 'exit');
    sh('shell', 'settings', 'delete', 'global', 'sysui_demo_allowed');
    sh('shell', 'wm', 'size', 'reset');
    sh('shell', 'wm', 'density', 'reset');
    console.log(sh('shell', 'wm', 'size'));
  },
  async draw() {
    await openScene('board');
    const setInk = c => js(`(() => { const i = document.getElementById('pick-ink'); i.value = '${c}'; for (const e of ['input', 'change']) i.dispatchEvent(new Event(e, { bubbles: true })); })()`);
    await js(`document.querySelector('[data-mode=draw]').click(); document.querySelector('[data-brush=brush]').click()`);
    // A flower drawn on the board, one touch stroke per petal.
    const { x: cx, y: cy, unit } = await js(`(() => {
      const b = window.__historyProbe.objects[0].root, c = window.__sceneProbe.camera;
      const at = dy => { const v = b.position.clone(); v.y += dy; v.project(c); return [(v.x + 1) * innerWidth / 2, (1 - v.y) * innerHeight / 2]; };
      return { x: at(0)[0], y: at(0)[1], unit: at(0)[1] - at(1)[1] };
    })()`);
    const petal = deg => curve(16, t => {
      const a = deg * TAU / 360 + (t - 0.5) * 0.95, r = unit * (0.22 + 1.35 * Math.sin(t * Math.PI));
      return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
    });
    const colours = ['#f472b6', '#fb7185', '#f97316', '#fbbf24', '#34d399', '#22d3ee', '#38bdf8', '#a78bfa'];
    for (let i = 0; i < 8; i++) { await setInk(colours[i]); await stroke(petal(i * 45 - 90)); }
    for (const side of [-1, 1]) {
      await setInk(side < 0 ? '#38bdf8' : '#f472b6');
      await stroke(curve(24, t => [cx + side * unit * (2.05 + 0.75 * t), cy + unit * 0.45 * Math.sin(t * TAU * 2)]));
    }
    console.log('strokes on the board:', await js(`window.__historyProbe.objects[0].strokeGroup.children.length`));
    await shoot('draw');
    await tidy();
  },
  async timeline() {
    // Words placed one after another with the Text tool, so the timeline has real history.
    // A tap has to land on the wall, or the word goes to a default spot.
    await js(`document.getElementById('btn-clear').click()`);
    await look([0, 11, 4], [0, 9.2, -12]);
    for (const [word, y, colour] of [['PLAN', 110, '#f472b6'], ['DRAW', 215, '#fbbf24'], ['BUILD', 320, '#34d399'], ['LAUNCH', 425, '#38bdf8']]) {
      await js(`(() => { document.querySelector('[data-mode=nav]').click(); document.querySelector('[data-mode=text]').click(); const i = document.getElementById('pick-ink'); i.value = '${colour}'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      await stroke([[240, y], [240, y]]);
      await js(`(() => { const i = document.getElementById('text-input'); i.value = '${word}'; document.getElementById('btn-text-submit').click(); })()`);
      await wait(1200);
    }
    const high = (await places()).map(p => p[1]);
    if (high.some((y, i) => i && y > high[i - 1] - 1.5)) throw new Error('timeline: a word landed in the wrong place: ' + high);
    await tidy();
    await js(`document.getElementById('timeline-4d').style.display === 'none' && document.getElementById('btn-4d').click()`);
    await js(`(() => {
      const s = document.getElementById('tl-scrubber'), n = document.getElementById('tl-count-lbl');
      for (let v = 0; v <= 100; v++) { s.value = v; s.dispatchEvent(new Event('input')); if (parseInt(n.textContent) >= 3) break; }
    })()`);
    console.log(await js(`document.getElementById('tl-count-lbl').textContent`));
    await shoot('timeline');
  }
};
for (const name of ['solar', 'ideas', 'lesson']) steps[name] = async () => { await openScene(name); await shoot(name); };

for (const name of process.argv.slice(2)) {
  if (!['setup', 'restore'].includes(name) && !ws) await connect();
  await steps[name]();
}
ws?.close();
process.exit(0);
