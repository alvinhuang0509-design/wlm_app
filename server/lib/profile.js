const { readJson, writeJson } = require('./jsonStore');

const PROFILE_FILE = 'profile.json';

async function getProfile() {
  return readJson(PROFILE_FILE, {
    name: '小乐同学',
    quote: '“自律给我自由，健康由我做主”',
    points: 0,
    stats: { follow: 0, fans: 0, posts: 0 },
  });
}

async function updateProfile(patch) {
  const profile = await getProfile();
  const next = { ...profile };
  if (typeof patch.name === 'string' && patch.name.trim()) next.name = patch.name.trim();
  if (typeof patch.quote === 'string') next.quote = patch.quote.trim();
  if (Number.isFinite(Number(patch.points))) next.points = Number(patch.points);
  if (patch.stats && typeof patch.stats === 'object') {
    next.stats = {
      ...profile.stats,
      ...patch.stats,
    };
  }
  await writeJson(PROFILE_FILE, next);
  return next;
}

module.exports = { getProfile, updateProfile };

