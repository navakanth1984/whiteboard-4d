// Boards in links go to strangers and come from strangers.
import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import LZString from 'lz-string';
import { loadApp } from './load-app.mjs';

const HOME = 'https://example.test/';
let app, V;
before(async () => { app = await loadApp('share-test'); globalThis.LZString = LZString; V = (x, y, z) => new app.THREE.Vector3(x, y, z); });
beforeEach(() => { app.deselectObject(); app.clearAllObjects(); app.clearHistory(); });

const UP = () => V(0, 1, 0);
const shape = (kind, x, y = 0, z = 0, colour = '#ff0000') => app.addShape(kind, { point: V(x, y, z), normal: UP() }, colour);
const view = { at: [1, 2, 3], heading: 0.5, pitch: -0.1 };
const link = () => app.share.linkTo(app.persist.serializeSession(), view, HOME);
const partOf = url => url.slice(url.indexOf('#'));
const made = data => app.share.LINK_START + LZString.compressToEncodedURIComponent(typeof data === 'string' ? data : JSON.stringify(data));
const read = objects => app.share.boardIn(made({ v: 2, objects })).objects;

test('a board comes back from its link: objects, places, links and where you looked', async () => {
  const a = shape('cube', 1), b = shape('cone', 4);
  a.root.rotation.y = 0.123456; a.root.scale.setScalar(1.5);
  app.createLink(a, b);
  app.groupObjects([app.placeBlock({ point: V(8, 0, 0), normal: UP() }, '#00ff00'), shape('sphere', 10)]);
  const was = app.objects.map(o => [o.type, o.root.position.toArray().map(n => +n.toFixed(3))]);
  const url = link();
  assert.ok(url.startsWith(HOME + '#b='));
  const board = app.share.boardIn(partOf(url));
  assert.deepEqual(board.view, view);
  await app.persist.loadSessionData(board);
  assert.deepEqual(app.objects.map(o => [o.type, o.root.position.toArray().map(n => +n.toFixed(3))]), was);
  assert.ok(Math.abs(app.objects[0].root.rotation.y - 0.123456) < 1e-3);
  assert.equal(app.links.length, 1);
});

test('the link can be put in a web page as it is', () => {
  shape('cube', 0);
  assert.match(link(), /^[A-Za-z0-9:/.#=+$-]+$/);
  assert.match(app.share.embedCode(link()), /^<iframe src="https:\/\/example\.test\/#b=[^"<>]+" [^<>]*><\/iframe>$/);
});

test('a board too big for a link says so instead of making one that breaks', () => {
  const objects = Array.from({ length: 3000 }, (_, i) => ({ type: 'text', label: `${Math.sin(i)}${Math.cos(i)}`, pos: [i, 0, 0] }));
  assert.throws(() => app.share.linkTo({ objects, links: [] }, view, HOME), /too big for a link/);
});

test('a damaged link is refused', () => {
  shape('cube', 0);
  const part = partOf(link());
  for (const bad of [app.share.LINK_START, part.slice(0, 40), app.share.LINK_START + '%%%', made('not json'), made('null'), made({ v: 2 }), made({ objects: 'x' }), made({ objects: Array(2001).fill({ type: 'block' }) })]) {
    assert.throws(() => app.share.boardIn(bad), undefined, bad.slice(0, 50));
  }
});

test('a link can not make the browser contact anyone', () => {
  const inside = { type: 'image', src: 'data:image/png;base64,AAAA' };
  const outside = [
    { type: 'image', src: 'https://spy.test/a.png' }, { type: 'image', src: '//spy.test/a.png' }, { type: 'image' },
    { type: 'image', src: 'data:image/svg+xml;base64,AAAA' }, { type: 'image', src: { toString: 1 } }, { type: 'image', src: ['data:image/png;base64,AAAA'] },
    { type: 'icon', iconItem: { slug: '../../../npm/spy/x', label: 'a' } },
    { type: 'group', parts: [{ type: 'block' }, { type: 'group', parts: [{ type: 'image', src: 'https://spy.test/b.png' }] }] },
    { type: 'group' }, { type: 5 }, null, 'text'
  ];
  assert.deepEqual(read([inside, ...outside, { type: 'icon', iconItem: { slug: 'dbt', label: 'dbt' } }]).map(o => o.type), ['image', 'icon']);
  let deep = { type: 'block' };
  for (let i = 0; i < 50; i++) deep = { type: 'group', parts: [deep] };
  assert.equal(read([deep]).length, 0);
});

test('a strange viewpoint is ignored', () => {
  for (const v of [null, 5, { at: [1, 2], heading: 0, pitch: 0 }, { at: [1, 2, null], heading: 0, pitch: 0 }, { at: [1, 2, 3], heading: 'x', pitch: 0 }]) {
    assert.equal(app.share.boardIn(made({ objects: [], view: v })).view, null);
  }
});

test('a name is never treated as HTML on the card that shows it', () => {
  const card = { classList: { add() {}, remove() {} } }, real = document.getElementById;
  document.getElementById = id => (id === 'sas-card' ? card : null);
  try {
    const bad = shape('cube', 0), near = shape('cone', 2);
    bad.label = '<img src=x onerror="hack()">';
    app.SASCard.hover(bad);
    assert.ok(!card.innerHTML.includes('<img'), card.innerHTML);
    app.SASCard.render({ intent: 'Moving' }, near);
    assert.ok(card.innerHTML.includes('Relation') && !card.innerHTML.includes('<img'), card.innerHTML);
  } finally { document.getElementById = real; }
});

test('a drawing has what is in front of you, the nearest last, and nothing behind you or hidden', () => {
  // The test camera is at (0, 5, 10) and looks along -z.
  const near = shape('cube', 0, 5, 2, '#ff0000'), far = shape('cube', 0, 5, -6, '#0000ff');
  const fills = svg => [...svg.matchAll(/<path [^>]*fill="#(..)(..)(..)"/g)].map(m => m.slice(1).map(h => parseInt(h, 16)));
  const both = app.svgOf([near, far], app.camera, 400, 800);
  assert.match(both, /^<svg [^>]*viewBox="0 0 400 800"/);
  assert.ok(!/NaN|undefined/.test(both));
  const all = fills(both), red = c => c[0] > c[2], last = all.at(-1);
  assert.ok(all.some(red) && all.some(c => !red(c)), 'one of the two is missing');
  assert.ok(red(last), 'the nearer one is not on top');
  near.root.position.z = 30;
  assert.ok(!fills(app.svgOf([near], app.camera, 400, 800)).length, 'something behind you was drawn');
  far.root.visible = false;
  assert.ok(!fills(app.svgOf([far], app.camera, 400, 800)).length, 'something hidden was drawn');
});
