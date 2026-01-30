const { readJson, writeJson } = require('./jsonStore');
const { sanitizeKey } = require('./device');

function buildFileName(prefix, deviceId) {
  return `${prefix}.${sanitizeKey(deviceId || 'web')}.json`;
}

async function readWithLegacy({ filename, legacyFilename, fallback }) {
  const current = await readJson(filename, null);
  if (current !== null) return current;
  if (!legacyFilename) return fallback;
  return readJson(legacyFilename, fallback);
}

function normalizeStringArray(value) {
  if (!Array.isArray(value)) return [];
  return value.map((item) => String(item).trim()).filter(Boolean);
}

function nowIso() {
  return new Date().toISOString();
}

function createLocalUserDataStore({ deviceId, storageKey }) {
  const key = storageKey || deviceId;
  const profileFile = buildFileName('profile', key);
  const remindersFile = buildFileName('reminders', key);
  const fiberFavoritesFile = buildFileName('fiber-favorites', key);
  const tagsFile = buildFileName('tags', key);

  async function getProfile() {
    return readWithLegacy({
      filename: profileFile,
      legacyFilename: 'profile.json',
      fallback: {
        name: '小乐同学',
        quote: '“自律给我自由，健康由我做主”',
        points: 0,
        stats: { follow: 0, fans: 0, posts: 0 },
      },
    });
  }

  async function updateProfile(patch) {
    const profile = await getProfile();
    const next = { ...profile };
    if (typeof patch?.name === 'string' && patch.name.trim()) next.name = patch.name.trim();
    if (typeof patch?.quote === 'string') next.quote = patch.quote.trim();
    if (Number.isFinite(Number(patch?.points))) next.points = Number(patch.points);
    if (patch?.stats && typeof patch.stats === 'object') {
      next.stats = {
        ...profile.stats,
        ...patch.stats,
      };
    }
    await writeJson(profileFile, next);
    return next;
  }

  async function getReminders() {
    return readWithLegacy({
      filename: remindersFile,
      legacyFilename: 'reminders.json',
      fallback: {
        regularEnabled: true,
        times: ['08:00', '12:00', '18:00', '21:30'],
        repeat: 'daily',
        intervalEnabled: false,
        intervalMinutes: 60,
      },
    });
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
    await writeJson(remindersFile, next);
    return next;
  }

  async function getFiberFavorites() {
    const data = await readWithLegacy({
      filename: fiberFavoritesFile,
      legacyFilename: null,
      fallback: { favorites: [] },
    });
    const favorites = normalizeStringArray(data?.favorites);
    return { favorites };
  }

  async function updateFiberFavorites(payload) {
    const favorites = Array.from(new Set(normalizeStringArray(payload?.favorites)));
    const next = { favorites };
    await writeJson(fiberFavoritesFile, next);
    return next;
  }

  async function listTags() {
    const data = await readWithLegacy({
      filename: tagsFile,
      legacyFilename: null,
      fallback: { tags: [] },
    });
    const tags = Array.isArray(data?.tags) ? data.tags : [];
    return tags
      .filter((t) => t && typeof t === 'object')
      .map((t) => ({
        id: String(t.id || ''),
        name: String(t.name || '').trim(),
        color: t.color ? String(t.color) : null,
        createdAt: t.createdAt ? String(t.createdAt) : null,
        updatedAt: t.updatedAt ? String(t.updatedAt) : null,
      }))
      .filter((t) => t.id && t.name);
  }

  async function setTags(tags) {
    const list = Array.isArray(tags) ? tags : [];
    const normalized = list
      .filter((t) => t && typeof t === 'object')
      .map((t) => ({
        id: String(t.id || ''),
        name: String(t.name || '').trim(),
        color: t.color ? String(t.color) : null,
        createdAt: t.createdAt ? String(t.createdAt) : nowIso(),
        updatedAt: t.updatedAt ? String(t.updatedAt) : nowIso(),
      }))
      .filter((t) => t.id && t.name);
    await writeJson(tagsFile, { tags: normalized });
    return normalized;
  }

  function createId(prefix = 'tag') {
    return `${prefix}_${Date.now()}_${Math.random().toString(16).slice(2, 10)}`;
  }

  async function upsertTag(payload) {
    const name = String(payload?.name || '').trim();
    if (!name) throw new Error('Tag name is required');
    const color = payload?.color ? String(payload.color) : null;
    const now = nowIso();
    const existing = await listTags();
    const index = existing.findIndex((t) => t.name === name || (payload?.id && t.id === String(payload.id)));
    const next = [...existing];
    let tag;
    if (index >= 0) {
      tag = { ...next[index], name, color, updatedAt: now };
      next[index] = tag;
    } else {
      tag = { id: createId(), name, color, createdAt: now, updatedAt: now };
      next.push(tag);
    }
    await writeJson(tagsFile, { tags: next });
    return tag;
  }

  async function deleteTag(id) {
    const tagId = String(id || '').trim();
    if (!tagId) throw new Error('Tag id is required');
    const existing = await listTags();
    const next = existing.filter((t) => t.id !== tagId);
    await writeJson(tagsFile, { tags: next });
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
    setTags,
    upsertTag,
    deleteTag,
  };
}

module.exports = { createLocalUserDataStore };
