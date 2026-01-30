const { getDeviceId } = require('./device');
const { createLocalStore } = require('./localRecordsStore');
const { syncNow } = require('./syncService');
const { supabaseEnabledForRequest, decodeJwtPayload } = require('./supabase');
const cloudRecordsStore = require('./cloudRecordsStore');
const { buildRecordView } = require('./recordModel');

function getRecordsStore(req) {
  const deviceId = getDeviceId(req);
  const storageKey = (() => {
    if (!supabaseEnabledForRequest(req)) return deviceId;
    const header = String(req.headers.authorization || '');
    const match = header.match(/^Bearer\s+(.+)$/i);
    const token = match ? match[1] : null;
    const payload = token ? decodeJwtPayload(token) : null;
    const userId = payload?.sub ? String(payload.sub) : 'unknown';
    const short = userId.replace(/-/g, '').slice(0, 12) || 'unknown';
    return `u_${short}_${deviceId}`;
  })();

  const local = createLocalStore({ deviceId, storageKey });
  const cloudEnabled = supabaseEnabledForRequest(req);

  return {
    deviceId: local.deviceId,
    ensureSynced: (options) => syncNow(req, local, options),
    listRecords: async () => {
      if (!cloudEnabled) return local.listRecords();
      const dirty = await local.getDirtyRecords().catch(() => []);
      if (dirty.length) {
        await syncNow(req, local, { force: true, maxAgeMs: 0 }).catch(() => null);
        return local.listRecords();
      }
      try {
        const remoteRaw = await cloudRecordsStore.listRawRecords(req);
        await local.upsertMany(remoteRaw, { markDirty: false }).catch(() => null);
        return remoteRaw.filter((r) => !r.deletedAt).map(buildRecordView);
      } catch {
        return local.listRecords();
      }
    },
    listRawRecords: async ({ includeDeleted = false } = {}) => {
      if (!cloudEnabled) return local.listRawRecords({ includeDeleted });
      const dirty = await local.getDirtyRecords().catch(() => []);
      if (dirty.length) {
        await syncNow(req, local, { force: true, maxAgeMs: 0 }).catch(() => null);
        return local.listRawRecords({ includeDeleted });
      }
      try {
        const remoteRaw = await cloudRecordsStore.listRawRecords(req);
        await local.upsertMany(remoteRaw, { markDirty: false }).catch(() => null);
        return includeDeleted ? remoteRaw : remoteRaw.filter((r) => !r.deletedAt);
      } catch {
        return local.listRawRecords({ includeDeleted });
      }
    },
    getRecordById: async (id) => {
      if (!cloudEnabled) return local.getRecordById(id);
      try {
        const raw = await cloudRecordsStore.getRawRecordById(req, id);
        if (!raw || raw.deletedAt) return null;
        await local.upsertMany([raw], { markDirty: false }).catch(() => null);
        return buildRecordView(raw);
      } catch {
        return local.getRecordById(id);
      }
    },
    createRecord: async (input) => {
      const created = await local.createRecord(input);
      if (!cloudEnabled) return created;
      try {
        const raw = await local.getRawRecordById(created.id, { includeDeleted: true });
        if (raw) {
          const pushed = await cloudRecordsStore.upsertRawRecords(req, [raw]);
          if (Array.isArray(pushed) && pushed.length) {
            await local.upsertMany(pushed, { markDirty: false }).catch(() => null);
          }
          await local.markClean([raw.id]).catch(() => null);
        }
      } catch {
        // keep local dirty for offline push
      }
      return created;
    },
    updateRecord: async (id, patch) => {
      const updated = await local.updateRecord(id, patch);
      if (!updated) return null;
      if (!cloudEnabled) return updated;
      try {
        const raw = await local.getRawRecordById(id, { includeDeleted: true });
        if (raw) {
          const pushed = await cloudRecordsStore.upsertRawRecords(req, [raw]);
          if (Array.isArray(pushed) && pushed.length) {
            await local.upsertMany(pushed, { markDirty: false }).catch(() => null);
          }
          await local.markClean([raw.id]).catch(() => null);
        }
      } catch {
        // keep local dirty for offline push
      }
      return updated;
    },
    deleteRecord: async (id) => {
      const result = await local.deleteRecord(id);
      if (!cloudEnabled) return result;
      if (!result?.ok) return result;
      try {
        const raw = await local.getRawRecordById(id, { includeDeleted: true });
        if (raw) {
          const pushed = await cloudRecordsStore.upsertRawRecords(req, [raw]);
          if (Array.isArray(pushed) && pushed.length) {
            await local.upsertMany(pushed, { markDirty: false }).catch(() => null);
          }
          await local.markClean([raw.id]).catch(() => null);
        }
      } catch {
        // keep local dirty for offline push
      }
      return result;
    },
    getDirtyRecords: () => local.getDirtyRecords(),
  };
}

module.exports = { getRecordsStore };
