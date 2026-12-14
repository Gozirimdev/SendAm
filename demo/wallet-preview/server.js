const fs = require('node:fs/promises');
const fsSync = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const ROOT = __dirname;

// Load the ignored local .env when present, while allowing Render to configure
// the service entirely through dashboard environment variables.
try {
  const envText = fsSync.readFileSync(path.join(ROOT, '.env'), 'utf8');
  for (const line of envText.split(/\r?\n/)) {
    const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!match || process.env[match[1]] !== undefined) continue;
    let value = match[2];
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    process.env[match[1]] = value;
  }
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

// Load the simulator only after .env has been parsed because its storage
// module reads DEMO_DATA_DIR during initialization.
const walletPreview = require('./api/wallet-preview.service');

const HOST = process.env.DEMO_HOST || '127.0.0.1';
const PORT = Number(process.env.PORT) || 4178;
const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
};

const sendError = (res, status, message) => {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(JSON.stringify({ status: 'fail', message, demo: true }));
};

const serveStatic = async (pathname, res) => {
  const requested = pathname === '/' ? '/index.html' : pathname;
  // Never expose environment files, database code, or ledger data as assets.
  if (!['/index.html', '/styles.css', '/account.css', '/app.js'].includes(requested)) {
    return sendError(res, 404, 'Not found.');
  }
  const filePath = path.resolve(ROOT, `.${requested}`);
  if (!filePath.startsWith(`${ROOT}${path.sep}`)) return sendError(res, 404, 'Not found.');
  try {
    const content = await fs.readFile(filePath);
    res.writeHead(200, {
      'Content-Type': CONTENT_TYPES[path.extname(filePath)] || 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
    });
    res.end(content);
  } catch {
    sendError(res, 404, 'Not found.');
  }
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  try {
    if (url.pathname.startsWith('/api/')) {
      const handled = await walletPreview.handle(req, res, url);
      if (handled !== null) return;
      return sendError(res, 404, 'Unknown pitch-demo endpoint.');
    }
    if (req.method === 'GET') return await serveStatic(url.pathname, res);
    return sendError(res, 405, 'Method not allowed.');
  } catch (error) {
    const status = Number(error.status) || 500;
    if (status >= 500) console.error(`[pitch-demo] ${error.message}`);
    return sendError(res, status, error.message || 'Something went wrong.');
  }
});

server.listen(PORT, HOST, () => {
  console.log(`SendAm wallet pitch demo running at http://${HOST}:${PORT}`);
  console.log('Simulation mode: fake addresses, demo balances, and SendAm-internal transfers only.');
  console.log('Wallet creation limit: 100.');
  console.log(`Demo storage: ${process.env.DATABASE_URL ? 'PostgreSQL' : 'local file'}`);
  if (process.env.RENDER_SERVICE_ID && !process.env.DATABASE_URL && !process.env.DEMO_DATA_DIR) {
    console.warn('DEMO_DATA_DIR is not set. Demo wallet data will be lost when this Render service restarts or redeploys.');
  }
});
