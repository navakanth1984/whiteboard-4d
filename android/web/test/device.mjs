// Checks a debug build on a running emulator or phone.
//   node test/device.mjs <path to app-debug.apk> [pattern, to run only the checks whose names match]
// Uses only the app's own debug data; it reinstalls the debug app to start clean.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const adb = path.join(process.env.ANDROID_HOME, 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb');
const PKG = 'com.bleuboard.whiteboard4d.debug';
const PORT = 9333;
const sh = (...a) => execFileSync(adb, a, { encoding: 'utf8', timeout: 60000 }).trim();
const tryShell = (...a) => { try { return sh('shell', ...a); } catch { return ''; } };
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (what, fn, ms = 60000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = await Promise.resolve().then(fn).catch(() => null);
    if (v) return v;
    await wait(400);
  }
  throw new Error(`timed out waiting for ${what}`);
};
const focus = () => (tryShell('dumpsys', 'window').match(/mCurrentFocus=.*/) || [''])[0];

const results = [];
const only = process.argv[3];
const check = async (name, fn) => {
  if (only && !new RegExp(only).test(name) && !name.startsWith('starts')) return;
  try {
    const detail = await fn();
    results.push(true);
    console.log(`PASS  ${name}${detail ? `  (${detail})` : ''}`);
  } catch (e) {
    results.push(false);
    console.log(`FAIL  ${name}\n      ${e.message}`);
  }
};
const must = (ok, message) => { if (!ok) throw new Error(message); };

let ws, nextId = 0;
const waiting = new Map();
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++nextId;
  const timer = setTimeout(() => reject(new Error(`${method} got no reply`)), 15000);
  waiting.set(id, m => { clearTimeout(timer); resolve(m.result); });
  ws.send(JSON.stringify({ id, method, params }));
});
const js = async (expression, userGesture = false) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || 'script error');
  return r.result.value;
};
const launch = () => sh('shell', 'am', 'start', '-n', `${PKG}/com.bleuboard.whiteboard4d.MainActivity`);
const start = async () => {
  launch();
  ws?.close();
  await until('the app page', async () => {
    const pid = tryShell('pidof', PKG);
    // Android can close a freshly installed app while it finishes the install.
    if (!pid) { launch(); await wait(3000); return null; }
    sh('forward', `tcp:${PORT}`, `localabstract:webview_devtools_remote_${pid}`);
    const [page] = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
    if (!page?.url.includes('index.html')) return null;
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((ok, bad) => { ws.onopen = ok; ws.onerror = bad; });
    ws.onmessage = e => { const m = JSON.parse(e.data); waiting.get(m.id)?.(m); waiting.delete(m.id); };
    return true;
  });
  await until('the board to start', () => js('!!window.__historyProbe'));
};
const stop = () => sh('shell', 'am', 'force-stop', PKG);
const types = () => js('window.__historyProbe.objects.map(o => o.type).join()');
const draw = async (dy = 0) => {
  // Tapping Ink while it is on turns it off, and a "convert" popup would catch the next touch.
  await js(`document.getElementById('btn-conv-dismiss')?.click(); if (window.__currentMode !== 'draw') document.querySelector('[data-mode=draw]').click()`, true);
  await wait(500);
  const pt = i => ({ x: 90 + i * 14, y: Math.round(330 + dy + 40 * Math.sin(i / 2)) });
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pt(0)] });
  for (let i = 1; i < 14; i++) {
    await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [pt(i)] });
    await wait(40);
  }
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await wait(1200);
};
const tapOn = async (what, isIt) => {
  tryShell('uiautomator', 'dump', '/sdcard/bleu-ui.xml');
  const ui = tryShell('cat', '/sdcard/bleu-ui.xml');
  tryShell('rm', '/sdcard/bleu-ui.xml');
  const node = ui.split('>').find(isIt);
  must(node, `no ${what} button found`);
  const [x1, y1, x2, y2] = node.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/).slice(1).map(Number);
  sh('shell', 'input', 'tap', String((x1 + x2) >> 1), String((y1 + y2) >> 1));
};
const back = async () => { sh('shell', 'input', 'keyevent', '4'); await wait(1500); };

// A device that has just started is too busy to test: installs fail and launches time out.
const settle = after => until(`the device to settle after ${after}`, async () => {
  const load = parseFloat(tryShell('cat', '/proc/loadavg'));
  if (load < 4) return true;
  await wait(5000);
}, 300000);
await settle('starting');
tryShell('pm', 'uninstall', PKG);
sh('install', process.argv[2]);
// Installing makes it busy again, and Android then kills the app for starting too slowly.
await wait(10000);
await settle('installing');
// First launch is offline, so nothing can come from an earlier cache.
sh('shell', 'cmd', 'connectivity', 'airplane-mode', 'enable');
try {
  await check('starts with no network on first launch', async () => { await wait(1500); await start(); });
  await check('does not ask for camera or microphone at launch', async () => {
    await wait(2500);
    const front = focus();
    must(!/GrantPermissions/.test(front), 'a permission prompt is on screen');
    must(front.includes(PKG), `the app is not in front, so this proves nothing: ${front}`);
  });
  await check('back button closes the guide', async () => {
    await until('the guide', () => js(`getComputedStyle(document.getElementById('guide-overlay')).display !== 'none'`));
    await back();
    must(await js(`getComputedStyle(document.getElementById('guide-overlay')).display === 'none'`), 'the guide is still open');
  });
  await check('Copilot is not in the app', async () => {
    must(!(await js(`!!document.getElementById('btn-copilot') || /copilot/i.test(document.body.innerText + document.body.textContent)`)), 'Copilot is still mentioned');
  });
  await check('icons load without a network', () =>
    until('the icon font', () => js(`[...document.fonts].some(f => /Material Symbols/.test(f.family) && f.status === 'loaded')`)).then(() => ''));
  await check('draws with touch', async () => { await draw(); must(/stroke/.test(await types()), 'no stroke was made'); });
  await check('drawings stay where they were drawn', async () => {
    await draw(-60);
    await draw(-120);
    await wait(10000);
    // An untouched stroke's root never leaves the origin; its points hold the position.
    const off = await js(`window.__historyProbe.objects.filter(o => o.type === 'stroke')
      .map(o => Math.max(...[...o.root.position.toArray(), o.root.rotation.x, o.root.rotation.y, o.root.rotation.z].map(Math.abs)))`);
    must(off.length >= 3, `test setup: only ${off.length} strokes were drawn`);
    must(Math.max(...off) < 0.001, `untouched strokes moved or turned by ${off.map(n => n.toFixed(2))}`);
  });
  await check('phone controls do not overlap or leave the screen', async () => {
    const bad = await js(`(() => {
      const ids = ['topbar','bottombar','pov-dock','spatial-dpad','holomap-radar-widget','brush-picker','hud','stroke-assist-popup'];
      const boxes = ids.map(id => [id, document.getElementById(id)]).filter(([, e]) => e && getComputedStyle(e).display !== 'none')
        .map(([id, e]) => [id, e.getBoundingClientRect()]);
      const out = boxes.filter(([, r]) => r.left < 0 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1).map(([id]) => id + ' leaves the screen');
      boxes.forEach(([a, r], i) => boxes.slice(i + 1).forEach(([b, s]) => {
        if (r.left < s.right && s.left < r.right && r.top < s.bottom && s.top < r.bottom) out.push(a + ' overlaps ' + b);
      }));
      return boxes.length < 6 ? 'only ' + boxes.length + ' controls found' : out.join(', ');
    })()`);
    must(!bad, bad);
  });
  await check('the drawing is still there after the app is killed', async () => {
    await wait(5500);
    stop();
    await start();
    await until('the drawing to come back', async () => /stroke/.test(await types()), 30000);
  });
  await check('leaving the app saves at once', async () => {
    await js(`document.querySelector('[data-mode=nav]').click()`, true);
    const before = await js('window.__historyProbe.objects.length');
    await draw();
    must(await js('window.__historyProbe.objects.length') === before + 1, 'test setup: the second stroke was not drawn');
    sh('shell', 'input', 'keyevent', '3');
    await wait(1500);
    stop();
    await start();
    await until('both drawings', async () => await js('window.__historyProbe.objects.length') === before + 1, 30000);
  });
  const facing = () => js(`(() => { const c = window.__sceneProbe.camera, v = c.position.clone(); c.getWorldDirection(v); return Math.atan2(v.x, -v.z) * 180 / Math.PI + 0; })()`); // + 0: a reply of -0 arrives as undefined
  const apart = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
  const swipe = async (from, to, y = 300) => {
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: from, y }] });
    for (let i = 1; i <= 8; i++) await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: Math.round(from + (to - from) * i / 8), y }] });
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await wait(1500);
  };
  const emptyBoard = view => js(`document.getElementById('guide-skip-btn').click(); document.getElementById('btn-clear').click(); document.querySelector('[data-mode=nav]').click(); document.querySelector('[data-pov=${view}]').click(); document.getElementById('btn-reset').click()`, true);
  await check('drawing does not turn the view', async () => {
    for (const view of ['tps', 'fps']) {
      await emptyBoard(view);
      await wait(1500);
      const before = await facing();
      await draw();
      must(await types() === 'stroke', 'test setup: nothing was drawn');
      const turned = apart(await facing(), before);
      must(turned < 1, `one stroke turned the ${view} view by ${turned.toFixed(0)} degrees`);
    }
  });
  await check('dragging an object moves it and does not turn the view', async () => {
    await emptyBoard('tps');
    await wait(1500);
    await js(`(() => {
      const cam = window.__sceneProbe.camera, dir = cam.position.clone();
      cam.getWorldDirection(dir);
      const board = { id: 1, type: 'mini_board', boardStyle: 'chalkboard', color: '#38bdf8', strokes: [], pos: cam.position.clone().addScaledVector(dir, 9).toArray() };
      const d = new DataTransfer();
      d.items.add(new File([JSON.stringify({ v: 2, objects: [board] })], 'board.json'));
      const input = document.getElementById('import-input');
      input.files = d.files;
      input.dispatchEvent(new Event('change'));
    })()`);
    await until('the board', async () => await types() === 'mini_board', 8000);
    const where = () => js(`window.__historyProbe.objects[0].root.position.toArray()`);
    const [before, from] = [await facing(), await where()];
    const middle = await js('[innerWidth / 2, innerHeight / 2].map(Math.round)');
    await swipe(middle[0], middle[0] + 90, middle[1]);
    const to = await where();
    must(Math.hypot(...to.map((v, i) => v - from[i])) > 0.5, 'test setup: the object was not dragged');
    const turned = apart(await facing(), before);
    must(turned < 1, `dragging turned the view by ${turned.toFixed(0)} degrees`);
  });
  await check('swiping turns the view, and the forward arrow goes where you look', async () => {
    for (const view of ['tps', 'fps']) {
      await emptyBoard(view);
      await wait(1500);
      const start = await facing();
      await swipe(320, 96);
      await swipe(320, 96);
      const look = await facing();
      must(apart(look, start) > 60, `two swipes turned the ${view} view by only ${apart(look, start).toFixed(0)} degrees`);
      const at = () => js(`[window.__gamerTelemetry.pos.x, window.__gamerTelemetry.pos.z]`);
      const [x1, z1] = await at();
      await js(`document.getElementById('dpad-up').dispatchEvent(new PointerEvent('pointerdown'))`);
      await wait(700);
      await js(`document.getElementById('dpad-up').dispatchEvent(new PointerEvent('pointerup'))`);
      await wait(500);
      const [x2, z2] = await at();
      must(Math.hypot(x2 - x1, z2 - z1) > 1, `forward did not move you in the ${view} view`);
      const off = apart(Math.atan2(x2 - x1, -(z2 - z1)) * 180 / Math.PI, look);
      must(off < 10, `after turning, forward goes ${off.toFixed(0)} degrees away from where you look (${view})`);
    }
    await emptyBoard('tps');
  });
  await check('the command box takes typing and moves you', async () => {
    await emptyBoard('tps');
    await wait(1200);
    const at = () => js(`Object.values(window.__gamerTelemetry.pos).slice(0, 3)`);
    const [x, y, z] = await at();
    const spot = await js(`(() => {
      const b = document.getElementById('btn-command'), r = b.getBoundingClientRect(), p = [r.x + r.width / 2, r.y + r.height / 2];
      return b.contains(document.elementFromPoint(...p)) ? p.map(Math.round) : null;
    })()`);
    must(spot, 'the command button is covered or off screen');
    const tap = async ([px, py]) => {
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: px, y: py }] });
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    await tap(spot);
    await until('the box to take typing', () => js(`document.activeElement.id === 'command-input'`), 5000);
    // Not through the on-screen keyboard: the first time it opens in a new install, Google's
    // keyboard may cover the app with its own stylus lesson. This enters text the way it does.
    await send('Input.insertText', { text: 'go up and forward 8' });
    must(await js(`document.getElementById('command-input').value`) === 'go up and forward 8', 'the box did not take the words');
    for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...(type === 'keyDown' && { text: '\r' }) });
    await until('the move to finish', async () => { const [, y2] = await at(); await wait(500); return y2 > y + 1 && (await at())[1] === y2; }, 10000);
    const [x2, y2, z2] = await at();
    const half = 8 / Math.SQRT2;
    must(Math.abs(y2 - y - half) < 0.1 && Math.abs(z - z2 - half) < 0.1 && Math.abs(x2 - x) < 0.1, `moved by ${[x2 - x, y2 - y, z2 - z].map(n => n.toFixed(1))}`);
    await js(`document.getElementById('btn-command').click()`, true);
    await emptyBoard('tps');
  });
  const pickAndPlace = async kinds => {
    await js(`document.getElementById('guide-skip-btn').click()`, true);
    const tap = async ([x, y]) => {
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    for (const [mode, type] of kinds) {
      must(await js(`!!document.querySelector('[data-mode=${mode}]')`), `there is no ${mode} button`);
      await js(`document.getElementById('btn-clear').click(); document.querySelector('[data-mode=nav]').click(); document.querySelector('[data-mode=${mode}]').click()`, true);
      await wait(600);
      if (mode !== 'block') await tap(await js(`(() => { const r = document.querySelector('#pal-grid .pal-item').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2].map(Math.round); })()`));
      // The longest stretch of open board down the middle of the screen, while the panel is up.
      const [top, bottom] = await js(`(() => {
        let best = [0, 0], from = -1;
        for (let y = 0; y <= innerHeight; y += 4) {
          const open = y < innerHeight && document.elementFromPoint(innerWidth / 2, y)?.id === 'c';
          if (open && from < 0) from = y;
          if (!open && from >= 0) { if (y - from > best[1] - best[0]) best = [from, y]; from = -1; }
        }
        return best;
      })()`);
      must(bottom - top >= 150, `the ${mode} panel leaves only ${bottom - top} px of board to tap`);
      await tap([await js('Math.round(innerWidth / 2)'), Math.round((top + bottom) / 2)]);
      await until(`the ${mode} to be placed`, async () => await types() === type, 8000);
    }
    return tap;
  };
  await check('cards, boards, nodes and 3D scans can be picked and placed by touch', async () => {
    await pickAndPlace([['card', 'card'], ['board', 'mini_board'], ['icon', 'icon'], ['splat', 'splat']]);
  });
  await check('shapes, stickers and blocks can be picked and placed by touch, and blocks stack', async () => {
    const tap = await pickAndPlace([['shape', 'shape'], ['sticker', 'sticker'], ['block', 'block']]);
    must(await js('window.__currentMode') === 'block', 'the block tool turned itself off');
    await js(`document.querySelector('[data-mode=shape]').click()`, true);
    const columns = await js(`new Set([...document.querySelectorAll('#pal-grid .pal-item')].map(e => Math.round(e.getBoundingClientRect().x))).size`);
    must(columns >= 3, `the shapes are in ${columns} column(s), too long a list to scroll`);
    const at = () => js(`window.__historyProbe.objects.map(o => o.root.position.toArray())`);
    const [[, , depth]] = await at();
    must(depth !== -12, 'the block is stuck in the back wall'); // the middle of the screen shows the wall
    await emptyBoard('tps');
    await wait(1500);
    await js(`document.querySelector('[data-mode=block]').click()`, true);
    const floor = await js(`(() => {
      const { camera } = window.__sceneProbe, p = camera.position.clone().set(0, 0, 0).project(camera);
      return [(p.x + 1) * innerWidth / 2, (1 - p.y) * innerHeight / 2].map(Math.round);
    })()`);
    must(await js(`document.elementFromPoint(${floor}).id`) === 'c', 'test setup: the floor is covered');
    await tap(floor);
    await until('a block on the floor', async () => await types() === 'block', 8000);
    // Tap the middle of its top, where it shows on the screen.
    await tap(await js(`(() => {
      const { camera } = window.__sceneProbe, p = window.__historyProbe.objects[0].root.position.clone();
      p.y += 0.5; p.project(camera);
      return [(p.x + 1) * innerWidth / 2, (1 - p.y) * innerHeight / 2].map(Math.round);
    })()`));
    await until('the second block', async () => await types() === 'block,block', 8000);
    const [a, b] = await at();
    must(a[1] === 0.5, `the first block is centred at height ${a[1]}, not standing on the floor`);
    must(b.join() === [a[0], a[1] + 1, a[2]].join(), `the second block went to ${b} instead of on top of ${a}`);
    await js(`document.querySelector('[data-mode=nav]').click()`, true);
  });
  await check('ink still shows where a deleted board stood', async () => {
    // The guide covers the board on a first launch, when this check runs alone.
    await js(`document.getElementById('guide-skip-btn').click()`, true);
    // Orbit view: in the others, drawing also turns the camera, so the second stroke would miss.
    await js(`document.querySelector('[data-pov=orbit]').click()`, true);
    await wait(1000);
    // Load a board straight in front of the camera, through the app's own Load Session.
    await js(`(async () => {
      const cam = window.__sceneProbe.camera, dir = cam.position.clone();
      cam.getWorldDirection(dir);
      const board = { id: 1, type: 'mini_board', boardStyle: 'chalkboard', color: '#38bdf8', strokes: [], pos: cam.position.clone().addScaledVector(dir, 6).toArray() };
      const d = new DataTransfer();
      d.items.add(new File([JSON.stringify({ v: 2, objects: [board] })], 'board.json'));
      const input = document.getElementById('import-input');
      input.files = d.files;
      input.dispatchEvent(new Event('change'));
    })()`);
    await until('the board', async () => await types() === 'mini_board', 8000);
    const look = () => js(`window.__sceneProbe.camera.matrixWorld.elements.map(n => n.toFixed(2)).join()`);
    const before = await look();
    await draw();
    must(await js(`window.__historyProbe.objects[0].strokeGroup.children.length`) === 1, 'test setup: the ink missed the board');
    await js(`window.__selectObject(window.__historyProbe.objects[0]); document.getElementById('btn-gizmo-delete').click()`, true);
    must(await types() === '', 'the board was not deleted');
    must(await look() === before, 'test setup: the camera moved, so the ink would miss the spot');
    await draw();
    must(await types() === 'stroke', 'the ink vanished');
    await js(`document.querySelector('[data-pov=tps]').click()`, true);
  });
  await check('Save Session opens the save screen and writes a file', async () => {
    const name = 'bleuboard-session';
    await js(`document.getElementById('btn-export').click()`, true);
    await until('the save screen', () => /documentsui/i.test(focus()), 30000);
    await wait(1500);
    const listed = () => tryShell('ls', '/sdcard/Download').split('\n').filter(f => f.startsWith(name)).length;
    const before = listed();
    await tapOn('Save', n => /text="save"/i.test(n) && /Button/.test(n));
    await until('the saved file', () => listed() > before, 30000);
    const file = sh('shell', 'ls', '-t', '/sdcard/Download').split('\n').find(f => f.startsWith(name)).trim();
    // The file appears before Android has finished writing it.
    const saved = await until('complete JSON in the saved file',
      () => JSON.parse(sh('shell', 'cat', `"/sdcard/Download/${file}"`)), 15000);
    sh('shell', 'rm', `"/sdcard/Download/${file}"`);
    must(saved.objects.some(o => o.type === 'stroke'), 'the saved file has no drawing in it');
    return file;
  });
  await check('Load Session opens the file picker, and still works after cancelling', async () => {
    await until('the app', () => focus().includes(PKG));
    for (let i = 0; i < 2; i++) {
      await js(`document.getElementById('btn-import').click()`, true);
      await until('the file picker', () => /documentsui/i.test(focus()), 30000);
      await back();
      await until('the app', () => focus().includes(PKG), 8000);
    }
  });
  await check('imports a GeoJSON map with the file picker, and flies to a place on it', async () => {
    await emptyBoard('tps');
    const name = 'bleu-check.geojson';
    const file = path.join(os.tmpdir(), name);
    const at = (label, type, coordinates) => ({ type: 'Feature', properties: { name: label }, geometry: { type, coordinates } });
    fs.writeFileSync(file, JSON.stringify({ type: 'FeatureCollection', features: [
      at('Hyderabad', 'Point', [78.49, 17.39]), at('Warangal', 'Point', [79.59, 17.97]), at('Road', 'LineString', [[78.49, 17.39], [79.59, 17.97]]),
      at('Area', 'Polygon', [[[78, 17], [80, 17], [80, 19], [78, 19], [78, 17]]])] }));
    sh('push', file, `/sdcard/Download/${name}`);
    fs.rmSync(file);
    try {
      await js(`document.getElementById('btn-import-map').click()`, true);
      await until('the file picker', () => /documentsui/i.test(focus()), 30000);
      await wait(2000);
      await tapOn(name, n => n.includes(`text="${name}"`));
      await until('the map', async () => await types() === 'geo_map', 15000);
    } finally {
      sh('shell', 'rm', `/sdcard/Download/${name}`);
    }
    const pose = () => js(`JSON.stringify(window.__gamerTelemetry.pos)`);
    const settle = async () => { let a; do { a = await pose(); await wait(700); } while (a !== await pose()); };
    await settle();
    const result = await js(`window.__voiceCommandsProbe.execute('go to warangal').actionTaken`);
    must(result === 'Going to Warangal', result);
    await settle();
    const gap = await js(`(() => { const o = window.__historyProbe.objects[0], p = o.root.position.clone(); o.places.find(x => x.label === 'Warangal').root.getWorldPosition(p); return p.distanceTo(window.__gamerTelemetry.pos); })()`);
    must(gap < 8, `stopped ${gap.toFixed(1)} away from the place`);
  });
  await check('plots a formula from the Utilities button, with no network', async () => {
    await emptyBoard('tps');
    await js(`document.getElementById('btn-graph').click()`, true);
    await until('the box to take typing', () => js(`document.activeElement.id === 'command-input'`), 5000);
    must(await js(`document.getElementById('command-input').value`) === 'graph z = ', 'the box does not start the formula');
    await send('Input.insertText', { text: 'sin(x) * cos(y)' });
    for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...(type === 'keyDown' && { text: '\r' }) });
    await until('the graph', async () => await types() === 'graph', 5000);
    must(await js(`window.__historyProbe.objects[0].formula`) === 'z = sin(x) * cos(y)', 'the wrong formula was plotted');
    await js(`document.getElementById('btn-command').click()`, true);
  });
  const press = async sel => {
    // Android ignores a tap while the toolbar is still scrolling.
    await js(`document.querySelector('${sel}').scrollIntoView({ block: 'nearest', inline: 'center' })`);
    await wait(600);
    const spot = await js(`(() => {
      const b = document.querySelector('${sel}');
      const r = b.getBoundingClientRect(), p = [r.x + r.width / 2, r.y + r.height / 2];
      return !b.disabled && b.contains(document.elementFromPoint(...p)) ? p.map(Math.round) : null;
    })()`);
    must(spot, `${sel} is off, covered or off screen`);
    // No movement: with any, Android takes it for a scroll and presses nothing.
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: spot[0], y: spot[1] }] });
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await wait(500);
  };
  await check('Erase, Undo and Redo work by touch', async () => {
    await emptyBoard('orbit');
    await wait(1200);
    await js(`(async () => {
      const cam = window.__sceneProbe.camera, dir = cam.position.clone();
      cam.getWorldDirection(dir);
      const d = new DataTransfer();
      d.items.add(new File([JSON.stringify({ v: 2, objects: [{ id: 1, type: 'mini_board', boardStyle: 'chalkboard', color: '#38bdf8', strokes: [], pos: cam.position.clone().addScaledVector(dir, 6).toArray() }] })], 'board.json'));
      const input = document.getElementById('import-input');
      input.files = d.files;
      input.dispatchEvent(new Event('change'));
    })()`);
    await until('the board', async () => await types() === 'mini_board', 8000);
    must(await js(`document.getElementById('btn-undo').disabled && document.getElementById('btn-redo').disabled`), 'a board just opened has something to undo');
    await draw();
    const ink = () => js(`window.__historyProbe.objects[0]?.strokeGroup.children.length`);
    must(await ink() === 1, 'test setup: the ink missed the board');
    await press('[data-mode=erase]');
    // On the line that was drawn: draw() passes through (90, 330).
    must(await js(`document.elementFromPoint(104, 349).id`) === 'c', 'something covers the ink while Erase is on');
    await swipe(104, 104, 349);
    must(await ink() === 0, 'erase did not take the ink off the board');
    must(await types() === 'mini_board', 'erase took the whole board');
    must(await js(`(() => { const b = document.getElementById('btn-undo'), r = b.getBoundingClientRect(); return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); })()`), 'Undo is out of reach while Erase is in view');
    await press('#btn-undo');
    must(await ink() === 1, 'undo did not bring the ink back');
    await swipe(...(await js('[innerWidth / 2, innerWidth / 2, Math.round(innerHeight / 2) + 40]')).map(Math.round));
    must(await types() === '', 'erase did not take the board');
    await press('#btn-undo');
    must(await types() === 'mini_board' && await ink() === 1, 'undo did not bring the board and its ink back');
    await press('#btn-redo');
    must(await types() === '', 'redo did nothing');
    await js(`document.querySelector('[data-mode=nav]').click()`, true);
  });
  await check('a tapped object can be copied, coloured, mirrored and snapped by touch', async () => {
    await emptyBoard('tps');
    await wait(1500);
    await js(`document.querySelector('[data-mode=block]').click()`, true);
    const spot = (x, y, z) => js(`(() => {
      const { camera } = window.__sceneProbe, p = camera.position.clone().set(${x}, ${y}, ${z}).project(camera);
      return [(p.x + 1) * innerWidth / 2, (1 - p.y) * innerHeight / 2].map(Math.round);
    })()`);
    const tap = async ([x, y]) => {
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await wait(800);
    };
    await tap(await spot(0, 0, -4));
    must(await types() === 'block', 'test setup: no block was placed');
    await js(`document.querySelector('[data-mode=nav]').click()`, true);
    const [x, y, z] = await js(`window.__historyProbe.objects[0].root.position.toArray()`);
    await tap(await spot(x, y, z));
    must(await js(`!!document.getElementById('btn-obj-copy')`), 'there is no Copy button');
    const cramped = await js(`[...document.querySelectorAll('.obj-dock-btn')].filter(b => {
      const r = b.getBoundingClientRect();
      return r.left < 0 || r.right > innerWidth || r.width < 34 || r.height < 40 || b.scrollWidth > b.clientWidth + 1 || !b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    }).map(b => b.id + ' ' + Math.round(b.getBoundingClientRect().width)).join(', ')`);
    must(!cramped, `these can't be tapped or read: ${cramped}`);
    must(await js(`document.elementFromPoint(${await spot(x, y, z)})?.id`) === 'c', 'the toolbar hides the object');
    const over = await js(`(() => {
      document.getElementById('btn-command').click();
      const [a, b] = ['command-box', 'object-action-dock'].map(id => document.getElementById(id).getBoundingClientRect());
      document.getElementById('btn-command').click();
      return a.height > 0 && b.height > 0 ? a.bottom > b.top && b.bottom > a.top : 'one of them is not showing';
    })()`);
    must(over === false, `the toolbar and the command box overlap: ${over}`);
    await press('#btn-obj-copy');
    must(await types() === 'block,block', 'Copy made no copy');
    const colour = i => js(`window.__historyProbe.objects[${i}].root.children[0].material.color.getHexString()`);
    const was = await colour(1);
    await js(`document.getElementById('pick-ink').value = '#ff8800'`);
    await press('#btn-obj-colour');
    must(await colour(1) === 'ff8800' && await colour(0) === was, 'Colour did not change just the copy');
    await press('#btn-obj-mirror');
    must(await js(`Math.min(...window.__historyProbe.objects[1].root.scale.toArray())`) === -1, 'Mirror did nothing');
    await press('#btn-obj-snap');
    must(await js(`document.getElementById('btn-obj-snap').getAttribute('aria-pressed')`) === 'true', 'Snap did not turn on');
    await press('#btn-obj-snap');
    for (let i = 0; i < 3; i++) await press('#btn-undo');
    must(await types() === 'block', 'Undo did not take back the mirror, the colour and the copy');
  });
  await check('parts can be grouped, saved to My Models, and placed again after a restart', async () => {
    const tap = async ([x, y]) => {
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await wait(800);
    };
    const spot = (x, y, z) => js(`(() => {
      const { camera } = window.__sceneProbe, p = camera.position.clone().set(${x}, ${y}, ${z}).project(camera);
      return [(p.x + 1) * innerWidth / 2, (1 - p.y) * innerHeight / 2].map(Math.round);
    })()`);
    const partSpot = async i => spot(...await js(`window.__historyProbe.objects[${i}].root.position.toArray()`));
    const frames = () => js(`window.__historyProbe.objects[0].root.parent.children.filter(c => c.type === 'BoxHelper').length`);
    await emptyBoard('tps');
    await wait(1500);
    await js(`document.querySelector('[data-mode=block]').click()`, true);
    await tap(await spot(0, 0, -4));
    await tap(await spot(2, 0, -4));
    must(await types() === 'block,block', 'test setup: two blocks were not placed');
    await js(`document.querySelector('[data-mode=nav]').click()`, true);
    await tap(await partSpot(0));
    must(await js(`!!document.getElementById('btn-obj-group')`), 'there is no Group button');
    await press('#btn-obj-group');
    await tap(await partSpot(1));
    must(await frames() === 2, `${await frames()} parts are framed, not 2`);
    await press('#btn-gizmo-close');
    must(await frames() === 0 && await types() === 'block,block', 'closing the toolbar did not stop the picking');
    await tap(await partSpot(0));
    await press('#btn-obj-group');
    await tap(await partSpot(1));
    await press('#btn-obj-group');
    must(await types() === 'group' && await frames() === 0, 'Done did not make one object');
    await press('#btn-obj-keep');
    await until('the model to be saved', () => js(`/Saved as/.test(document.getElementById('obj-dock-label').textContent)`), 8000);
    await press('#btn-obj-group');
    must(await types() === 'block,block', 'Ungroup did not take it apart');
    await press('#btn-undo');
    must(await types() === 'group', 'Undo did not put it together again');

    await emptyBoard('tps');
    await wait(6500); // autosave
    stop();
    await start();
    await wait(1500);
    must(await types() === '', 'test setup: the board is not empty');
    await press('[data-mode=mine]');
    await until('the saved model', () => js(`document.querySelectorAll('#pal-grid .pal-model').length === 1`), 8000);
    // A picture of nothing would be one flat colour.
    const colours = await js(`(async () => {
      const img = document.querySelector('.pal-model img');
      if (!img) return 0;
      await img.decode();
      const c = document.createElement('canvas'); c.width = c.height = 32;
      const x = c.getContext('2d'); x.drawImage(img, 0, 0, 32, 32);
      const d = x.getImageData(0, 0, 32, 32).data, seen = new Set();
      for (let i = 0; i < d.length; i += 4) seen.add([d[i] >> 4, d[i + 1] >> 4, d[i + 2] >> 4].join());
      return seen.size;
    })()`);
    must(colours >= 4, `the picture of the model shows nothing (${colours} colours)`);
    await tap(await spot(0, 0, -4));
    await until('the model on the board', async () => await types() === 'group', 8000);
    must(await js(`window.__historyProbe.objects[0].parts.length`) === 2, 'a part is missing');
    await press('[data-mode=mine]');
    await until('the picker', () => js(`!!document.querySelector('.pal-drop')`), 8000);
    await press('.pal-drop');
    must(await js(`document.querySelectorAll('.pal-model').length`) === 1, 'one tap deleted the model');
    await press('.pal-drop');
    await until('the model to go', () => js(`!document.querySelector('.pal-model') && !!document.querySelector('.pal-note')`), 8000);
    must(await types() === 'group', 'deleting the saved model took the one on the board');
    await js(`document.querySelector('[data-mode=nav]').click()`, true);
  });
  await check('inserts a 3D model with the file picker, and keeps it after a restart', async () => {
    await emptyBoard('tps');
    const name = 'bleu-rocket.glb';
    sh('push', path.join(import.meta.dirname, 'rocket.glb'), `/sdcard/Download/${name}`);
    try {
      await js(`document.getElementById('btn-model').click()`, true);
      await until('the file picker', () => /documentsui/i.test(focus()), 30000);
      await wait(2000);
      await tapOn(name, n => n.includes(`text="${name}"`));
      await until('the model', async () => await types() === 'model', 20000);
    } finally {
      sh('shell', 'rm', `/sdcard/Download/${name}`);
    }
    await wait(6500); // autosave
    stop();
    await start();
    await until('the model to come back', async () => await types() === 'model', 30000);
    must(await js(`window.__historyProbe.objects[0].label`) === 'bleu-rocket', 'the name was lost');
  });
  await check('no control is shown that does nothing', async () => {
    const shown = await js(`['btn-motion-toggle', 'btn-share-link', 'btn-audio-rec', 'utils-tab', 'pick-wall', 'pick-floor', 'size-hud', 'orbit-panel']
      .filter(id => { const e = document.getElementById(id); return e && getComputedStyle(e).display !== 'none'; }).join(', ')`);
    must(!shown, shown);
  });
  await check('asks for the microphone when Presentation is tapped', async () => {
    await js(`document.getElementById('btn-rec').click()`, true);
    await until('the permission prompt', () => /GrantPermissions/.test(focus()), 30000);
    await back();
  });
  await check('Voice shows a refused microphone, asks again, listens when allowed, and turns off', async () => {
    await until('the app', () => focus().includes(PKG) && !/GrantPermissions/.test(focus()));
    // Forget the refusal in the check above; after two, Android stops asking.
    for (const flag of ['user-set', 'user-fixed']) sh('shell', 'pm', 'clear-permission-flags', PKG, 'android.permission.RECORD_AUDIO', flag);
    await js(`(() => {
      const speech = webkitSpeechRecognition.prototype, start = speech.start;
      speech.start = function () { this.addEventListener('start', () => { window.__heard = true; }); return start.call(this); };
    })()`);
    const tapVoice = () => js(`document.getElementById('btn-voice-control').click()`, true);
    const label = () => js(`document.getElementById('voice-status-lbl').textContent`);
    const prompt = () => until('the permission prompt', () => /GrantPermissions/.test(focus()), 15000);
    await tapVoice();
    await prompt();
    await tapOn('refuse', n => /permission_deny/.test(n));
    await until('the button to say MIC DENIED', async () => await label() === 'MIC DENIED', 8000);
    await tapVoice();
    await prompt();
    await tapOn('allow', n => /permission_allow_foreground_only/.test(n));
    await until('Android to start listening', () => js('window.__heard === true'), 15000);
    must(await label() === 'VOICE ON', 'listening, but the button does not say so');
    await tapVoice();
    must(await label() === 'VOICE', 'the button still looks on after turning it off');
  });
  await check('the guide links to the privacy policy, which opens in the browser', async () => {
    await js(`document.getElementById('btn-guide').click()`, true);
    const reachable = await until('the link', () => js(`(() => {
      const a = document.getElementById('privacy-link');
      a.scrollIntoView();
      const r = a.getBoundingClientRect();
      return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === a;
    })()`), 8000);
    must(reachable, 'something covers the link');
    await js(`document.getElementById('privacy-link').click()`, true);
    await until('the browser', () => { const front = focus(); return /=Window/.test(front) && !front.includes(PKG); }, 15000);
    must(/github\.io/.test(tryShell('dumpsys', 'activity', 'activities')), 'the browser was not given the policy address');
    await back();
  });
  await check('shows a loading screen, never a blank one, and removes it when the board is ready', async () => {
    await until('the app', () => focus().includes(PKG));
    stop();
    launch();
    let sawLoading = false, blank = false;
    await until('the loading screen to come and go', () => {
      const screen = execFileSync(adb, ['exec-out', 'screencap'], { maxBuffer: 1e8, timeout: 15000 });
      const pixels = screen.subarray(16);
      if (pixels.subarray(4).equals(pixels.subarray(0, -4))) blank = true; // every pixel is the same colour
      if (blank) return true;
      const loading = /app:id\/loading\b/.test(tryShell('dumpsys', 'activity', PKG));
      sawLoading ||= loading;
      return sawLoading && !loading;
    }, 60000);
    must(!blank, 'the screen was completely blank while opening');
  });
} finally {
  sh('shell', 'cmd', 'connectivity', 'airplane-mode', 'disable');
  tryShell('am', 'force-stop', PKG);
  sh('forward', '--remove', `tcp:${PORT}`);
}
const failed = results.filter(ok => !ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
