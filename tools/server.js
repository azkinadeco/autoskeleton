const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 4173;
const ROOT = path.resolve(__dirname, '..', 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function pipeRemote(targetUrl, req, res, extraHeaders = {}) {
  const target = new URL(targetUrl);
  const headers = { ...req.headers, host: target.host, ...extraHeaders };
  delete headers.origin;
  delete headers.referer;
  const up = https.request(target, { method: req.method, headers }, (r) => {
    if ((r.statusCode === 301 || r.statusCode === 302) && r.headers.location && req.method === 'GET') {
      return pipeRemote(r.headers.location, req, res, extraHeaders);
    }
    res.writeHead(r.statusCode || 502, r.headers);
    r.pipe(res);
  });
  up.on('error', (e) => {
    res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: e.message }));
  });
  req.pipe(up);
}

function proxyAutoSprite(req, res) {
  const urlObj = new URL(req.url, 'http://localhost');
  const subPath = urlObj.pathname.slice('/api/as'.length);

  if (subPath === '/_status') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ hasServerKey: Boolean(process.env.AUTOSPRITE_API_KEY) }));
    return;
  }

  if (subPath === '/_fetch') {
    const targetUrl = urlObj.searchParams.get('url') || '';
    if (!/^https:\/\/[a-z0-9.-]+/i.test(targetUrl)) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Invalid URL' }));
      return;
    }
    return pipeRemote(targetUrl, req, res);
  }

  const target = 'https://www.autosprite.io/api/v1' + subPath + (urlObj.search || '');
  const extraHeaders = {};
  if (!req.headers['x-api-key'] && process.env.AUTOSPRITE_API_KEY) {
    extraHeaders['x-api-key'] = process.env.AUTOSPRITE_API_KEY;
  }
  pipeRemote(target, req, res, extraHeaders);
}

const server = http.createServer((req, res) => {
  if ((req.url || '').startsWith('/api/as/')) return proxyAutoSprite(req, res);
  const urlPath = (req.url || '/').split('?')[0];
  let filePath = path.join(ROOT, urlPath === '/' ? 'index.html' : urlPath);

  if (!filePath.startsWith(ROOT)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': 'no-cache',
    });
    fs.createReadStream(filePath).pipe(res);
  });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`\n  Auto Skeleton Studio berjalan di:`);
  console.log(`  http://127.0.0.1:${PORT}\n`);
  console.log(`  Tekan Ctrl+C untuk berhenti.\n`);
});
