const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT || 3000);
const MIME_TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.spz': 'application/octet-stream',
  '.splat': 'application/octet-stream',
  '.ply': 'application/octet-stream',
  '.sog': 'application/octet-stream',
  '.ksplat': 'application/octet-stream',
  '.bin': 'application/octet-stream',
  '.wasm': 'application/wasm'
};

// Only the two apps are handed out, never the rest of this folder or computer.
const APPS = ['v2', 'classic'].map(dir => path.join(__dirname, dir) + path.sep);
// A website could point its own name at this computer to read from here, so other names are refused.
const OWN_NAME = /^(localhost|127\.0\.0\.1)(:\d+)?$/i;

const server = http.createServer((req, res) => {
  const refuse = (code, text) => { res.writeHead(code); res.end(`${code} ${text}`); };
  if (!OWN_NAME.test(req.headers.host || '')) return refuse(403, 'Forbidden');

  let urlPath;
  try {
    urlPath = decodeURIComponent(req.url.split('?')[0]); // strip query string before comparing/joining
  } catch {
    return refuse(400, 'Bad Request');
  }
  if (urlPath.includes('\0')) return refuse(400, 'Bad Request');

  // Same addresses as vercel.json: the app at /, the classic app at /classic/.
  let normalizedPath = urlPath.replace(/^\/(src|styles|assets)\//, '/v2/$1/');
  if (normalizedPath === '/classic' || normalizedPath === '/classic/') normalizedPath = 'classic/index.html';
  if (normalizedPath === '/' || normalizedPath === '/v2' || normalizedPath === '/v2/' || normalizedPath === 'v2' || normalizedPath === 'v2/') {
    normalizedPath = 'v2/index.html';
  }
  let filePath = path.join(__dirname, normalizedPath);
  if (!APPS.some(dir => filePath.startsWith(dir))) return refuse(404, 'Not Found');
  let extname = path.extname(filePath);

  fs.readFile(filePath, (err, content) => {
    if (err) {
      if (err.code === 'ENOENT') {
        res.writeHead(404);
        res.end('404 Not Found');
      } else {
        res.writeHead(500);
        res.end('500 Internal Error');
      }
    } else {
      res.writeHead(200, { 'Content-Type': MIME_TYPES[extname] || 'application/octet-stream' });
      res.end(content, 'utf-8');
    }
  });
});

if (require.main === module) {
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`Server running at http://127.0.0.1:${PORT}/`);
  });
}

module.exports = { server };
