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

// Play needs a link to the policy inside the app. The website is not covered by this policy.
const PRIVACY_POLICY = 'https://navakanth1984.github.io/whiteboard-4d/privacy.html';

// Optional extras that may use the network. The board must work when these fail.
const ONLINE_ONLY = [
  PRIVACY_POLICY,                                                          // opens in the browser
  'https://cdn.jsdelivr.net/npm/simple-icons@latest/icons/',              // brand logos on nodes
  'https://cdn.jsdelivr.net/gh/first20hours/google-10000-english@master/', // word suggestions
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm',     // hand tracking
  'https://storage.googleapis.com/mediapipe-models/',                      // hand tracking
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

const swapUrls = text => Object.entries(LOCAL_FILES)
  .reduce((t, [url, [, to]]) => t.replaceAll(url, to), text);
Object.values(LOCAL_FILES).forEach(([from, to]) => put(from, to));

await build({
  entryPoints: [path.join(v2, 'src/main.js')],
  outfile: path.join(out, 'app.js'),
  bundle: true, format: 'esm', minify: true, target: 'chrome89',
  nodePaths: [modules], logLevel: 'warning',
  plugins: [{
    name: 'local-files',
    setup(b) {
      b.onResolve({ filter: /agent\/copilot\.js$/ }, () => ({ path: path.join(here, 'no-copilot.js') }));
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

// Features this app does not have must not be offered or described in it.
swap('the Copilot button', /\s*<!-- Autonomous AI Copilot Toggle -->\s*<!--[^>]*-->\s*<button id="btn-copilot"[\s\S]*?<\/button>/, '');
for (const feature of ['3D Handwriting-to-Typography OCR',
  'VisionOS 3D Orbital Action Menu', 'Real-Time WebRTC Multiplayer']) {
  swap(`the guide entry "${feature}"`, new RegExp(`\\s*<li><b>${feature}</b>.*</li>`), '');
}
// It gets earthquakes from the USGS, which the privacy policy doesn't name. Add it there first.
swap('the Earth globe button', /\s*<button[^>]* id="btn-globe"[\s\S]*?<\/button>/, '');
// Only on the website.
swap('the link to the classic app', /\s*<a[^>]* id="btn-classic"[\s\S]*?<\/a>/, '');
swap('the shared board bar', /\s*<div id="viewer-bar">[\s\S]*?<\/div>/, '');
swap('the shared link check', /\s*<!-- Links and embeds shared[^>]*-->\s*<script>if \(location\.hash[^<]*<\/script>/, '');
// Controls that do nothing yet, or are not tested on a device (btn-share-link). Take one off this list when it works.
for (const id of ['btn-motion-toggle', 'btn-share-link', 'btn-audio-rec', 'utils-tab']) {
  swap(`the button "${id}"`, new RegExp(`\\s*<button[^>]* id="${id}"[\\s\\S]*?</button>`), '');
}
for (const id of ['pick-wall', 'pick-floor']) {
  swap(`the colour "${id}"`, new RegExp(`\\s*<div class="srow"><label for="${id}">.*</div>`), '');
}
// Described in the guide, but there is no way to open them.
for (const feature of ['Interactive Live Code Sandbox', 'Rapier.js 3D Physics Simulation', 'VRM Anime &amp; Cyberpunk Avatars',
  '360° Holodeck Atmospheres', 'WebXR Spatial VR/AR Mode']) {
  swap(`the guide entry "${feature}"`, new RegExp(`\\s*<li><b>${feature}</b>.*</li>`), '');
}
swap('the guide introduction', / WebRTC Multiplayer,/, '');
swap('the guide chapter 3 title', /Selection, Vision &amp; 3D OCR/, 'Selection &amp; Hand Tracking');
swap('the guide chapter 3 dot', /Selection, Hands & 3D OCR/, 'Selection & Hand Tracking');
swap('the guide chapter 5 title', /WebXR, Multiplayer &amp; Audio/, '3D Audio &amp; Sound');
swap('the guide chapter 5 dot', /WebXR, Multiplayer & Spatial Audio/, '3D Audio & Sound');
swap('the guide chapter 2 title', /3D Creation, Splats &amp; Live Code/, '3D Creation, Models &amp; Maps');
swap('the guide chapter 2 dot', /3D Creation, Splats & Code/, '3D Creation, Models & Maps');
swap('the guide chapter 4 title', /Physics, Avatars &amp; Holodecks/, 'Avatars');
swap('the guide chapter 4 dot', /Rapier Physics, Avatars & Holodecks/, 'Avatars');
swap('physics in the guide introduction', / Real-Time Physics,/, '');
swap('the end of the guide', /(<button class="guide-skip"[^>]*>.*?<\/button>)/,
  `$1\n    <a id="privacy-link" href="${PRIVACY_POLICY}" style="display:block;padding:14px;text-align:center;font-size:13px;color:#9cc2ff">Privacy policy</a>`);
fs.writeFileSync(path.join(out, 'index.html'), html);
fs.copyFileSync(path.join(here, 'android-bridge.js'), path.join(out, 'android-bridge.js'));

// ── Offline check: nothing the app needs to start may come from the internet ──
const NOT_IN_APP = /agent[\\/](copilot|vertex_search)\.js$/; // checked in the finished file below
const appText = [
  html,
  ...fs.readdirSync(path.join(v2, 'src'), { recursive: true })
    .filter(f => f.endsWith('.js') && !NOT_IN_APP.test(f))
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
// ── Copilot check: the privacy policy says the app never sends voice to our server ──
const bundle = fs.readFileSync(path.join(out, 'app.js'), 'utf8');
const visibleHtml = html.replace(/<!--[\s\S]*?-->/g, '');
if (/\.run\.app|\/gemini\/|World Copilot/.test(bundle) || /copilot/i.test(visibleHtml)) {
  console.error(`The Android app still contains Copilot or its server address.
Fix: keep AI server calls inside v2/src/agent/copilot.js or vertex_search.js, which are left out of this app,
and remove any Copilot text in build-web.mjs. If Copilot is meant to ship, read no-copilot.js first.`);
  process.exit(1);
}
console.log(`Web app built for offline use: ${out}`);
