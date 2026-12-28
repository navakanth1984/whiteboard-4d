import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const here = path.dirname(fileURLToPath(import.meta.url));

const ctx2d = new Proxy({}, {
  get: (t, k) => k in t ? t[k] : k === 'measureText' ? () => ({ width: 10 })
    : /Gradient$/.test(String(k)) ? () => ({ addColorStop() {} }) : () => {},
  set: (t, k, v) => { t[k] = v; return true; }
});
const element = () => ({
  style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {} },
  getContext: () => ctx2d, addEventListener() {}, appendChild() {}, setAttribute() {}
});

// Bundles the web app for Node, with stand-ins for the browser and the 3D scene.
export async function loadApp(name) {
  globalThis.window = globalThis;
  Object.assign(globalThis, { innerWidth: 400, innerHeight: 800 });
  globalThis.document = { getElementById: () => null, createElement: element, createElementNS: element,
    querySelectorAll: () => [], body: element(), addEventListener() {} };
  const outfile = path.join(here, `../node_modules/.cache/${name}.mjs`);
  await build({
    entryPoints: [path.join(here, 'entry.mjs')], outfile, bundle: true, format: 'esm', platform: 'browser',
    nodePaths: [path.join(here, '../node_modules')], logLevel: 'error',
    plugins: [{ name: 'stub-scene', setup(b) {
      b.onResolve({ filter: /core\/scene\.js$|^\.\/scene\.js$/ }, () => ({ path: path.join(here, 'scene-stub.mjs') }));
      b.onResolve({ filter: /^@sparkjsdev\/spark$/ }, () => ({ path: 'spark', namespace: 'stub' }));
      b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({
        contents: 'import {Group} from "three";export class SplatMesh extends Group{};export class SparkRenderer extends Group{}',
        resolveDir: here }));
    } }]
  });
  return import(pathToFileURL(outfile));
}
