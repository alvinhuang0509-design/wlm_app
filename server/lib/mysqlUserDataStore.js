const crypto = require('crypto');
const { getMysqlPool } = require('./mysqlPool');
const { getSupabaseUserId, requireSupabaseAuth } = require('./supabase');

function toMysqlDatetime(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().replace('T', ' ').replace('Z', '');
}

function normalizeStringArray(value) {
  if (!Array.isArray(value)) return [];
  return value.map((item) => String(item).trim()).filter(Boolean);
}

function parseJson(value, fallback) {
  if (value === null || value === undefined) return fallback;
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(String(value));
  } catch {
    return fallback;
  }
}

function uuid() {
  return crypto.randomUUID();
}

function createMysqlUserDataStore(req) {
  requireSupabaseAuth(req);
  const userId = getSupabaseUserId(req);
  const pool = getMysqlPool();

  async function getProfile() {
    const [rows] = await pool.execute('select name, quote, points, stats from user_profiles where user_id = ? limit 1', [
      userId,
    ]);
    if (Array.isArray(rows) && rows.length) {
      const row = rows[0];
      const stats = parseJson(row.stats, {});
      return {
        name: row.name || '小乐同学',
        quote: row.quote || '',
        points: Number(row.points || 0),
        stats: stats && typeof stats === 'object' ? stats : { follow: 0, fans: 0, posts: 0 },
      };
    }

    const seeded = {
      name: '小乐同学',
      quote: '“自律给我自由，健康由我做主”',
      points: 0,
      stats: { follow: 0, fans: 0, posts: 0 },
    };
    const now = toMysqlDatetime(new Date());
    await pool.execute(
      'insert into user_profiles (user_id, name, quote, points, stats, created_at, updated_at) values (?,?,?,?,?,?,?)',
      [userId, seeded.name, seeded.quote, seeded.points, JSON.stringify(seeded.stats), now, now]
    );
    return seeded;
  }

  async function updateProfile(patch) {
    const current = await getProfile();
    const next = { ...current };
    if (typeof patch?.name === 'string' && patch.name.trim()) next.name = patch.name.trim();
    if (typeof patch?.quote === 'string') next.quote = patch.quote.trim();
    if (Number.isFinite(Number(patch?.points))) next.points = Number(patch.points);
    if (patch?.stats && typeof patch.stats === 'object') {
      next.stats = {
        ...current.stats,
        ...patch.stats,
      };
    }

    await pool.execute(
      [
        'insert into user_profiles (user_id, name, quote, points, stats, created_at, updated_at)',
        'values (?,?,?,?,?,?,?)',
        'on duplicate key update',
        'name=values(name), quote=values(quote), points=values(points), stats=values(stats), updated_at=values(updated_at)',
      ].join(' '),
      [userId, next.name, next.quote, next.points, JSON.stringify(next.stats), toMysqlDatetime(new Date()), toMysqlDatetime(new Date())]
    );
    return next;
  }

  async function getReminders() {
    const [rows] = await pool.execute(
      'select regular_enabled, times, repeat_text, interval_enabled, interval_minutes from user_reminders where user_id = ? limit 1',
      [userId]
    );
    if (Array.isArray(rows) && rows.length) {
      const row = rows[0];
      const times = parseJson(row.times, []);
      return {
        regularEnabled: Boolean(row.regular_enabled),
        times: normalizeStringArray(Array.isArray(times) ? times : []),
        repeat: String(row.repeat_text || 'daily'),
        intervalEnabled: Boolean(row.interval_enabled),
        intervalMinutes: Number(row.interval_minutes || 60),
      };
    }

    const seeded = {
      regularEnabled: true,
      times: ['08:00', '12:00', '18:00', '21:30'],
      repeat: 'daily',
      intervalEnabled: false,
      intervalMinutes: 60,
    };
    await pool.execute(
      'insert into user_reminders (user_id, regular_enabled, times, repeat_text, interval_enabled, interval_minutes, updated_at) values (?,?,?,?,?,?,?)',
      [
        userId,
        seeded.regularEnabled ? 1 : 0,
        JSON.stringify(seeded.times),
        seeded.repeat,
        seeded.intervalEnabled ? 1 : 0,
        seeded.intervalMinutes,
        toMysqlDatetime(new Date()),
      ]
    );
    return seeded;
  }

  async function updateReminders(payload) {
    const next = {
      regularEnabled: Boolean(payload?.regularEnabled),
      times: normalizeStringArray(payload?.times),
      repeat: String(payload?.repeat || 'daily'),
      intervalEnabled: Boolean(payload?.intervalEnabled),
      intervalMinutes: Number(payload?.intervalMinutes || 60),
    };
    if (!next.times.length) next.times = ['08:00'];

    await pool.execute(
      [
        'insert into user_reminders (user_id, regular_enabled, times, repeat_text, interval_enabled, interval_minutes, updated_at)',
        'values (?,?,?,?,?,?,?)',
        'on duplicate key update',
        'regular_enabled=values(regular_enabled), times=values(times), repeat_text=values(repeat_text),',
        'interval_enabled=values(interval_enabled), interval_minutes=values(interval_minutes), updated_at=values(updated_at)',
      ].join(' '),
      [
        userId,
        next.regularEnabled ? 1 : 0,
        JSON.stringify(next.times),
        next.repeat,
        next.intervalEnabled ? 1 : 0,
        next.intervalMinutes,
        toMysqlDatetime(new Date()),
      ]
    );
    return next;
  }

  async function getFiberFavorites() {
    const [rows] = await pool.execute('select favorites from user_fiber_favorites where user_id = ? limit 1', [userId]);
    const favorites = parseJson(Array.isArray(rows) && rows.length ? rows[0].favorites : '[]', []);
    return { favorites: normalizeStringArray(Array.isArray(favorites) ? favorites : []) };
  }

  async function updateFiberFavorites(payload) {
    const favorites = Array.from(new Set(normalizeStringArray(payload?.favorites)));
    await pool.execute(
      [
        'insert into user_fiber_favorites (user_id, favorites, updated_at)',
        'values (?,?,?)',
        'on duplicate key update favorites=values(favorites), updated_at=values(updated_at)',
      ].join(' '),
      [userId, JSON.stringify(favorites), toMysqlDatetime(new Date())]
    );
    return { favorites };
  }

  async function listTags() {
    const [rows] = await pool.execute(
      'select id, name, color, created_at, updated_at from user_tags where user_id = ? order by updated_at desc',
      [userId]
    );
    return (Array.isArray(rows) ? rows : [])
      .map((r) => ({
        id: String(r.id || ''),
        name: String(r.name || '').trim(),
        color: r.color ? String(r.color) : null,
        createdAt: r.created_at ? String(r.created_at) : null,
        updatedAt: r.updated_at ? String(r.updated_at) : null,
      }))
      .filter((t) => t.id && t.name);
  }

  async function upsertTag(payload) {
    const name = String(payload?.name || '').trim();
    if (!name) throw new Error('Tag name is required');
    const color = payload?.color ? String(payload.color) : null;
    const now = toMysqlDatetime(new Date());

    if (payload?.id) {
      const id = String(payload.id).trim();
      if (!id) throw new Error('Tag id is required');
      await pool.execute(
        'update user_tags set name = ?, color = ?, updated_at = ? where user_id = ? and id = ?',
        [name, color, now, userId, id]
      );
    } else {
      const id = uuid();
      await pool.execute(
        [
          'insert into user_tags (id, user_id, name, color, created_at, updated_at)',
          'values (?,?,?,?,?,?)',
          'on duplicate key update color=values(color), updated_at=values(updated_at)',
        ].join(' '),
        [id, userId, name, color, now, now]
      );
    }

    const [rows] = await pool.execute('select id, name, color, created_at, updated_at from user_tags where user_id = ? and name = ? limit 1', [
      userId,
      name,
    ]);
    const row = Array.isArray(rows) && rows.length ? rows[0] : null;
    if (!row) return { ok: true };
    return {
      id: String(row.id || ''),
      name: String(row.name || '').trim(),
      color: row.color ? String(row.color) : null,
      createdAt: row.created_at ? String(row.created_at) : null,
      updatedAt: row.updated_at ? String(row.updated_at) : null,
    };
  }

  async function deleteTag(id) {
    const tagId = String(id || '').trim();
    if (!tagId) throw new Error('Tag id is required');
    await pool.execute('delete from user_tags where user_id = ? and id = ?', [userId, tagId]);
    return { ok: true };
  }

  return {
    getProfile,
    updateProfile,
    getReminders,
    updateReminders,
    getFiberFavorites,
    updateFiberFavorites,
    listTags,
    upsertTag,
    deleteTag,
  };
}

module.exports = { createMysqlUserDataStore };
