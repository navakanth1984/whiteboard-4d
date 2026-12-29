// The Voice button must say what the microphone is really doing.
import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const here = path.dirname(fileURLToPath(import.meta.url));
const element = () => ({ style: {}, textContent: '', innerHTML: '', classList: { add() {}, remove() {}, toggle() {} }, addEventListener() {} });
const page = {};
let voice, mic, starts;

class FakeRecognition {
  constructor() { mic = this; }
  start() { starts++; }
  stop() { this.onend?.(); }
}

before(async () => {
  globalThis.window = globalThis;
  globalThis.SpeechRecognition = FakeRecognition;
  globalThis.document = { getElementById: id => (page[id] ??= element()), createElement: element, body: { appendChild() {} } };
  const outfile = path.join(here, '../node_modules/.cache/voice-test.mjs');
  await build({
    entryPoints: [path.join(here, '../../../v2/src/agent/voice_commands.js')], outfile, bundle: true, format: 'esm', logLevel: 'error',
    plugins: [{ name: 'only-voice', setup(b) {
      b.onResolve({ filter: /.*/ }, a => a.kind === 'entry-point' || a.path.endsWith('/plain.js') ? null : { path: a.path, namespace: 'stub' });
      b.onLoad({ filter: /flight\.js$/, namespace: 'stub' }, () => ({ contents: 'exports.runNavigation = words => (globalThis.spoken = words, "moving")' }));
      b.onLoad({ filter: /scene\.js$/, namespace: 'stub' }, () => ({ contents: 'exports.getSceneState = () => ({})' }));
      b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'module.exports = {}' }));
    } }]
  });
  voice = await import(pathToFileURL(outfile));
});
beforeEach(() => { voice.stopVoiceRecognition(); starts = 0; });

const label = () => page['voice-status-lbl'].textContent;
const refuse = error => { mic.onerror({ error }); mic.onend(); };

for (const error of ['not-allowed', 'service-not-allowed']) {
  test(`${error}: the button says the mic was denied, and the next tap asks again`, () => {
    voice.toggleVoiceRecognition();
    refuse(error);
    assert.equal(label(), 'MIC DENIED');
    assert.equal(voice.isVoiceActive(), false);
    assert.equal(starts, 1, 'it must not ask again by itself');
    voice.toggleVoiceRecognition();
    assert.equal(starts, 2, 'the next tap did not ask for the microphone');
  });
}

test('a pause in speech keeps listening', () => {
  voice.toggleVoiceRecognition();
  mic.onerror({ error: 'no-speech' });
  mic.onend();
  assert.equal(starts, 2);
  assert.equal(label(), 'VOICE ON');
});

test('tapping again turns it off', () => {
  voice.toggleVoiceRecognition();
  voice.toggleVoiceRecognition();
  assert.equal(label(), 'VOICE');
  assert.equal(voice.isVoiceActive(), false);
  assert.equal(starts, 1);
});

test('spoken words reach the navigation commands', () => {
  voice.toggleVoiceRecognition();
  mic.onresult({ results: [[{ transcript: ' go up and forward ' }]] });
  assert.equal(globalThis.spoken, 'go up and forward');
  assert.match(page['voice-hud'].innerHTML, /moving/);
});
