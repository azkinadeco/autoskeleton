const https = require('https');

const ALLOWED_HEADERS = ['x-api-key', 'authorization', 'content-type', 'content-length', 'accept'];

function buildCleanHeaders(req, targetHost, extra = {}) {
  const headers = { host: targetHost };
  for (const name of ALLOWED_HEADERS) {
    if (req.headers[name]) headers[name] = req.headers[name];
  }
  return { ...headers, ...extra };
}

function pipeRemote(targetUrl, req, res, extraHeaders = {}, depth = 0) {
  const target = new URL(targetUrl);
  const method = req.method || 'GET';
  const headers = buildCleanHeaders(req, target.host, extraHeaders);

  const up = https.request(target, { method, headers }, (r) => {
    if ((r.statusCode === 301 || r.statusCode === 302) && r.headers.location && method === 'GET' && depth < 3) {
      return pipeRemote(r.headers.location, req, res, {}, depth + 1);
    }
    const outHeaders = {};
    if (r.headers['content-type']) outHeaders['content-type'] = r.headers['content-type'];
    if (r.headers['content-length']) outHeaders['content-length'] = r.headers['content-length'];
    if (r.headers['cache-control']) outHeaders['cache-control'] = r.headers['cache-control'];
    res.writeHead(r.statusCode || 502, outHeaders);
    r.pipe(res);
  });

  up.on('error', (err) => {
    res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: err.message }));
  });

  if (method === 'GET' || method === 'HEAD') {
    up.end();
  } else {
    req.pipe(up);
  }
}

module.exports = (req, res) => {
  const urlObj = new URL(req.url, 'http://localhost');
  const rawPath = urlObj.searchParams.get('path') || '';
  const cleanPath = '/' + rawPath.replace(/^\/+/, '');

  if (cleanPath === '/_status') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ hasServerKey: Boolean(process.env.AUTOSPRITE_API_KEY) }));
    return;
  }

  if (cleanPath === '/_fetch') {
    const targetUrl = urlObj.searchParams.get('url') || '';
    if (!/^https:\/\/[a-z0-9.-]+/i.test(targetUrl)) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Invalid URL' }));
      return;
    }
    const cleanReq = { method: 'GET', headers: { accept: '*/*' } };
    return pipeRemote(targetUrl, cleanReq, res);
  }

  urlObj.searchParams.delete('path');
  const qs = urlObj.searchParams.toString();
  const target = 'https://www.autosprite.io/api/v1' + cleanPath + (qs ? '?' + qs : '');

  const extraHeaders = {};
  if (!req.headers['x-api-key'] && process.env.AUTOSPRITE_API_KEY) {
    extraHeaders['x-api-key'] = process.env.AUTOSPRITE_API_KEY;
  }
  pipeRemote(target, req, res, extraHeaders);
};

module.exports.config = {
  api: {
    bodyParser: false,
  },
};
