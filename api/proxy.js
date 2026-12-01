const https = require('https');

function pipeRemote(targetUrl, req, res, extraHeaders = {}) {
  const target = new URL(targetUrl);
  const headers = { ...req.headers, host: target.host, ...extraHeaders };
  delete headers.origin;
  delete headers.referer;

  const up = https.request(target, { method: req.method, headers }, (r) => {
    // Follow single 301/302 redirect for image assets
    if ((r.statusCode === 301 || r.statusCode === 302) && r.headers.location && req.method === 'GET') {
      return pipeRemote(r.headers.location, req, res, extraHeaders);
    }
    res.writeHead(r.statusCode || 502, r.headers);
    r.pipe(res);
  });
  up.on('error', (err) => {
    res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: err.message }));
  });
  req.pipe(up);
}

module.exports = (req, res) => {
  const urlObj = new URL(req.url, 'http://localhost');
  const rawPath = urlObj.searchParams.get('path') || '';
  const cleanPath = '/' + rawPath.replace(/^\/+/, '');

  // Safe status check: tells browser if server has AUTOSPRITE_API_KEY configured (never leaks key!)
  if (cleanPath === '/_status') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ hasServerKey: Boolean(process.env.AUTOSPRITE_API_KEY) }));
    return;
  }

  // CORS-safe proxy for loading generated AutoSprite PNG/JSON assets onto canvas
  if (cleanPath === '/_fetch') {
    const targetUrl = urlObj.searchParams.get('url') || '';
    if (!/^https:\/\/[a-z0-9.-]+/i.test(targetUrl)) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Invalid URL' }));
      return;
    }
    const headers = {};
    delete req.headers['x-api-key'];
    return pipeRemote(targetUrl, req, res, headers);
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
