// The local server hands out the two apps and nothing else on this computer.
import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const { server } = createRequire(import.meta.url)('../../../server.cjs');
await new Promise(done => server.listen(0, '127.0.0.1', done));
const { port } = server.address();
test.after(() => server.close());

// A plain socket: fetch and browsers tidy up ".." before sending it.
const ask = (path, host = `127.0.0.1:${port}`) => new Promise((done, fail) => {
  const socket = net.connect(port, '127.0.0.1', () =>
    socket.write(`GET ${path} HTTP/1.1\r\nHost: ${host}\r\nConnection: close\r\n\r\n`));
  let reply = '';
  socket.on('data', d => { reply += d; });
  socket.on('error', fail);
  socket.on('close', () => done({ status: Number(reply.split(' ')[1]), reply }));
});
const file = path => readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8');

test('the addresses the live site has work here too', async () => {
  const title = path => file(path).match(/<title>.*?<\/title>/)[0];
  for (const path of ['/', '/?a=1', '/v2', '/v2/']) {
    const { status, reply } = await ask(path);
    assert.equal(status, 200, path);
    assert.ok(reply.includes(title('v2/index.html')), path);
  }
  for (const path of ['/classic', '/classic/']) {
    const { status, reply } = await ask(path);
    assert.equal(status, 200, path);
    assert.ok(reply.includes(title('classic/index.html')), path);
  }
  for (const path of ['/src/main.js', '/v2/src/main.js', '/styles/main.css']) assert.equal((await ask(path)).status, 200, path);
  assert.equal((await ask('/src/no-such-file.js')).status, 404);
});

test('nothing outside the two apps is handed out', async () => {
  // Every one of these leads to server.cjs, which exists, so a 404 means it was refused.
  for (const path of ['/server.cjs', '/v2/../server.cjs', '/src/../../server.cjs', '/v2/..\\server.cjs',
    '/v2/..%2fserver.cjs', '/v2/..%5cserver.cjs', '/v2/%2e%2e/server.cjs', '/classic/../server.cjs',
    '/v2-other/../server.cjs', '//server.cjs']) {
    const { status, reply } = await ask(path);
    assert.equal(status, 404, path);
    assert.ok(!reply.includes('createServer'), path);
  }
  for (const path of ['/.git', '/.gitignore', '/android/web/package.json', '/vercel.json']) assert.equal((await ask(path)).status, 404, path);
});

test('a folder whose name only starts like an app is not handed out', async t => {
  const dir = mkdtempSync(fileURLToPath(new URL('../../../v2-', import.meta.url)));
  t.after(() => rmSync(dir, { recursive: true }));
  writeFileSync(join(dir, 'private.txt'), 'private');
  assert.equal((await ask(`/${basename(dir)}/private.txt`)).status, 404);
});

test('another website cannot read it by pointing its own name at this computer', async () => {
  for (const host of ['evil.example', `evil.example:${port}`, 'localhost.evil.example', '127.0.0.1.evil.example']) {
    assert.equal((await ask('/', host)).status, 403, host);
  }
  for (const host of ['localhost', `localhost:${port}`, '127.0.0.1']) assert.equal((await ask('/', host)).status, 200, host);
});

test('a broken address gets an answer and does not stop the server', async () => {
  for (const path of ['/%ff', '/%', '/v2/%00']) assert.equal((await ask(path)).status, 400, path);
  assert.equal((await ask('/')).status, 200);
});

test('PORT env var overrides the default listening port when run directly', async t => {
  const probe = net.createServer();
  await new Promise(done => probe.listen(0, '127.0.0.1', done));
  const customPort = probe.address().port;
  await new Promise(done => probe.close(done));

  const serverPath = fileURLToPath(new URL('../../../server.cjs', import.meta.url));
  const child = spawn(process.execPath, [serverPath], {
    env: { ...process.env, PORT: String(customPort) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  t.after(() => { if (!child.killed) child.kill(); });

  const line = await new Promise((done, fail) => {
    let out = '';
    const timer = setTimeout(() => fail(new Error(`Server did not listen on ${customPort}; output: ${out}`)), 3000);
    child.stdout.on('data', d => {
      out += d.toString();
      if (out.includes(`127.0.0.1:${customPort}`)) {
        clearTimeout(timer);
        done(out);
      }
    });
    child.on('exit', code => {
      clearTimeout(timer);
      fail(new Error(`Server exited early with code ${code}; output: ${out}`));
    });
  });

  assert.ok(line.includes(`http://127.0.0.1:${customPort}/`));
  const res = await fetch(`http://127.0.0.1:${customPort}/`);
  assert.equal(res.status, 200);
});
