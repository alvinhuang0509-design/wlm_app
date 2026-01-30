const { safeDate } = require('./dates');
const { supabaseEnabledForRequest } = require('./supabase');

const cache = new Map();

function aiConfig() {
  const baseUrl = process.env.AI_BASE_URL || '';
  const apiKey = process.env.AI_API_KEY || '';
  const model = process.env.AI_MODEL || 'gpt-4o-mini';
  const ttlSeconds = Number(process.env.AI_TTL_SECONDS || 21600);
  return { baseUrl, apiKey, model, ttlSeconds };
}

function aiEnabled() {
  const { baseUrl, apiKey } = aiConfig();
  return Boolean(baseUrl && apiKey);
}

function getAiCacheKey(req) {
  if (supabaseEnabledForRequest(req)) {
    const header = String(req.headers.authorization || '');
    const match = header.match(/^Bearer\s+(.+)$/i);
    if (match) return `supabase:${match[1].slice(0, 24)}`;
  }
  const device = String(req.headers['x-device-id'] || 'web');
  return `device:${device}`;
}

function summarizeRecords(records) {
  const now = new Date();
  const week = (records || []).filter((r) => {
    const date = safeDate(r.occurredAt);
    if (!date) return false;
    const diff = now.getTime() - date.getTime();
    return diff >= 0 && diff <= 86400000 * 7;
  });

  const byDay = new Map();
  const bristolCounts = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0 };
  const colorCounts = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let bloodCount = 0;
  let highPainCount = 0;
  let highUrgencyCount = 0;

  const times = [];
  for (const r of week) {
    const date = safeDate(r.occurredAt);
    if (!date) continue;
    const dayKey = date.toISOString().slice(0, 10);
    byDay.set(dayKey, (byDay.get(dayKey) || 0) + 1);

    const shape = Number(r.shape) || 4;
    if (bristolCounts[shape] !== undefined) bristolCounts[shape] += 1;
    const colorIndex = Number(r.colorIndex);
    if (colorCounts[colorIndex] !== undefined) colorCounts[colorIndex] += 1;

    if (r.flags?.blood) bloodCount += 1;
    if (Number(r.flags?.painLevel) >= 2) highPainCount += 1;
    if (Number(r.flags?.urgencyLevel) >= 2) highUrgencyCount += 1;

    times.push(date.getTime());
  }

  times.sort((a, b) => a - b);
  const intervalsHours = [];
  for (let i = 1; i < times.length; i++) {
    intervalsHours.push((times[i] - times[i - 1]) / 3600000);
  }
  const avgIntervalHours = intervalsHours.length
    ? Math.round((intervalsHours.reduce((a, b) => a + b, 0) / intervalsHours.length) * 10) / 10
    : null;

  const total = week.length;
  const activeDays = byDay.size;
  const avgPerDay = activeDays ? Math.round((total / activeDays) * 10) / 10 : 0;

  const idealCount = (bristolCounts[3] || 0) + (bristolCounts[4] || 0) + (bristolCounts[5] || 0);
  const idealRate = total ? Math.round((idealCount / total) * 100) : 0;

  return {
    windowDays: 7,
    totalRecords: total,
    activeDays,
    avgPerDay,
    avgIntervalHours,
    bristolCounts,
    idealRate,
    colorCounts,
    redFlags: {
      bloodCount,
      highPainCount,
      highUrgencyCount,
    },
  };
}

function normalizeBaseUrl(baseUrl) {
  const trimmed = String(baseUrl || '').replace(/\/+$/, '');
  if (!trimmed) return '';
  if (trimmed.endsWith('/v1')) return trimmed;
  return `${trimmed}/v1`;
}

async function callAi(summary) {
  const { baseUrl, apiKey, model } = aiConfig();
  const url = `${normalizeBaseUrl(baseUrl)}/chat/completions`;

  const system = [
    '你是「窝了么」App 的 AI 肠道健康管家。',
    '只能使用用户提供的“统计摘要”作答；不要要求或推测原始明细、不要输出隐私敏感内容。',
    '输出必须是严格 JSON（不要 markdown），形如：{"score":92,"summary":"...","advice":"..."}。',
    'score 0-100，summary 1-2 句，advice 2-4 句，中文，包含免责声明（不能替代医生）。',
  ].join('\n');

  const user = [
    '请基于以下 7 天统计摘要生成周报：',
    JSON.stringify(summary),
  ].join('\n');

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      temperature: 0.4,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `AI request failed (${response.status})`);
  }

  const json = await response.json();
  const content = json?.choices?.[0]?.message?.content;
  if (!content) throw new Error('AI response missing content');
  return content;
}

function parseAiJson(content) {
  const text = String(content || '').trim();
  try {
    return JSON.parse(text);
  } catch {
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) throw new Error('AI response is not JSON');
    return JSON.parse(match[0]);
  }
}

async function analyzeAiReport(req, { records, force = false } = {}) {
  if (!aiEnabled()) return null;

  const key = getAiCacheKey(req);
  const { ttlSeconds } = aiConfig();
  const cached = cache.get(key);
  const now = Date.now();
  if (!force && cached && now - cached.ts < ttlSeconds * 1000) {
    return cached.value;
  }

  const summary = summarizeRecords(records);
  const raw = await callAi(summary);
  const parsed = parseAiJson(raw);
  const result = {
    score: Number.isFinite(Number(parsed.score)) ? Number(parsed.score) : undefined,
    summary: typeof parsed.summary === 'string' ? parsed.summary : undefined,
    advice: typeof parsed.advice === 'string' ? parsed.advice : undefined,
  };

  cache.set(key, { ts: now, value: result });
  return result;
}

module.exports = { analyzeAiReport, aiEnabled };

