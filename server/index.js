const express = require('express');
const path = require('path');

require('./lib/env').loadEnv();

const { getRecordsStore } = require('./lib/recordsStore');
const { computeDashboard, computeTrends, computeHistory, computeAiReport } = require('./lib/stats');
const { getFiberCatalog } = require('./lib/fiber');
const { exportCsv, exportJson } = require('./lib/export');
const { supabaseLogin, supabaseSignup, supabaseRefresh, supabaseGetUser } = require('./lib/supabase');
const { getUserDataStore } = require('./lib/userDataStore');
const { analyzeAiReport } = require('./lib/aiService');
const { rateLimitByIp, rateLimitByIpAndEmail } = require('./lib/rateLimit');
const { sha256Hex, revokeRefreshToken } = require('./lib/mysqlAuth');
const { mysqlConfigured, getMysqlPool } = require('./lib/mysqlPool');

const app = express();
const port = process.env.PORT || 3000;
const host = process.env.HOST || '127.0.0.1';
const publicDir = path.join(__dirname, '..', 'public');

app.use(express.json({ limit: '1mb' }));
app.use((req, res, next) => {
  const origin = String(req.headers.origin || '');
  const allowed = String(process.env.CORS_ORIGINS || '')
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);

  if (!origin || !allowed.length || !allowed.includes(origin)) {
    if (req.method === 'OPTIONS' && req.path.startsWith('/api/')) {
      res.status(204).end();
      return;
    }
    next();
    return;
  }

  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-Device-Id');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});
app.use(
  express.static(publicDir, {
    setHeaders(res, filePath) {
      if (filePath.endsWith('sw.js') || filePath.endsWith('manifest.webmanifest')) {
        res.setHeader('Cache-Control', 'no-store');
      }
      if (filePath.endsWith('manifest.webmanifest')) {
        res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
      }
    },
  })
);

app.get('/healthz', (req, res) => {
  res.json({ ok: true });
});

app.get('/readyz', async (req, res) => {
  const provider = (() => {
    const explicit = String(process.env.AUTH_PROVIDER || '').trim().toLowerCase();
    if (explicit) return explicit;
    if (mysqlConfigured()) return 'mysql';
    return 'supabase_or_local';
  })();

  if (provider === 'mysql') {
    if (!mysqlConfigured()) {
      res.status(503).json({ ok: false, error: 'mysql not configured' });
      return;
    }
    try {
      const pool = getMysqlPool();
      await Promise.race([
        pool.execute('select 1'),
        new Promise((_, reject) => setTimeout(() => reject(new Error('mysql ping timeout')), 1500)),
      ]);
      res.json({ ok: true, provider });
      return;
    } catch (error) {
      res.status(503).json({ ok: false, provider, error: error.message || String(error) });
      return;
    }
  }

  res.json({ ok: true, provider });
});

app.get('/api/dashboard', async (req, res) => {
  const store = getRecordsStore(req);
  const records = await store.listRecords();
  const profile = await getUserDataStore(req).getProfile();
  res.json(computeDashboard({ records, profile }));
});

app.get('/api/trends', async (req, res) => {
  const store = getRecordsStore(req);
  const records = await store.listRecords();
  res.json(computeTrends({ records }));
});

app.get('/api/history', async (req, res) => {
  const store = getRecordsStore(req);
  const records = await store.listRecords();
  res.json(computeHistory({ records }));
});

app.get('/api/history/:id', async (req, res) => {
  const store = getRecordsStore(req);
  const record = await store.getRecordById(req.params.id);
  if (!record) {
    res.status(404).json({ error: 'Record not found' });
    return;
  }
  res.json(record);
});

app.post('/api/records', async (req, res) => {
  const store = getRecordsStore(req);
  const { shape, colorIndex, smoothness, note, occurredAt, flags, tags } = req.body || {};
  if (!shape) {
    res.status(400).json({ error: 'Shape is required' });
    return;
  }

  const record = await store.createRecord({
    shape: Number(shape),
    colorIndex: Number.isFinite(colorIndex) ? Number(colorIndex) : 2,
    smoothness: Number.isFinite(smoothness) ? Number(smoothness) : 50,
    note: typeof note === 'string' ? note : '',
    tags: Array.isArray(tags) ? tags.map(String) : [],
    occurredAt: occurredAt ? String(occurredAt) : undefined,
    flags: flags && typeof flags === 'object' ? flags : undefined,
  });

  res.json({ record });
});

app.put('/api/records/:id', async (req, res) => {
  const store = getRecordsStore(req);
  const { shape, colorIndex, smoothness, note, occurredAt, flags, tags } = req.body || {};
  const record = await store.updateRecord(req.params.id, {
    shape: shape !== undefined ? Number(shape) : undefined,
    colorIndex: colorIndex !== undefined ? Number(colorIndex) : undefined,
    smoothness: smoothness !== undefined ? Number(smoothness) : undefined,
    note: note !== undefined ? String(note) : undefined,
    tags: tags !== undefined ? (Array.isArray(tags) ? tags.map(String) : []) : undefined,
    occurredAt: occurredAt !== undefined ? String(occurredAt) : undefined,
    flags: flags && typeof flags === 'object' ? flags : undefined,
  });
  if (!record) {
    res.status(404).json({ error: 'Record not found' });
    return;
  }
  res.json({ record });
});

app.delete('/api/records/:id', async (req, res) => {
  const store = getRecordsStore(req);
  const result = await store.deleteRecord(req.params.id);
  if (result?.notFound) {
    res.status(404).json({ error: 'Record not found' });
    return;
  }
  res.status(204).send();
});

app.get('/api/profile', async (req, res) => {
  const profile = await getUserDataStore(req).getProfile();
  res.json(profile);
});

app.put('/api/profile', async (req, res) => {
  const profile = await getUserDataStore(req).updateProfile(req.body || {});
  res.json(profile);
});

app.get('/api/reminders', async (req, res) => {
  const reminders = await getUserDataStore(req).getReminders();
  res.json(reminders);
});

app.put('/api/reminders', async (req, res) => {
  const reminders = await getUserDataStore(req).updateReminders(req.body || {});
  res.json(reminders);
});

app.get('/api/ai-report', async (req, res) => {
  const store = getRecordsStore(req);
  const records = await store.listRecords();
  const base = await computeAiReport({ records });
  const ai = await analyzeAiReport(req, { records, force: false }).catch(() => null);
  res.json(ai ? { ...base, ...ai } : base);
});

app.post('/api/ai-report/refresh', async (req, res) => {
  const store = getRecordsStore(req);
  const records = await store.listRecords();
  const base = await computeAiReport({ records });
  const ai = await analyzeAiReport(req, { records, force: true }).catch(() => null);
  res.json(ai ? { ...base, ...ai } : base);
});

app.post('/api/ai-report/share', (req, res) => {
  res.status(200).json({ ok: true });
});

app.post('/api/ai-report/export', (req, res) => {
  res.status(200).json({ ok: true });
});

app.get('/api/fiber', (req, res) => {
  res.json(getFiberCatalog());
});

app.get('/api/fiber/favorites', async (req, res) => {
  const data = await getUserDataStore(req).getFiberFavorites();
  res.json(data);
});

app.put('/api/fiber/favorites', async (req, res) => {
  const data = await getUserDataStore(req).updateFiberFavorites(req.body || {});
  res.json(data);
});

app.get('/api/tags', async (req, res) => {
  try {
    const tags = await getUserDataStore(req).listTags();
    res.json({ tags });
  } catch (error) {
    res.status(400).json({ error: error.message || 'Failed to load tags' });
  }
});

app.post('/api/tags', async (req, res) => {
  try {
    const tag = await getUserDataStore(req).upsertTag(req.body || {});
    res.json(tag);
  } catch (error) {
    res.status(400).json({ error: error.message || 'Failed to save tag' });
  }
});

app.delete('/api/tags/:id', async (req, res) => {
  try {
    const result = await getUserDataStore(req).deleteTag(req.params.id);
    res.json(result);
  } catch (error) {
    res.status(400).json({ error: error.message || 'Failed to delete tag' });
  }
});

app.get('/api/export/json', async (req, res) => {
  const store = getRecordsStore(req);
  const records = await store.listRawRecords();
  const includeNote = req.query.includeNote !== '0';
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="wlm-export.json"');
  res.send(exportJson(records, { includeNote }));
});

app.get('/api/export/csv', async (req, res) => {
  const store = getRecordsStore(req);
  const records = await store.listRawRecords();
  const includeNote = req.query.includeNote !== '0';
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="wlm-export.csv"');
  res.send(exportCsv(records, { includeNote }));
});

app.post('/api/sync/now', async (req, res) => {
  const store = getRecordsStore(req);
  const force = Boolean(req.body?.force);
  const result = await store.ensureSynced({ force }).catch((error) => ({ enabled: true, error: error.message || String(error) }));
  res.json(result);
});

app.post(
  '/api/supabase/login',
  rateLimitByIpAndEmail({ windowMs: 10 * 60_000, max: 20, message: 'Too many login attempts' }),
  async (req, res) => {
  try {
    const session = await supabaseLogin(req.body || {});
    res.json(session);
  } catch (error) {
    res.status(400).json({ error: error.message || 'Login failed' });
  }
  }
);

app.post(
  '/api/supabase/signup',
  rateLimitByIpAndEmail({ windowMs: 60 * 60_000, max: 10, message: 'Too many signup attempts' }),
  async (req, res) => {
  try {
    const result = await supabaseSignup(req.body || {});
    res.json(result);
  } catch (error) {
    res.status(400).json({ error: error.message || 'Signup failed' });
  }
  }
);

app.post(
  '/api/supabase/refresh',
  rateLimitByIp({ windowMs: 10 * 60_000, max: 60, message: 'Too many refresh attempts' }),
  async (req, res) => {
  try {
    const session = await supabaseRefresh(req.body || {});
    res.json(session);
  } catch (error) {
    res.status(400).json({ error: error.message || 'Refresh failed' });
  }
  }
);

app.post('/api/supabase/logout', rateLimitByIp({ windowMs: 5 * 60_000, max: 60 }), async (req, res) => {
  try {
    const provider = (() => {
      const explicit = String(process.env.AUTH_PROVIDER || '').trim().toLowerCase();
      if (explicit) return explicit;
      if (mysqlConfigured()) return 'mysql';
      return 'supabase_or_local';
    })();
    if (provider !== 'mysql' || !mysqlConfigured()) {
      res.json({ ok: true, skipped: true });
      return;
    }
    const refreshToken = String(req.body?.refresh_token || req.body?.refreshToken || '').trim();
    if (!refreshToken) {
      res.status(400).json({ error: 'Refresh token is required' });
      return;
    }
    const pool = getMysqlPool();
    await revokeRefreshToken(pool, sha256Hex(refreshToken));
    res.json({ ok: true });
  } catch (error) {
    res.status(400).json({ error: error.message || 'Logout failed' });
  }
});

app.get('/api/supabase/user', rateLimitByIp({ windowMs: 5 * 60_000, max: 120 }), async (req, res) => {
  try {
    const user = await supabaseGetUser(req);
    res.json(user);
  } catch (error) {
    res.status(401).json({ error: error.message || 'Unauthorized' });
  }
});

app.get('/', (req, res) => {
  res.sendFile(path.join(publicDir, 'index.html'));
});

app.listen(port, host, () => {
  console.log(`Server running on http://${host}:${port}`);
});
