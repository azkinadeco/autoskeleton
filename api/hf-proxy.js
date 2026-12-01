const https = require('https');

const ALLOWED_HOSTS = new Set([
  'api.spriterrific.com',
  'spriterrific.com',
  'api.spritecook.ai',
  'spritecook.ai',
]);

function isAllowedTarget(urlStr) {
  try {
    const u = new URL(urlStr);
    if (u.protocol !== 'https:') return false;
    if (u.hostname.endsWith('.hf.space') || u.hostname === 'huggingface.co') return true;
    return ALLOWED_HOSTS.has(u.hostname);
  } catch {
    return false;
  }
}

const ALLOWED_HEADERS = ['authorization', 'x-api-key', 'content-type', 'content-length', 'accept'];

function pipeToTarget(targetUrl, req, res, depth = 0) {
  const target = new URL(targetUrl);
  const method = req.method || 'GET';
  const headers = { host: target.host };
  for (const h of ALLOWED_HEADERS) {
    if (req.headers[h]) headers[h] = req.headers[h];
  }

  const up = https.request(target, { method, headers }, (r) => {
    if ((r.statusCode === 301 || r.statusCode === 302) && r.headers.location && method === 'GET' && depth < 3) {
      const nextUrl = new URL(r.headers.location, target).toString();
      if (isAllowedTarget(nextUrl)) return pipeToTarget(nextUrl, req, res, depth + 1);
    }
    const outHeaders = {};
    if (r.headers['content-type']) outHeaders['content-type'] = r.headers['content-type'];
    if (r.headers['content-length']) outHeaders['content-length'] = r.headers['content-length'];
    res.writeHead(r.statusCode || 502, outHeaders);
    r.pipe(res);
  });

  up.on('error', (err) => {
    res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: err.message }));
  });

  if (method === 'GET' || method === 'HEAD') up.end();
  else req.pipe(up);
}

module.exports = (req, res) => {
  const urlObj = new URL(req.url, 'http://localhost');
  const targetUrl = urlObj.searchParams.get('url') || '';
  if (!isAllowedTarget(targetUrl)) {
    res.writeHead(400, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Target host not allowed. Only *.hf.space, spriterrific.com, spritecook.ai are permitted.' }));
    return;
  }
  pipeToTarget(targetUrl, req, res);
};

module.exports.config = {
  api: {
    bodyParser: false,
  },
};
