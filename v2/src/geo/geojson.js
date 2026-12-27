// v2/src/geo/geojson.js — Reads a GeoJSON file into plain points, lines and areas. No 3D here.
export const LIMITS = { bytes: 10 * 1024 * 1024, features: 3000, vertices: 30000 };

const NAME_KEYS = ['name', 'name:en', 'name_en', 'title', 'label', 'admin', 'st_nm', 'district', 'city', 'country', 'id'];

function nameOf(feature) {
  const p = feature.properties || {};
  const byLower = Object.fromEntries(Object.entries(p).map(([k, v]) => [k.toLowerCase(), v]));
  const v = NAME_KEYS.map(k => byLower[k]).find(x => (typeof x === 'string' && x.trim()) || typeof x === 'number');
  return v === undefined ? '' : String(v).trim().slice(0, 60);
}

/** Returns { points: [{name, at}], lines: [{name, path}], areas: [{name, rings}] } in degrees, or throws a message for the user. */
export function readGeoJSON(text) {
  if (text.length > LIMITS.bytes) throw new Error('This map is too big. Use a file under 10 MB.');
  let data;
  try { data = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { throw new Error('This file is not a GeoJSON map.'); }

  const map = { points: [], lines: [], areas: [] };
  const lonLat = c => {
    if (!Array.isArray(c) || !Number.isFinite(c[0]) || !Number.isFinite(c[1])) throw new Error('This map has a damaged position in it.');
    if (Math.abs(c[0]) > 360 || Math.abs(c[1]) > 90) throw new Error('This map does not use longitude and latitude. Export it as WGS 84 (EPSG:4326).');
    return [c[0], c[1]];
  };
  const area = (rings, name) => {
    const clean = rings.map(r => r.map(lonLat)).filter(r => r.length >= 4);
    if (clean.length) map.areas.push({ name, rings: clean });
  };
  const add = (g, name) => {
    if (!g) return;
    const c = g.coordinates;
    switch (g.type) {
      case 'Point': map.points.push({ name, at: lonLat(c) }); break;
      case 'MultiPoint': c.forEach(p => map.points.push({ name, at: lonLat(p) })); break;
      case 'LineString': if (c.length > 1) map.lines.push({ name, path: c.map(lonLat) }); break;
      case 'MultiLineString': c.filter(l => l.length > 1).forEach(l => map.lines.push({ name, path: l.map(lonLat) })); break;
      case 'Polygon': area(c, name); break;
      case 'MultiPolygon': c.forEach(p => area(p, name)); break;
      case 'GeometryCollection': (g.geometries || []).forEach(x => add(x, name)); break;
      default: throw new Error('This file is not a GeoJSON map.');
    }
  };
  if (data?.type === 'FeatureCollection' && Array.isArray(data.features)) {
    if (data.features.length > LIMITS.features) throw new Error(`This map has ${data.features.length} features. The most the board can show is ${LIMITS.features}.`);
    data.features.forEach(f => add(f?.geometry, nameOf(f || {})));
  } else if (data?.type === 'Feature') add(data.geometry, nameOf(data));
  else if (data?.type && (data.coordinates || data.geometries)) add(data, '');
  else throw new Error('This file is not a GeoJSON map.');

  if (!map.points.length && !map.lines.length && !map.areas.length) throw new Error('This map is empty.');
  return map;
}

const each = (map, fn) => ({
  points: map.points.map(p => ({ ...p, at: fn(p.at) })),
  lines: map.lines.map(l => ({ ...l, path: l.path.map(fn) })),
  areas: map.areas.map(a => ({ ...a, rings: a.rings.map(r => r.map(fn)) }))
});

/** Lays the map flat, centred, with its longer side `size` units: x is east, y is north. */
export function fitMap(map, size) {
  // A map that crosses the date line, such as Fiji, would otherwise be split across the world.
  const lons = [];
  each(map, c => (lons.push(c[0]), c));
  const span = list => list.reduce((m, v) => Math.max(m, v), -Infinity) - list.reduce((m, v) => Math.min(m, v), Infinity);
  const wrap = span(lons) > 180 && span(lons.map(v => (v < 0 ? v + 360 : v))) < span(lons);
  let box = [Infinity, Infinity, -Infinity, -Infinity];
  const grow = ([x, y]) => { box = [Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x), Math.max(box[3], y)]; return [x, y]; };
  const unwrapped = each(map, ([x, y]) => grow([wrap && x < 0 ? x + 360 : x, y]));
  // A degree of longitude gets shorter away from the equator.
  const squeeze = Math.max(0.1, Math.cos((box[1] + box[3]) / 2 * Math.PI / 180));
  const longest = Math.max((box[2] - box[0]) * squeeze, box[3] - box[1]);
  const scale = longest > 0 ? size / longest : 1;
  const [mx, my] = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
  const flat = each(unwrapped, ([x, y]) => [(x - mx) * squeeze * scale, (y - my) * scale]);
  return { ...flat, width: (box[2] - box[0]) * squeeze * scale, height: (box[3] - box[1]) * scale };
}

/** Drops detail too small to see until the map has few enough corners to draw smoothly. */
export function simplify(map, most = LIMITS.vertices) {
  const count = m => m.points.length + m.lines.reduce((n, l) => n + l.path.length, 0) + m.areas.reduce((n, a) => n + a.rings.reduce((k, r) => k + r.length, 0), 0);
  const thin = (path, gap, least) => {
    let last = null;
    const kept = path.filter((p, i) => {
      if (last && i < path.length - 1 && Math.hypot(p[0] - last[0], p[1] - last[1]) < gap) return false;
      last = p;
      return true;
    });
    return kept.length >= least ? kept : path.length <= least ? path : [];
  };
  let out = map;
  for (let gap = 0.01; ; gap *= 2) {
    out = {
      ...map,
      lines: map.lines.map(l => ({ ...l, path: thin(l.path, gap, 2) })).filter(l => l.path.length > 1),
      areas: map.areas.map(a => ({ ...a, rings: a.rings.map(r => thin(r, gap, 4)) }))
        .filter(a => a.rings[0].length > 3).map(a => ({ ...a, rings: a.rings.filter(r => r.length > 3) }))
    };
    if (count(out) <= most || gap > 1) return out;
  }
}
