function getDeviceId(req) {
  const value = req?.headers?.['x-device-id'] || req?.headers?.['X-Device-Id'];
  const text = typeof value === 'string' ? value : Array.isArray(value) ? value[0] : '';
  return sanitizeKey(text || 'web');
}

function sanitizeKey(value) {
  const raw = String(value || 'web');
  const safe = raw.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 64);
  return safe || 'web';
}

module.exports = { getDeviceId, sanitizeKey };

