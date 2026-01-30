const { getDeviceId } = require('./device');
const { supabaseEnabledForRequest, decodeJwtPayload } = require('./supabase');
const { createLocalUserDataStore } = require('./userLocalDataStore');
const { createCloudUserDataStore } = require('./cloudUserDataStore');

function storageKeyForRequest(req) {
  const deviceId = getDeviceId(req);
  if (!supabaseEnabledForRequest(req)) return deviceId;
  const header = String(req.headers.authorization || '');
  const match = header.match(/^Bearer\s+(.+)$/i);
  const token = match ? match[1] : null;
  const payload = token ? decodeJwtPayload(token) : null;
  const userId = payload?.sub ? String(payload.sub) : 'unknown';
  const short = userId.replace(/-/g, '').slice(0, 12) || 'unknown';
  return `u_${short}_${deviceId}`;
}

function getUserDataStore(req) {
  const deviceId = getDeviceId(req);
  const storageKey = storageKeyForRequest(req);
  const local = createLocalUserDataStore({ deviceId, storageKey });

  if (!supabaseEnabledForRequest(req)) {
    return local;
  }

  const remote = createCloudUserDataStore(req);

  return {
    async getProfile() {
      try {
        const profile = await remote.getProfile();
        await local.updateProfile(profile).catch(() => null);
        return profile;
      } catch {
        return local.getProfile();
      }
    },
    async updateProfile(patch) {
      try {
        const profile = await remote.updateProfile(patch);
        await local.updateProfile(profile).catch(() => null);
        return profile;
      } catch {
        return local.updateProfile(patch);
      }
    },
    async getReminders() {
      try {
        const reminders = await remote.getReminders();
        await local.updateReminders(reminders).catch(() => null);
        return reminders;
      } catch {
        return local.getReminders();
      }
    },
    async updateReminders(payload) {
      try {
        const reminders = await remote.updateReminders(payload);
        await local.updateReminders(reminders).catch(() => null);
        return reminders;
      } catch {
        return local.updateReminders(payload);
      }
    },
    async getFiberFavorites() {
      try {
        const favorites = await remote.getFiberFavorites();
        await local.updateFiberFavorites(favorites).catch(() => null);
        return favorites;
      } catch {
        return local.getFiberFavorites();
      }
    },
    async updateFiberFavorites(payload) {
      try {
        const favorites = await remote.updateFiberFavorites(payload);
        await local.updateFiberFavorites(favorites).catch(() => null);
        return favorites;
      } catch {
        return local.updateFiberFavorites(payload);
      }
    },
    async listTags() {
      try {
        const tags = await remote.listTags();
        await local.setTags(tags).catch(() => null);
        return tags;
      } catch {
        return local.listTags();
      }
    },
    async upsertTag(payload) {
      try {
        const tag = await remote.upsertTag(payload);
        await local.upsertTag(tag).catch(() => null);
        return tag;
      } catch {
        return local.upsertTag(payload);
      }
    },
    async deleteTag(id) {
      try {
        const result = await remote.deleteTag(id);
        await local.deleteTag(id).catch(() => null);
        return result;
      } catch {
        return local.deleteTag(id);
      }
    },
  };
}

module.exports = { getUserDataStore };
