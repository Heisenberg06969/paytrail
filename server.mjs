import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'ledger.json');
const PROFILES_DIR = path.join(DATA_DIR, 'profiles');
const PROFILES_META_FILE = path.join(DATA_DIR, 'profiles.json');
const PORT = Number(process.env.PORT) || 3456;

const DEFAULT_LEDGER = {
  version: 1,
  settings: {
    ledgerTitle: 'Earned',
    ledgerSubtitle: 'Lifetime Career & Work Income Ledger',
    baseCurrency: 'INR',
    lifetimeGoal: 5000000,
    amountMode: 'gross',
    theme: 'dark',
    currencies: {
      INR: { symbol: '₹', locale: 'en-IN' },
      USD: { symbol: '$', locale: 'en-US' },
      EUR: { symbol: '€', locale: 'en-IE' },
      GBP: { symbol: '£', locale: 'en-GB' },
      AED: { symbol: 'AED ', locale: 'en-AE' },
      CAD: { symbol: 'CA$', locale: 'en-CA' },
      AUD: { symbol: 'A$', locale: 'en-AU' },
      SGD: { symbol: 'S$', locale: 'en-SG' }
    },
    exchangeRates: {
      INR: 1,
      USD: 84.5,
      EUR: 91.2,
      GBP: 107.0,
      AED: 23.0,
      CAD: 60.5,
      AUD: 55.0,
      SGD: 63.0
    }
  },
  categories: [
    { id: 'cat-salary', name: 'Salary', color: '#10b981' },
    { id: 'cat-freelance', name: 'Freelance', color: '#6366f1' },
    { id: 'cat-consulting', name: 'Consulting', color: '#f59e0b' },
    { id: 'cat-bonus', name: 'Bonus', color: '#06b6d4' },
    { id: 'cat-equity', name: 'Equity', color: '#8b5cf6' },
    { id: 'cat-product', name: 'Product', color: '#ec4899' },
    { id: 'cat-teaching', name: 'Teaching', color: '#84cc16' },
    { id: 'cat-other', name: 'Other', color: '#64748b' }
  ],
  sources: [
    { id: 'src-fulltime', name: 'Full-Time Job', color: '#10b981', defaultCategory: 'Salary', note: 'Primary employer compensation' },
    { id: 'src-freelance', name: 'Freelance Clients', color: '#6366f1', defaultCategory: 'Freelance', note: 'Direct client projects & retainers' },
    { id: 'src-consulting', name: 'Consulting', color: '#f59e0b', defaultCategory: 'Consulting', note: 'Advisory & technical sessions' },
    { id: 'src-sideproject', name: 'Side Projects', color: '#ec4899', defaultCategory: 'Product', note: 'Apps, templates, digital sales' }
  ],
  entries: []
};

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

async function readProfilesMeta() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.mkdir(PROFILES_DIR, { recursive: true });
  try {
    const raw = await fs.readFile(PROFILES_META_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed.profiles) && parsed.profiles.length) {
      return parsed;
    }
  } catch {
    // Initialize default profile metadata
  }
  const initial = {
    activeProfileId: 'default',
    profiles: [{ id: 'default', name: 'Personal Ledger' }]
  };
  await fs.writeFile(PROFILES_META_FILE, JSON.stringify(initial, null, 2), 'utf8');
  return initial;
}

async function writeProfilesMeta(meta) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const tmpFile = `${PROFILES_META_FILE}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmpFile, JSON.stringify(meta, null, 2), 'utf8');
  await fs.rename(tmpFile, PROFILES_META_FILE);
}

function getProfileDataFile(profileId) {
  if (!profileId || profileId === 'default') return DATA_FILE;
  const safeId = String(profileId).replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeId || safeId === 'default') return DATA_FILE;
  return path.join(PROFILES_DIR, `${safeId}.json`);
}

async function ensureDataFile(targetFile = DATA_FILE) {
  await fs.mkdir(path.dirname(targetFile), { recursive: true });
  try {
    await fs.access(targetFile);
  } catch {
    await fs.writeFile(targetFile, JSON.stringify(DEFAULT_LEDGER, null, 2), 'utf8');
  }
}

async function readLedger(targetFile = null) {
  const file = targetFile || getProfileDataFile((await readProfilesMeta()).activeProfileId);
  await ensureDataFile(file);
  const raw = await fs.readFile(file, 'utf8');
  return JSON.parse(raw);
}

let writeQueue = Promise.resolve();

async function writeLedger(data, targetFile = null) {
  writeQueue = writeQueue.then(async () => {
    const file = targetFile || getProfileDataFile((await readProfilesMeta()).activeProfileId);
    await ensureDataFile(file);
    const tmpFile = `${file}.${process.pid}.${Date.now()}-${Math.random().toString(36).slice(2, 7)}.tmp`;
    await fs.writeFile(tmpFile, JSON.stringify(data, null, 2), 'utf8');
    await fs.rename(tmpFile, file);
  });
  return writeQueue;
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

async function parseJsonBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 10 * 1024 * 1024) {
      throw new Error('Payload too large');
    }
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  return text ? JSON.parse(text) : {};
}

function validateLedgerPayload(payload) {
  if (!payload || typeof payload !== 'object') return false;
  if (!Array.isArray(payload.entries) || !Array.isArray(payload.sources)) return false;
  if (payload.sources.length === 0 || payload.entries.length > 50000) return false;
  if (!payload.settings || typeof payload.settings !== 'object' || Array.isArray(payload.settings)) return false;
  return true;
}

const server = http.createServer(async (req, res) => {
  try {
    const reqUrl = new URL(req.url, `http://127.0.0.1:${PORT}`);
    const pathname = reqUrl.pathname;

    if (pathname === '/api/health' && req.method === 'GET') {
      return sendJson(res, 200, { ok: true, dataFile: DATA_FILE });
    }

    if (pathname === '/api/profiles' && req.method === 'GET') {
      const meta = await readProfilesMeta();
      return sendJson(res, 200, meta);
    }

    if (pathname === '/api/profiles' && req.method === 'POST') {
      const body = await parseJsonBody(req);
      const name = String(body?.name || '').trim();
      if (!name) return sendJson(res, 400, { error: 'Profile name is required' });
      const meta = await readProfilesMeta();
      const id = `prof-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const freshLedger = structuredClone(DEFAULT_LEDGER);
      freshLedger.settings.ledgerTitle = name;
      await writeLedger(freshLedger, getProfileDataFile(id));
      meta.profiles.push({ id, name });
      meta.activeProfileId = id;
      await writeProfilesMeta(meta);
      return sendJson(res, 200, { ok: true, profile: { id, name }, meta });
    }

    if (pathname === '/api/profiles/active' && req.method === 'PUT') {
      const body = await parseJsonBody(req);
      const id = String(body?.id || '');
      const meta = await readProfilesMeta();
      if (!meta.profiles.some((p) => p.id === id)) {
        return sendJson(res, 404, { error: 'Profile not found' });
      }
      meta.activeProfileId = id;
      await writeProfilesMeta(meta);
      return sendJson(res, 200, { ok: true, meta });
    }

    if (pathname === '/api/ledger' && req.method === 'GET') {
      const ledger = await readLedger();
      return sendJson(res, 200, ledger);
    }

    if (pathname === '/api/ledger' && req.method === 'PUT') {
      const body = await parseJsonBody(req);
      if (!validateLedgerPayload(body)) {
        return sendJson(res, 400, { error: 'Invalid ledger payload' });
      }
      const nextLedger = {
        version: 1,
        settings: body.settings,
        categories: Array.isArray(body.categories) ? body.categories : DEFAULT_LEDGER.categories,
        sources: body.sources,
        entries: body.entries
      };
      await writeLedger(nextLedger);
      return sendJson(res, 200, { ok: true, savedAt: new Date().toISOString() });
    }

    // Serve static files from /public
    let safePath = pathname === '/' ? '/index.html' : pathname;
    safePath = path.normalize(safePath).replace(/^(\.\.[/\\])+/, '');
    const fullPath = path.join(PUBLIC_DIR, safePath);

    if (!fullPath.startsWith(PUBLIC_DIR)) {
      res.writeHead(403);
      return res.end('Forbidden');
    }

    try {
      const stat = await fs.stat(fullPath);
      if (stat.isFile()) {
        const ext = path.extname(fullPath);
        const content = await fs.readFile(fullPath);
        res.writeHead(200, {
          'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
          'Cache-Control': 'no-cache'
        });
        return res.end(content);
      }
    } catch {
      // Fallback to index.html for unknown routes
    }

    const indexHtml = await fs.readFile(path.join(PUBLIC_DIR, 'index.html'));
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(indexHtml);
  } catch (err) {
    console.error(err);
    return sendJson(res, 500, { error: err.message || 'Internal server error' });
  }
});

ensureDataFile().then(() => {
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`Earned Lifetime Ledger running at http://127.0.0.1:${PORT}`);
    console.log(`Data persisted to: ${DATA_FILE}`);
  });
});
