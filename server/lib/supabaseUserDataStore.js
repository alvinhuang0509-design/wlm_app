const { supabaseConfig, supabaseFetch, getSupabaseUserId } = require('./supabase');

function nowIso() {
  return new Date().toISOString();
}

function normalizeStringArray(value) {
  if (!Array.isArray(value)) return [];
  return value.map((item) => String(item).trim()).filter(Boolean);
}

async function selectSingle(req, { table, select, userId }) {
  const { supabaseUrl } = supabaseConfig();
  const url = new URL(`${supabaseUrl}/rest/v1/${table}`);
  url.searchParams.set('select', select);
  url.searchParams.append('user_id', `eq.${userId}`);
  const rows = await supabaseFetch(req, url.toString(), { method: 'GET' });
  if (!Array.isArray(rows) || rows.length === 0) return null;
  return rows[0];
}

async function upsertByUserId(req, { table, payload }) {
  const { supabaseUrl } = supabaseConfig();
  const url = new URL(`${supabaseUrl}/rest/v1/${table}`);
  url.searchParams.set('on_conflict', 'user_id');
  const result = await supabaseFetch(req, url.toString(), {
    method: 'POST',
    headers: {
      Prefer: 'resolution=merge-duplicates,return=representation',
    },
    body: JSON.stringify([payload]),
  });
  if (!Array.isArray(result) || !result.length) return payload;
  return result[0];
}

async function listByUserId(req, { table, select, userId, order }) {
  const { supabaseUrl } = supabaseConfig();
  const url = new URL(`${supabaseUrl}/rest/v1/${table}`);
  url.searchParams.set('select', select);
  url.searchParams.append('user_id', `eq.${userId}`);
  if (order) url.searchParams.set('order', order);
  const rows = await supabaseFetch(req, url.toString(), { method: 'GET' });
  return Array.isArray(rows) ? rows : [];
}

function createSupabaseUserDataStore(req) {
  const userId = getSupabaseUserId(req);

  async function getProfile() {
    const existing = await selectSingle(req, {
      table: 'user_profiles',
      select: 'user_id,name,quote,points,stats,created_at,updated_at',
      userId,
    });
    if (existing) {
      return {
        name: existing.name || '小乐同学',
        quote: existing.quote || '',
        points: Number(existing.points || 0),
        stats: existing.stats && typeof existing.stats === 'object' ? existing.stats : { follow: 0, fans: 0, posts: 0 },
      };
    }

    const seeded = await upsertByUserId(req, {
      table: 'user_profiles',
      payload: {
        user_id: userId,
        name: '小乐同学',
        quote: '“自律给我自由，健康由我做主”',
        points: 0,
        stats: { follow: 0, fans: 0, posts: 0 },
        created_at: nowIso(),
        updated_at: nowIso(),
      },
    });
    return {
      name: seeded.name,
      quote: seeded.quote,
      points: Number(seeded.points || 0),
      stats: seeded.stats,
    };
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

    await upsertByUserId(req, {
      table: 'user_profiles',
      payload: {
        user_id: userId,
        name: next.name,
        quote: next.quote,
        points: next.points,
        stats: next.stats,
        updated_at: nowIso(),
      },
    });
    return next;
  }

  async function getReminders() {
    const existing = await selectSingle(req, {
      table: 'user_reminders',
      select: 'user_id,regular_enabled,times,repeat,interval_enabled,interval_minutes,updated_at',
      userId,
    });
    if (existing) {
      const times = Array.isArray(existing.times) ? existing.times : [];
      return {
        regularEnabled: Boolean(existing.regular_enabled),
        times: normalizeStringArray(times),
        repeat: String(existing.repeat || 'daily'),
        intervalEnabled: Boolean(existing.interval_enabled),
        intervalMinutes: Number(existing.interval_minutes || 60),
      };
    }

    const seeded = await upsertByUserId(req, {
      table: 'user_reminders',
      payload: {
        user_id: userId,
        regular_enabled: true,
        times: ['08:00', '12:00', '18:00', '21:30'],
        repeat: 'daily',
        interval_enabled: false,
        interval_minutes: 60,
        updated_at: nowIso(),
      },
    });
    const seededTimes = Array.isArray(seeded.times) ? seeded.times : [];
    return {
      regularEnabled: Boolean(seeded.regular_enabled),
      times: normalizeStringArray(seededTimes),
      repeat: String(seeded.repeat || 'daily'),
      intervalEnabled: Boolean(seeded.interval_enabled),
      intervalMinutes: Number(seeded.interval_minutes || 60),
    };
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

    await upsertByUserId(req, {
      table: 'user_reminders',
      payload: {
        user_id: userId,
        regular_enabled: next.regularEnabled,
        times: next.times,
        repeat: next.repeat,
        interval_enabled: next.intervalEnabled,
        interval_minutes: next.intervalMinutes,
        updated_at: nowIso(),
      },
    });
    return next;
  }

  async function getFiberFavorites() {
    const existing = await selectSingle(req, {
      table: 'user_fiber_favorites',
      select: 'user_id,favorites,updated_at',
      userId,
    });
    const favorites = Array.isArray(existing?.favorites) ? existing.favorites : [];
    return { favorites: normalizeStringArray(favorites) };
  }

  async function updateFiberFavorites(payload) {
    const favorites = Array.from(new Set(normalizeStringArray(payload?.favorites)));
    await upsertByUserId(req, {
      table: 'user_fiber_favorites',
      payload: {
        user_id: userId,
        favorites,
        updated_at: nowIso(),
      },
    });
    return { favorites };
  }

  async function listTags() {
    const rows = await listByUserId(req, {
      table: 'user_tags',
      select: 'id,name,color,created_at,updated_at',
      userId,
      order: 'updated_at.desc',
    });
    return rows
      .filter((r) => r && typeof r === 'object')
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

    const { supabaseUrl } = supabaseConfig();
    const url = new URL(`${supabaseUrl}/rest/v1/user_tags`);
    url.searchParams.set('on_conflict', 'user_id,name');

    const rows = await supabaseFetch(req, url.toString(), {
      method: 'POST',
      headers: {
        Prefer: 'resolution=merge-duplicates,return=representation',
      },
      body: JSON.stringify([
        {
          user_id: userId,
          name,
          color,
          updated_at: nowIso(),
        },
      ]),
    });
    if (!Array.isArray(rows) || !rows.length) return { ok: true };
    return {
      id: String(rows[0].id || ''),
      name: String(rows[0].name || '').trim(),
      color: rows[0].color ? String(rows[0].color) : null,
      createdAt: rows[0].created_at ? String(rows[0].created_at) : null,
      updatedAt: rows[0].updated_at ? String(rows[0].updated_at) : null,
    };
  }

  async function deleteTag(id) {
    const tagId = String(id || '').trim();
    if (!tagId) throw new Error('Tag id is required');
    const { supabaseUrl } = supabaseConfig();
    const url = new URL(`${supabaseUrl}/rest/v1/user_tags`);
    url.searchParams.append('id', `eq.${tagId}`);
    await supabaseFetch(req, url.toString(), { method: 'DELETE' });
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

module.exports = { createSupabaseUserDataStore };
