const { readJson, writeJson } = require('./jsonStore');

const REMINDERS_FILE = 'reminders.json';

async function getReminders() {
  return readJson(REMINDERS_FILE, {
    regularEnabled: true,
    times: ['08:00', '12:00', '18:00', '21:30'],
    repeat: 'daily',
    intervalEnabled: false,
    intervalMinutes: 60,
  });
}

async function updateReminders(payload) {
  const next = {
    regularEnabled: Boolean(payload.regularEnabled),
    times: Array.isArray(payload.times) ? payload.times.map(String).filter(Boolean) : ['08:00'],
    repeat: String(payload.repeat || 'daily'),
    intervalEnabled: Boolean(payload.intervalEnabled),
    intervalMinutes: Number(payload.intervalMinutes || 60),
  };
  await writeJson(REMINDERS_FILE, next);
  return next;
}

module.exports = { getReminders, updateReminders };

