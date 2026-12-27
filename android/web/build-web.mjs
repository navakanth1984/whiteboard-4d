// Builds the web app in ../../v2 into Android assets that start without a network.
// Run by Gradle before every build:  node build-web.mjs <output folder>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const v2 = path.join(here, '../../v2');
const modules = path.join(here, 'node_modules');
const out = path.resolve(process.argv[2] || path.join(here, 'dist'), 'www');

if (!fs.existsSync(modules)) {
  console.error(`Web libraries are not installed. Run:  npm ci --prefix "${here}"`);
  process.exit(1);
}
const { build } = await import('esbuild');

// Files the app fetches while running that must be inside the APK.
const LOCAL_FILES = {
  'https://cdn.jsdelivr.net/npm/three@0.180.0/examples/fonts/helvetiker_bold.typeface.json':
    ['three/examples/fonts/helvetiker_bold.typeface.json', 'vendor/helvetiker_bold.typeface.json'],
  'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/caveat/Caveat%5Bwght%5D.ttf':
    ['@fontsource/caveat/files/caveat-latin-400-normal.woff', 'vendor/caveat.woff']
};

const SCRIPTS = {
  'https://cdn.jsdelivr.net/npm/gsap@3.12.5/dist/gsap.min.js': 'gsap/dist/gsap.min.js',
  'https://cdn.jsdelivr.net/npm/opentype.js@1.3.4/dist/opentype.min.js': 'opentype.js/dist/opentype.min.js',
  'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js': 'tesseract.js/dist/tesseract.min.js',
  'https://cdn.jsdelivr.net/npm/lz-string@1.5.0/libs/lz-string.min.js': 'lz-string/libs/lz-string.min.js'
};

// Optional extras that may use the network. The board must work when these fail.
const ONLINE_ONLY = [
  'https://cdn.jsdelivr.net/npm/simple-icons@latest/icons/',              // brand logos on nodes
  'https://cdn.jsdelivr.net/gh/first20hours/google-10000-english@master/', // word suggestions
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm',     // hand tracking
  'https://storage.googleapis.com/mediapipe-models/',                      // hand tracking
  'https://bleuboard-spatial-bridge-526005048954.us-central1.run.app',     // AI copilot
  'https://earthquake.usgs.gov/'                                           // live earthquake globe
];

const put = (from, to) => {
  const target = path.join(out, to);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(path.join(modules, from), target);
};

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

fs.cpSync(path.join(v2, 'assets'), path.join(out, 'assets'), {
  recursive: true, filter: f => !f.endsWith('.md')
});

const swapUrls = text => Object.entries(LOCAL_FILES).reduce((t, [url, [, to]]) => t.replaceAll(url, to), text);
Object.values(LOCAL_FILES).forEach(([from, to]) => put(from, to));

await build({
  entryPoints: [path.join(v2, 'src/main.js')],
  outfile: path.join(out, 'app.js'),
  bundle: true, format: 'esm', minify: true, target: 'chrome89',
  nodePaths: [modules], logLevel: 'warning',
  plugins: [{
    name: 'local-files',
    setup(b) {
      b.onLoad({ filter: /v2[\\/]src[\\/].*\.js$/ }, args => ({
        contents: swapUrls(fs.readFileSync(args.path, 'utf8')), loader: 'js'
      }));
    }
  }]
});

const fontCss = [
  ...[400, 500, 600, 700, 800].map(w => `@fontsource/outfit/latin-${w}.css`),
  ...[700, 800].map(w => `@fontsource/syne/latin-${w}.css`),
  ...[400, 500, 700].map(w => `@fontsource/jetbrains-mono/latin-${w}.css`),
  ...[500, 600, 700].map(w => `@fontsource/plus-jakarta-sans/latin-${w}.css`),
  'material-symbols/outlined.css'
];
await build({
  stdin: { contents: fontCss.map(f => `@import "${f}";`).join('\n'), loader: 'css', resolveDir: here },
  outfile: path.join(out, 'vendor/fonts.css'),
  bundle: true, minify: true, nodePaths: [modules], logLevel: 'warning', target: 'chrome89',
  loader: { '.woff2': 'file', '.woff': 'empty' }
});

fs.cpSync(path.join(v2, 'styles'), path.join(out, 'styles'), { recursive: true });

let html = fs.readFileSync(path.join(v2, 'index.html'), 'utf8');
const swap = (what, pattern, replacement) => {
  if (!pattern.test(html)) {
    console.error(`v2/index.html changed: could not find ${what}. Update build-web.mjs to match.`);
    process.exit(1);
  }
  html = html.replace(pattern, replacement);
};
swap('the import map', /<script type="importmap">[\s\S]*?<\/script>/, '<script src="android-bridge.js"></script>');
swap('the Google Fonts links', /(\s*<link [^>]*fonts\.(googleapis|gstatic)\.com[^>]*>)+/, '\n  <link rel="stylesheet" href="vendor/fonts.css">');
swap('the main script', /src="src\/main\.js"/, 'src="app.js"');
for (const [url, from] of Object.entries(SCRIPTS)) {
  const to = `vendor/${path.basename(from)}`;
  put(from, to);
  html = html.replace(url, to);
}
fs.writeFileSync(path.join(out, 'index.html'), html);
fs.copyFileSync(path.join(here, 'android-bridge.js'), path.join(out, 'android-bridge.js'));

// ── Offline check: nothing the app needs to start may come from the internet ──
const appText = [
  html,
  ...fs.readdirSync(path.join(v2, 'src'), { recursive: true })
    .filter(f => f.endsWith('.js'))
    .map(f => swapUrls(fs.readFileSync(path.join(v2, 'src', f), 'utf8'))),
  ...fs.readdirSync(path.join(v2, 'styles')).map(f => fs.readFileSync(path.join(v2, 'styles', f), 'utf8'))
].join('\n');
const remote = [...new Set(appText.match(/https?:\/\/[^\s'"`)<>\\]+/g) || [])]
  .filter(u => !u.startsWith('http://www.w3.org/') && !ONLINE_ONLY.some(ok => u.startsWith(ok)));
if (remote.length) {
  console.error(`The Android app must start offline, but these addresses would need a network:
${remote.map(u => `  ${u}`).join('\n')}
Fix: add the library to android/web/package.json and to SCRIPTS or LOCAL_FILES in build-web.mjs.
If it is an optional extra that fails safely without a network, add it to ONLINE_ONLY instead.`);
  process.exit(1);
}
console.log(`Web app built for offline use: ${out}`);
