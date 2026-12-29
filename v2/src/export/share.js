// v2/src/export/share.js — A whole board inside a link. The part after # never leaves the browser.
// The link goes to anyone, and comes from anyone: what is read from one is checked before use.

// The classic app's links start with #s= and open there.
export const LINK_START = '#b=';
// Longer ones get cut short by chat and mail apps.
export const LONGEST_LINK = 32000;
const MOST_TEXT = 4_000_000, MOST_OBJECTS = 2000, DEEPEST = 8;

const short = (key, value) => (typeof value === 'number' ? +value.toFixed(4) : value);
const isPoint = p => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite);

/** Throws a message for the user if the board is too big. `view` is { at: [x, y, z], heading, pitch }. */
export function linkTo(session, view, home) {
  const { objects, links } = session;
  const link = home + LINK_START + window.LZString.compressToEncodedURIComponent(JSON.stringify({ v: 2, view, objects, links }, short));
  if (link.length > LONGEST_LINK) throw new Error('This board is too big for a link. Pictures, 3D models and a lot of ink do that. Use the file instead.');
  return link;
}

// Addresses in a link would tell their owner who opened it, so pictures must be inside it.
function safe(rec, depth = 0) {
  if (!rec || typeof rec !== 'object' || typeof rec.type !== 'string' || depth > DEEPEST) return false;
  if (rec.type === 'image') return typeof rec.src === 'string' && /^data:image\/(png|jpeg|webp|gif);base64,/.test(rec.src);
  if (rec.type === 'icon') return typeof rec.iconItem?.slug === 'string' && /^[a-z0-9]+$/.test(rec.iconItem.slug);
  if (rec.type === 'group') return Array.isArray(rec.parts) && rec.parts.every(p => safe(p, depth + 1));
  return true;
}

/** The board in the last part of an address. Throws if it is damaged. */
export function boardIn(hash) {
  const text = window.LZString.decompressFromEncodedURIComponent(hash.slice(LINK_START.length));
  if (!text || text.length > MOST_TEXT) throw new Error('not a board');
  const data = JSON.parse(text);
  if (!Array.isArray(data?.objects) || data.objects.length > MOST_OBJECTS) throw new Error('not a board');
  const { view } = data;
  return {
    v: 2,
    objects: data.objects.filter(rec => safe(rec)),
    links: (Array.isArray(data.links) ? data.links : []).filter(l => l && typeof l === 'object'),
    view: isPoint(view?.at) && Number.isFinite(view.heading) && Number.isFinite(view.pitch) ? view : null
  };
}

export const embedCode = link =>
  `<iframe src="${link}" width="800" height="600" style="border:0;border-radius:12px" loading="lazy" allowfullscreen title="BLEUUBOARD 4D board"></iframe>`;
