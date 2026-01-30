const fs = require('fs/promises');
const { readJson, writeJson, dataDir } = require('./jsonStore');
const { safeDate } = require('./dates');
const { buildRecordView } = require('./recordModel');
const { sanitizeKey } = require('./device');

function createId(prefix = 'rec') {
  return `${prefix}_${Date.now()}_${Math.random().toString(16).slice(2, 10)}`;
}

function compareVersions(a, b) {
  const aTime = safeDate(a?.updatedAt)?.getTime() || 0;
  const bTime = safeDate(b?.updatedAt)?.getTime() || 0;
  if (aTime !== bTime) return aTime > bTime ? 1 : -1;
  const aDevice = String(a?.deviceId || '');
  const bDevice = String(b?.deviceId || '');
  if (aDevice === bDevice) return 0;
  return aDevice > bDevice ? 1 : -1;
}

function normalizeTags(value) {
  if (!Array.isArray(value)) return [];
  return Array.from(new Set(value.map((t) => String(t).trim()).filter(Boolean))).sort();
}

function createLocalStore({ deviceId, storageKey }) {
  const recordDeviceId = sanitizeKey(deviceId || 'web');
  const storeKey = sanitizeKey(storageKey || recordDeviceId);
  const recordsFile = `records.${storeKey}.json`;

  async function loadDb() {
    const existing = await readJson(recordsFile, null);
    if (existing && Array.isArray(existing.records)) return existing;

    const shouldSeed = await shouldSeedFromLegacy();
    const initial = shouldSeed
      ? await migrateFromLegacyHistory({ deviceId: storeKey })
      : { version: 2, deviceId: storeKey, records: [] };
    await writeJson(recordsFile, initial);
    return initial;
  }

  async function shouldSeedFromLegacy() {
    try {
      const files = await fs.readdir(dataDir);
      const hasAnyRecords = files.some((name) => /^records\..+\.json$/i.test(name));
      if (hasAnyRecords) return false;
      const legacy = await readJson('history.json', null);
      return Boolean(legacy && Array.isArray(legacy.groups) && legacy.groups.length);
    } catch {
      return false;
    }
  }

  async function saveDb(db) {
    await writeJson(recordsFile, db);
  }

  async function migrateFromLegacyHistory({ deviceId }) {
    const legacy = await readJson('history.json', null);
    if (!legacy || !Array.isArray(legacy.groups)) {
      return { version: 2, deviceId, records: [] };
    }

    const now = new Date();
    const year = now.getFullYear();
    const records = [];

    for (const group of legacy.groups) {
      const label = String(group.label || '');
      for (const record of group.records || []) {
        const time = String(record.time || '09:00');
        const occurredAt = (() => {
          if (label === '今天') {
            const date = new Date(now);
            const [hh, mm] = time.split(':').map((v) => Number(v));
            if (Number.isFinite(hh)) date.setHours(hh);
            if (Number.isFinite(mm)) date.setMinutes(mm);
            date.setSeconds(0, 0);
            return date.toISOString();
          }
          const match = label.match(/^(\d{1,2})月(\d{1,2})日$/);
          if (!match) return now.toISOString();
          const month = Number(match[1]);
          const day = Number(match[2]);
          const date = new Date(year, month - 1, day);
          const [hh, mm] = time.split(':').map((v) => Number(v));
          if (Number.isFinite(hh)) date.setHours(hh);
          if (Number.isFinite(mm)) date.setMinutes(mm);
          date.setSeconds(0, 0);
          return date.toISOString();
        })();

        records.push({
          id: record.id || createId('legacy'),
          deviceId: 'legacy',
          occurredAt,
          shape: record.shape,
          colorIndex: record.colorIndex,
          smoothness: record.smoothness,
          note: record.note || '',
          tags: normalizeTags(record.tags),
          flags: record.flags || {},
          createdAt: occurredAt,
          updatedAt: occurredAt,
          deletedAt: null,
          dirty: false,
        });
      }
    }

    records.sort((a, b) => (safeDate(b.occurredAt)?.getTime() || 0) - (safeDate(a.occurredAt)?.getTime() || 0));
    return { version: 2, deviceId, records };
  }

  async function listRawRecords({ includeDeleted = false } = {}) {
    const db = await loadDb();
    const records = db.records || [];
    return includeDeleted ? records : records.filter((r) => !r.deletedAt);
  }

  async function listRecords() {
    const raw = await listRawRecords();
    return raw.map(buildRecordView);
  }

  async function getRawRecordById(id, { includeDeleted = false } = {}) {
    const raw = await listRawRecords({ includeDeleted });
    return raw.find((item) => item.id === id) || null;
  }

  async function getRecordById(id) {
    const raw = await getRawRecordById(id, { includeDeleted: false });
    if (!raw) return null;
    return buildRecordView(raw);
  }

  async function createRecord(input) {
    const db = await loadDb();
    const now = new Date().toISOString();
    const occurredAt = safeDate(input.occurredAt)?.toISOString() || now;
    const tags = normalizeTags(input.tags);
    const record = {
      id: createId('rec'),
      deviceId: recordDeviceId,
      occurredAt,
      shape: input.shape,
      colorIndex: input.colorIndex,
      smoothness: input.smoothness,
      note: input.note || '',
      tags,
      flags: input.flags || {},
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      dirty: true,
    };
    db.records = [record, ...(db.records || [])];
    await saveDb(db);
    return buildRecordView(record);
  }

  async function updateRecord(id, patch) {
    const db = await loadDb();
    const index = (db.records || []).findIndex((r) => r.id === id);
    if (index < 0) return null;

    const now = new Date().toISOString();
    const current = db.records[index];
    const next = { ...current };

    if (patch.occurredAt !== undefined) {
      const date = safeDate(patch.occurredAt);
      if (date) next.occurredAt = date.toISOString();
    }
    if (patch.shape !== undefined) next.shape = Number(patch.shape) || next.shape;
    if (patch.colorIndex !== undefined) next.colorIndex = Number(patch.colorIndex);
    if (patch.smoothness !== undefined) next.smoothness = Number(patch.smoothness);
    if (patch.note !== undefined) next.note = String(patch.note || '');
    if (patch.tags !== undefined) {
      next.tags = normalizeTags(patch.tags);
    }
    if (patch.flags && typeof patch.flags === 'object') next.flags = patch.flags;

    next.deviceId = recordDeviceId;
    next.updatedAt = now;
    next.dirty = true;

    db.records[index] = next;
    db.records.sort((a, b) => (safeDate(b.occurredAt)?.getTime() || 0) - (safeDate(a.occurredAt)?.getTime() || 0));
    await saveDb(db);
    return buildRecordView(next);
  }

  async function deleteRecord(id) {
    const db = await loadDb();
    const index = (db.records || []).findIndex((r) => r.id === id);
    if (index < 0) return { ok: false, notFound: true };

    const now = new Date().toISOString();
    const next = { ...db.records[index] };
    next.deviceId = recordDeviceId;
    next.updatedAt = now;
    next.deletedAt = now;
    next.dirty = true;
    db.records[index] = next;
    await saveDb(db);
    return { ok: true };
  }

  async function upsertMany(incoming, { markDirty = false } = {}) {
    const db = await loadDb();
    const map = new Map((db.records || []).map((r) => [r.id, r]));

    for (const record of incoming || []) {
      const existing = map.get(record.id);
      if (!existing || compareVersions(record, existing) > 0) {
        map.set(record.id, { ...record, tags: normalizeTags(record.tags), dirty: markDirty ? true : false });
      }
    }

    db.records = Array.from(map.values()).sort(
      (a, b) => (safeDate(b.occurredAt)?.getTime() || 0) - (safeDate(a.occurredAt)?.getTime() || 0)
    );
    await saveDb(db);
    return db.records;
  }

  async function markClean(ids) {
    const idSet = new Set(ids || []);
    if (!idSet.size) return;
    const db = await loadDb();
    db.records = (db.records || []).map((r) => (idSet.has(r.id) ? { ...r, dirty: false } : r));
    await saveDb(db);
  }

  async function getDirtyRecords() {
    const db = await loadDb();
    return (db.records || []).filter((r) => r.dirty);
  }

  return {
    deviceId: storeKey,
    listRawRecords,
    listRecords,
    getRawRecordById,
    getRecordById,
    createRecord,
    updateRecord,
    deleteRecord,
    upsertMany,
    markClean,
    getDirtyRecords,
  };
}

module.exports = { createLocalStore, compareVersions };
