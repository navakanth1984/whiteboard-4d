// v2/src/ui/share_hub.js — The Share & Export window, and opening a board that someone shared.
import * as THREE from 'three';
import { getSceneState, render } from '../core/scene.js';
import { objects } from '../core/history.js';
import { deselectObject } from '../nav/transform.js';
import { setPose } from '../nav/gamer_nav.js';
import { countUnsaved, serializeSession, loadSessionData, saveSessionToDownload } from '../session/persist.js';
import { fontsFor } from '../session/autosave.js';
import { linkTo, boardIn, embedCode, LINK_START } from '../export/share.js';
import { svgOf, download } from '../export/picture.js';

const EYES = 2.1; // how far they are above the ground you stand on
const $ = id => document.getElementById(id);

/** True while someone else's board is open: you can look around, and nothing is saved. */
export let viewing = false;

function viewNow() {
  const { camera } = getSceneState(), d = camera.getWorldDirection(new THREE.Vector3());
  return { at: camera.position.toArray(), heading: Math.atan2(d.x, -d.z), pitch: Math.asin(THREE.MathUtils.clamp(d.y, -1, 1)) };
}

const say = text => { $('eh-status').textContent = text; };

async function copy(text, done) {
  try {
    await navigator.clipboard.writeText(text);
    say(done);
  } catch {
    say('Copy it from the box below.');
    $('eh-embed-text').value = text;
    $('eh-embed-container').style.display = 'flex';
    $('eh-embed-text').select();
  }
}

const leftOut = () => { const n = countUnsaved(); return n ? ` ${n} item(s), such as video or audio, are left out.` : ''; };

function shareLink() {
  if (!objects.length) throw new Error('The board is empty. Add something first.');
  return linkTo(serializeSession(), viewNow(), location.origin + '/');
}

export function initShareHub(open) {
  const modal = $('export-hub-modal');
  if (!modal) return;
  $('btn-share-link')?.addEventListener('click', () => {
    say('');
    $('eh-embed-container').style.display = 'none';
    modal.style.display = 'flex';
    open();
  });
  const close = () => { modal.style.display = 'none'; };
  $('export-hub-close').addEventListener('click', close);
  modal.addEventListener('click', e => { if (e.target === modal) close(); });
  window.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });

  const on = (id, run) => $(id).addEventListener('click', async () => {
    try { await run(); } catch (err) { console.warn('Share:', err); say(err.message); }
  });
  on('eh-btn-link', () => copy(shareLink(), `Link copied. Anyone who has it can look at this board as it is now.${leftOut()}`));
  on('eh-btn-json', () => { saveSessionToDownload('bleuboard-session'); say(`File saved. Open it with Utilities, Load Session.${leftOut()}`); });
  on('eh-btn-embed', () => {
    $('eh-embed-text').value = embedCode(shareLink());
    $('eh-embed-container').style.display = 'flex';
    say(`Paste this into a web page.${leftOut()}`);
  });
  on('eh-btn-copy-embed', () => copy($('eh-embed-text').value, 'Copied.'));
  on('eh-btn-png', async () => {
    const { canvas } = getSceneState();
    deselectObject(); // no arrows in the picture
    render(); // the canvas is only full right after it is drawn
    const blob = await new Promise(done => canvas.toBlob(done, 'image/png'));
    if (!blob) throw new Error('The picture could not be made.');
    download(blob, 'bleuboard-picture.png');
    say('Picture saved.');
  });
  on('eh-btn-svg', () => {
    const { camera, scene } = getSceneState();
    const back = scene.background?.isColor ? `#${scene.background.getHexString()}` : undefined;
    download(new Blob([svgOf(objects, camera, innerWidth, innerHeight, back)], { type: 'image/svg+xml' }), 'bleuboard-drawing.svg');
    say('Drawing saved. Pictures and cards come out as plain panels, and 3D scans are left out.');
  });
}

export const isSharedLink = () => location.hash.startsWith(LINK_START);

/** Opens the board in the address, to look at only. The visitor's own board is not touched. */
export async function openShared() {
  viewing = true;
  document.body.classList.add('viewing');
  const bar = $('viewer-bar'), text = bar.querySelector('span');
  try {
    const board = boardIn(location.hash);
    await fontsFor(board);
    const missing = await loadSessionData(board);
    document.querySelector('[data-pov=fps]')?.click();
    if (board.view) {
      const [x, y, z] = board.view.at;
      setPose({ position: new THREE.Vector3(x, Math.max(0, y - EYES), z), heading: board.view.heading, pitch: board.view.pitch });
    }
    text.textContent = `Shared board: look around, nothing here is saved.${missing ? ` ${missing} item(s) could not be shown.` : ''}`;
  } catch (err) {
    console.warn('Shared board:', err);
    text.textContent = 'This link is damaged or was cut short. Ask for it again.';
  }
}
