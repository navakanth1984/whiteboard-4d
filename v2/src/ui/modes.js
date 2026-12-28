// v2/src/ui/modes.js — Mode Selector, Palette Builders & Mode State Management
import * as THREE from 'three';
import { getSceneState } from '../core/scene.js';
import { CARD_PRESETS, curCard, setCurCard } from '../objects/models.js';
import { SHAPES, curShape, setCurShape } from '../objects/shapes.js';
import { STICKERS, curSticker, setCurSticker, ICON_CATEGORIES, curIconCat, curIconKey, setIconCategory, setCurIconIndex } from '../objects/stickers.js';
import { BOARD_STYLES, curBoardStyle, setCurBoardStyle } from '../objects/board.js';
import { SPLAT_PRESETS, curSplat, setCurSplat, loadSplatFile } from '../objects/splat.js';
import { setBrushStyle, setInkColor } from '../draw/strokes.js';
import { povMode } from '../nav/gamer_nav.js';
import { selectObject, deselectObject } from '../nav/transform.js';
import { hideStrokeActionPopup } from '../draw/assist.js';
import { isPicking } from '../nav/build_tools.js';
import { listModels, dropModel } from '../session/my_models.js';

export let currentMode = 'nav';
if (typeof window !== 'undefined') {
  window.__currentMode = 'nav';
}

// Populate Spatial Cards in Palette
export function buildCardPalette() {
  const pal = document.getElementById('palette');
  const tabs = document.getElementById('pal-tabs');
  const grid = document.getElementById('pal-grid');
  const title = document.getElementById('pal-title');
  if (!grid || !title || !tabs) return;

  tabs.style.display = 'none';
  title.textContent = 'Spatial Architecture & Telemetry Cards';
  grid.innerHTML = '';

  CARD_PRESETS.forEach(item => {
    const b = document.createElement('div');
    b.className = 'pal-item' + (item.id === curCard ? ' sel' : '');
    b.innerHTML = `<span class="material-symbols-outlined">${item.icon}</span><span class="pal-lbl">${item.label}</span>`;
    b.title = item.label;
    b.addEventListener('click', () => {
      setCurCard(item.id);
      grid.querySelectorAll('.pal-item').forEach(x => x.classList.remove('sel'));
      b.classList.add('sel');
    });
    grid.appendChild(b);
  });
}

// Populate Shapes in Palette
export function buildShapePalette() {
  const tabs = document.getElementById('pal-tabs');
  const grid = document.getElementById('pal-grid');
  const title = document.getElementById('pal-title');
  if (!grid || !title || !tabs) return;

  tabs.style.display = 'none';
  title.textContent = '3D & Flat Shapes';
  grid.innerHTML = '';

  Object.entries(SHAPES).forEach(([key, item]) => {
    const b = document.createElement('div');
    b.className = 'pal-item' + (key === curShape ? ' sel' : '');
    b.innerHTML = `<span class="material-symbols-outlined">${item.icon}</span><span class="pal-lbl">${item.label}</span>`;
    b.title = item.label;
    b.addEventListener('click', () => {
      setCurShape(key);
      grid.querySelectorAll('.pal-item').forEach(x => x.classList.remove('sel'));
      b.classList.add('sel');
    });
    grid.appendChild(b);
  });
}

// Populate My Models: what the user has kept with Save on the object toolbar
export let curModel = null;
export async function buildModelPalette() {
  const tabs = document.getElementById('pal-tabs');
  const grid = document.getElementById('pal-grid');
  const title = document.getElementById('pal-title');
  if (!grid || !title || !tabs) return;

  tabs.style.display = 'none';
  title.textContent = 'My Models';
  grid.innerHTML = '';
  const kept = await listModels().catch(e => { console.error('Could not read My Models:', e); return []; });
  if (currentMode !== 'mine') return; // another tool was picked meanwhile
  curModel = kept.find(m => m.id === curModel?.id) || kept.at(-1) || null;
  grid.innerHTML = '';
  if (!kept.length) {
    const note = document.createElement('p');
    note.className = 'pal-note';
    note.textContent = 'Nothing here yet. In NAV mode, tap an object, then Save.';
    grid.appendChild(note);
  }
  kept.forEach(m => {
    const b = document.createElement('div');
    b.className = 'pal-item pal-model' + (m === curModel ? ' sel' : '');
    const picture = document.createElement(m.picture ? 'img' : 'span');
    if (m.picture) { picture.src = m.picture; picture.alt = ''; } else { picture.className = 'material-symbols-outlined'; picture.textContent = 'deployed_code'; }
    const name = document.createElement('span');
    name.className = 'pal-lbl';
    name.textContent = m.name;
    const drop = document.createElement('button');
    drop.className = 'pal-drop';
    drop.textContent = '✕';
    drop.setAttribute('aria-label', `Delete ${m.name}`);
    b.addEventListener('click', () => {
      curModel = m;
      grid.querySelectorAll('.pal-item').forEach(x => x.classList.remove('sel'));
      b.classList.add('sel');
    });
    drop.addEventListener('click', async e => {
      e.stopPropagation();
      // There is no undo for this, so it takes a second tap.
      if (!drop.classList.contains('sure')) { drop.classList.add('sure'); drop.textContent = 'Delete?'; return; }
      await dropModel(m.id);
      buildModelPalette();
    });
    b.append(picture, name, drop);
    grid.appendChild(b);
  });
}

// Populate Stickers in Palette
export function buildStickerPalette() {
  const pal = document.getElementById('palette');
  const tabs = document.getElementById('pal-tabs');
  const grid = document.getElementById('pal-grid');
  const title = document.getElementById('pal-title');
  if (!grid || !title || !tabs) return;

  tabs.style.display = 'none';
  title.textContent = 'Emoji & Nature Stickers';
  grid.innerHTML = '';

  STICKERS.forEach(s => {
    const b = document.createElement('div');
    b.className = 'pal-item' + (s === curSticker ? ' sel' : '');
    b.style.fontSize = '22px';
    b.textContent = s;
    b.addEventListener('click', () => {
      setCurSticker(s);
      grid.querySelectorAll('.pal-item').forEach(x => x.classList.remove('sel'));
      b.classList.add('sel');
    });
    grid.appendChild(b);
  });
}

// Populate Official Architecture Nodes in Palette with Category Tabs
export function buildIconPalette() {
  const pal = document.getElementById('palette');
  const tabs = document.getElementById('pal-tabs');
  const grid = document.getElementById('pal-grid');
  const title = document.getElementById('pal-title');
  if (!grid || !title || !tabs) return;

  tabs.style.display = 'flex';
  tabs.innerHTML = '';
  title.textContent = 'Tech & AI Architecture Nodes';

  Object.keys(ICON_CATEGORIES).forEach(cat => {
    const tabBtn = document.createElement('button');
    tabBtn.className = 'pal-tab' + (cat === curIconCat ? ' active' : '');
    tabBtn.textContent = cat;
    tabBtn.addEventListener('click', () => {
      setIconCategory(cat);
      tabs.querySelectorAll('.pal-tab').forEach(t => t.classList.remove('active'));
      tabBtn.classList.add('active');
      renderIconGrid();
    });
    tabs.appendChild(tabBtn);
  });

  function renderIconGrid() {
    grid.innerHTML = '';
    const items = ICON_CATEGORIES[curIconCat] || [];
    items.forEach((item, idx) => {
      const b = document.createElement('div');
      b.className = 'pal-item' + (idx === curIconKey ? ' sel' : '');
      b.innerHTML = `<img src="https://cdn.jsdelivr.net/npm/simple-icons@latest/icons/${item.slug}.svg" style="width:20px;height:20px;filter:invert(1);" alt="${item.label}"><span class="pal-lbl">${item.label}</span>`;
      b.title = item.label;
      b.addEventListener('click', () => {
        setCurIconIndex(idx);
        grid.querySelectorAll('.pal-item').forEach(x => x.classList.remove('sel'));
        b.classList.add('sel');
      });
      grid.appendChild(b);
    });
  }

  renderIconGrid();
}

// Populate Mini Lecture Boards in Palette
export function buildBoardPalette() {
  const pal = document.getElementById('palette');
  const tabs = document.getElementById('pal-tabs');
  const grid = document.getElementById('pal-grid');
  const title = document.getElementById('pal-title');
  if (!grid || !title || !tabs) return;

  tabs.style.display = 'none';
  title.textContent = '3D Lecture & Classroom Boards';
  grid.innerHTML = '';

  Object.keys(BOARD_STYLES).forEach(key => {
    const item = BOARD_STYLES[key];
    const b = document.createElement('div');
    b.className = 'pal-item' + (key === curBoardStyle ? ' sel' : '');
    const icon = key === 'chalkboard' ? 'edit_note' : (key === 'glassboard' ? 'blur_on' : (key === 'holodeck_earth' ? 'public' : 'co_present'));
    b.innerHTML = `<span class="material-symbols-outlined">${icon}</span><span class="pal-lbl">${item.label}</span>`;
    b.title = item.desc;
    b.addEventListener('click', () => {
      setCurBoardStyle(key);
      grid.querySelectorAll('.pal-item').forEach(x => x.classList.remove('sel'));
      b.classList.add('sel');
    });
    grid.appendChild(b);
  });
}

// Populate 3D Gaussian Splat Models in Palette
export function buildSplatPalette() {
  const pal = document.getElementById('palette');
  const tabs = document.getElementById('pal-tabs');
  const grid = document.getElementById('pal-grid');
  const title = document.getElementById('pal-title');
  if (!grid || !title || !tabs) return;

  tabs.style.display = 'none';
  title.textContent = 'Photorealistic 3D Gaussian Splats (.spz)';
  grid.innerHTML = '';

  SPLAT_PRESETS.forEach(item => {
    const b = document.createElement('div');
    b.className = 'pal-item' + (item.id === curSplat ? ' sel' : '');
    b.innerHTML = `<span class="material-symbols-outlined">grain</span><span class="pal-lbl">${item.label}</span>`;
    b.title = item.desc;
    b.addEventListener('click', () => {
      setCurSplat(item.id);
      grid.querySelectorAll('.pal-item').forEach(x => x.classList.remove('sel'));
      b.classList.add('sel');
    });
    grid.appendChild(b);
  });

  // Custom SPZ Upload Tile
  const upBtn = document.createElement('div');
  upBtn.className = 'pal-item';
  upBtn.innerHTML = `<span class="material-symbols-outlined">upload_file</span><span class="pal-lbl">Upload .SPZ</span>`;
  upBtn.title = 'Upload custom .spz Gaussian Splat file';
  upBtn.addEventListener('click', () => {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = '.spz,.ply,.ksplat,.splat,.sog';
    inp.onchange = (e) => {
      const file = e.target.files[0];
      if (file) {
        const ink = document.getElementById('pick-ink')?.value || '#38bdf8';
        const surf = { point: new THREE.Vector3(0, 1, 0), normal: new THREE.Vector3(0, 1, 0) };
        const o = loadSplatFile(file, surf, ink);
        if (o) {
          selectObject(o);
          setMode('nav');
        }
      }
    };
    inp.click();
  });
  grid.appendChild(upBtn);
}

export function setMode(mode) {
  currentMode = mode;
  // Its buttons sit over the drawing, so the next tool's first tap would press them.
  hideStrokeActionPopup();
  if (mode !== 'nav' && isPicking()) deselectObject();
  if (typeof window !== 'undefined') {
    window.__currentMode = mode;
  }
  document.querySelectorAll('#bottombar .tb').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.mode === mode);
  });
  const bp = document.getElementById('brush-picker');
  if (bp) {
    bp.classList.toggle('show', mode === 'draw');
  }
  const pal = document.getElementById('palette');
  if (pal) {
    const isPaletteMode = (mode === 'card' || mode === 'icon' || mode === 'board' || mode === 'shape' || mode === 'mine' || mode === 'sticker' || mode === 'splat');
    pal.classList.toggle('show', isPaletteMode);
    if (mode === 'card') buildCardPalette();
    else if (mode === 'icon') buildIconPalette();
    else if (mode === 'board') buildBoardPalette();
    else if (mode === 'shape') buildShapePalette();
    else if (mode === 'mine') buildModelPalette();
    else if (mode === 'sticker') buildStickerPalette();
    else if (mode === 'splat') buildSplatPalette();
  }
  const { controls: liveControls } = getSceneState();
  if (liveControls) {
    liveControls.enabled = (mode === 'nav' && povMode === 'orbit');
  }
}

export function getCurrentMode() {
  return currentMode;
}


export function initModeSystem() {
  // Connect Bottombar mode buttons
  document.querySelectorAll('#bottombar .tb').forEach(btn => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.mode;
      if (!mode) return;
      if (currentMode === mode && mode !== 'nav') {
        // Second click on active tool button -> deselect and revert to NAV mode!
        setMode('nav');
      } else if (currentMode === 'nav' && mode === 'nav') {
        // Clicking nav while in nav mode deselects any active 3D object
        deselectObject();
      } else {
        setMode(mode);
      }
    });
  });

  // Connect Brush Picker buttons
  document.querySelectorAll('#brush-picker .bp-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#brush-picker .bp-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const brush = btn.dataset.brush;
      if (brush) setBrushStyle(brush);
    });
  });

  // Connect Ink Color Picker
  const pickInk = document.getElementById('pick-ink');
  if (pickInk) {
    pickInk.addEventListener('input', (e) => {
      setInkColor(e.target.value);
    });
  }
}
