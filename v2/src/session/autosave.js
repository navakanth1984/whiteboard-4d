// v2/src/session/autosave.js — Keeps the current board on this device between visits
import { serializeSession, restoreObjects } from './persist.js';
import { FONT, CURSIVE_FONT } from '../objects/text.js';

const SAVE_EVERY_MS = 5000;
const FONT_WAIT_MS = 5000;

let lastSaved = null;

// What the board looks like, without the bulk of any 3D model files in it: a model's
// file never changes, and writing out megabytes every few seconds would make the board stutter.
const outline = session => JSON.stringify(session, (key, value) => (key === 'data' && typeof value === 'string' ? value.length : value));

// IndexedDB rather than localStorage: a board with pictures passes the 5 MB limit.
function store(mode, run) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('bleuuboard', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('session');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('session', mode);
      const req = run(tx.objectStore('session'));
      tx.oncomplete = () => { open.result.close(); resolve(req.result); };
      tx.onabort = () => { open.result.close(); reject(tx.error); };
    };
  });
}

export async function saveNow() {
  const session = serializeSession();
  const look = outline(session);
  if (look === lastSaved) return;
  try {
    await store('readwrite', s => s.put(JSON.stringify(session), 'current'));
    lastSaved = look;
  } catch (e) {
    console.error('Autosave failed:', e);
  }
}

// 3D text needs its font; without waiting it would come back as flat text.
async function waitForFonts() {
  const deadline = performance.now() + FONT_WAIT_MS;
  while (!(FONT && CURSIVE_FONT) && performance.now() < deadline) {
    await new Promise(r => setTimeout(r, 100));
  }
}

export async function initAutosave() {
  try {
    const json = await store('readonly', s => s.get('current'));
    if (json) {
      const data = JSON.parse(json);
      if (data.objects.some(o => o.type.startsWith('text'))) await waitForFonts();
      await restoreObjects(data);
    }
  } catch (e) {
    // Leave the stored board untouched: saving now would replace it with a partial one.
    console.error('Could not restore the last board, autosave is off:', e);
    return;
  }
  setInterval(saveNow, SAVE_EVERY_MS);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') saveNow();
  });
}
