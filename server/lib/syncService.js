const { supabaseEnabledForRequest } = require('./supabase');
const cloudStore = require('./cloudRecordsStore');
const { compareVersions } = require('./localRecordsStore');

const inFlight = new Map();
const lastSyncAt = new Map();

function isSameRecord(a, b) {
  if (!a || !b) return false;
  return (
    String(a.updatedAt || '') === String(b.updatedAt || '') &&
    String(a.deviceId || '') === String(b.deviceId || '') &&
    String(a.deletedAt || '') === String(b.deletedAt || '') &&
    String(a.occurredAt || '') === String(b.occurredAt || '') &&
    String(a.shape || '') === String(b.shape || '') &&
    String(a.colorIndex || '') === String(b.colorIndex || '') &&
    String(a.smoothness || '') === String(b.smoothness || '') &&
    String(a.note || '') === String(b.note || '') &&
    JSON.stringify(a.tags || []) === JSON.stringify(b.tags || []) &&
    JSON.stringify(a.flags || {}) === JSON.stringify(b.flags || {})
  );
}

function pickWinner(local, remote) {
  if (local && !remote) return local;
  if (remote && !local) return remote;
  if (!local && !remote) return null;
  const cmp = compareVersions(local, remote);
  return cmp >= 0 ? local : remote;
}

async function syncNow(req, localStore, { force = false, maxAgeMs = 15000 } = {}) {
  if (!supabaseEnabledForRequest(req)) {
    return { enabled: false, skipped: true };
  }

  const key = localStore.deviceId;
  const last = lastSyncAt.get(key) || 0;
  const now = Date.now();
  if (!force && now - last < maxAgeMs) {
    return { enabled: true, skipped: true, reason: 'throttled' };
  }

  if (inFlight.has(key)) {
    return inFlight.get(key);
  }

  const run = (async () => {
    const localRaw = await localStore.listRawRecords({ includeDeleted: true });
    const remoteRaw = await cloudStore.listRawRecords(req);

    const localMap = new Map(localRaw.map((r) => [r.id, r]));
    const remoteMap = new Map(remoteRaw.map((r) => [r.id, r]));

    const ids = new Set([...localMap.keys(), ...remoteMap.keys()]);
    const winners = [];
    const toPush = [];
    const pulled = [];

    for (const id of ids) {
      const local = localMap.get(id) || null;
      const remote = remoteMap.get(id) || null;
      const winner = pickWinner(local, remote);
      if (!winner) continue;
      winners.push(winner);

      if (winner === remote) {
        if (!local || !isSameRecord(local, remote)) {
          pulled.push(remote);
        }
        continue;
      }

      if (!remote || !isSameRecord(local, remote)) {
        toPush.push(local);
      }
    }

    if (pulled.length) {
      await localStore.upsertMany(pulled, { markDirty: false });
    }

    const pushedIds = [];
    if (toPush.length) {
      const batchSize = 50;
      for (let i = 0; i < toPush.length; i += batchSize) {
        const batch = toPush.slice(i, i + batchSize);
        const pushed = await cloudStore.upsertRawRecords(req, batch);
        if (Array.isArray(pushed) && pushed.length) {
          pushed.forEach((r) => pushedIds.push(r.id));
        } else {
          batch.forEach((r) => pushedIds.push(r.id));
        }
      }
      await localStore.markClean(pushedIds);
    }

    lastSyncAt.set(key, Date.now());

    return {
      enabled: true,
      skipped: false,
      pulled: pulled.length,
      pushed: pushedIds.length,
      total: winners.filter((r) => !r.deletedAt).length,
      lastSyncAt: new Date().toISOString(),
    };
  })()
    .catch((error) => {
      return { enabled: true, skipped: false, error: error.message || String(error) };
    })
    .finally(() => {
      inFlight.delete(key);
    });

  inFlight.set(key, run);
  return run;
}

module.exports = { syncNow };
