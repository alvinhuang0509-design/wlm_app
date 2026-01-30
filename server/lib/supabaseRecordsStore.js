const { buildRecordView, colorNameByIndex } = require('./recordModel');
const { safeDate } = require('./dates');
const { supabaseConfig, supabaseFetch, decodeJwtPayload, requireSupabaseAuth } = require('./supabase');

function mapToSupabaseColor(colorIndex) {
  const idx = Number(colorIndex);
  return colorNameByIndex[idx] || colorNameByIndex[2];
}

function mapFromSupabaseColor(color) {
  const value = String(color || '');
  const idx = colorNameByIndex.findIndex((name) => name === value);
  return idx >= 0 ? idx : 2;
}

function recordFromRow(row) {
  const parsedFlags = (() => {
    if (!row.flags_text) return {};
    try {
      const parsed = typeof row.flags_text === 'string' ? JSON.parse(row.flags_text) : row.flags_text;
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  })();

  const tags = (() => {
    const raw = row.tags;
    if (!raw) return [];
    if (Array.isArray(raw)) return raw.map((t) => String(t).trim()).filter(Boolean);
    if (typeof raw === 'string') {
      try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed.map((t) => String(t).trim()).filter(Boolean) : [];
      } catch {
        return [];
      }
    }
    return [];
  })();
  const normalizedTags = Array.from(new Set(tags)).sort();

  const { smoothness: flagsSmoothness, colorIndex: flagsColorIndex, ...cleanFlags } = parsedFlags;

  if (parsedFlags.blood === undefined && row.blood !== undefined) parsedFlags.blood = row.blood;
  if (parsedFlags.painLevel === undefined && row.pain_level !== undefined) parsedFlags.painLevel = row.pain_level;
  if (parsedFlags.urgencyLevel === undefined && row.urgency_level !== undefined) parsedFlags.urgencyLevel = row.urgency_level;

  return {
    id: row.id,
    deviceId: row.device_id || 'cloud',
    occurredAt: row.occurred_at,
    shape: Number(row.bristol) || 4,
    colorIndex: Number.isFinite(Number(flagsColorIndex))
      ? Number(flagsColorIndex)
      : mapFromSupabaseColor(row.color),
    smoothness: Number.isFinite(Number(flagsSmoothness)) ? Number(flagsSmoothness) : 50,
    note: row.note_text || '',
    tags: normalizedTags,
    flags: {
      ...cleanFlags,
      blood: parsedFlags.blood,
      painLevel: parsedFlags.painLevel,
      urgencyLevel: parsedFlags.urgencyLevel,
    },
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at || null,
    dirty: false,
  };
}

async function listSupabaseRows(req) {
  const { supabaseUrl } = supabaseConfig();
  requireSupabaseAuth(req);
  const url = new URL(`${supabaseUrl}/rest/v1/bowel_entries`);
  url.searchParams.set(
    'select',
    'id,device_id,occurred_at,color,bristol,shape,pain_level,urgency_level,blood,note_text,flags_text,tags,created_at,updated_at,deleted_at'
  );
  url.searchParams.set('order', 'updated_at.desc');

  const rows = await supabaseFetch(req, url.toString(), { method: 'GET' });
  return Array.isArray(rows) ? rows : [];
}

async function listRecords(req) {
  const rows = await listSupabaseRows(req);
  return rows.map(recordFromRow).map(buildRecordView);
}

async function listRawRecords(req) {
  const rows = await listSupabaseRows(req);
  return rows.map(recordFromRow);
}

async function getRecordById(req, id) {
  const { supabaseUrl } = supabaseConfig();
  requireSupabaseAuth(req);

  const url = new URL(`${supabaseUrl}/rest/v1/bowel_entries`);
  url.searchParams.set(
    'select',
    'id,device_id,occurred_at,color,bristol,shape,pain_level,urgency_level,blood,note_text,flags_text,tags,created_at,updated_at,deleted_at'
  );
  url.searchParams.append('id', `eq.${id}`);

  const rows = await supabaseFetch(req, url.toString(), { method: 'GET' });
  if (!Array.isArray(rows) || rows.length === 0) return null;
  return buildRecordView(recordFromRow(rows[0]));
}

async function getRawRecordById(req, id) {
  const { supabaseUrl } = supabaseConfig();
  requireSupabaseAuth(req);

  const url = new URL(`${supabaseUrl}/rest/v1/bowel_entries`);
  url.searchParams.set(
    'select',
    'id,device_id,occurred_at,color,bristol,shape,pain_level,urgency_level,blood,note_text,flags_text,tags,created_at,updated_at,deleted_at'
  );
  url.searchParams.append('id', `eq.${id}`);

  const rows = await supabaseFetch(req, url.toString(), { method: 'GET' });
  if (!Array.isArray(rows) || rows.length === 0) return null;
  return recordFromRow(rows[0]);
}

function mapToRow(req, userId, record) {
  const flagsPayload = {
    ...(record.flags || {}),
    smoothness: record.smoothness,
    colorIndex: record.colorIndex,
  };
  const tags = Array.from(new Set((record.tags || []).map((t) => String(t).trim()).filter(Boolean))).sort();
  const createdAt = record.createdAt || record.occurredAt;
  const updatedAt = record.updatedAt || record.occurredAt;

  return {
    id: record.id,
    user_id: userId,
    device_id: String(record.deviceId || req.headers['x-device-id'] || 'web'),
    occurred_at: safeDate(record.occurredAt)?.toISOString() || new Date().toISOString(),
    color: mapToSupabaseColor(record.colorIndex),
    bristol: Number(record.shape) || 4,
    pain_level: flagsPayload.painLevel ?? null,
    urgency_level: flagsPayload.urgencyLevel ?? null,
    blood: flagsPayload.blood ?? false,
    note_text: record.note || '',
    flags_text: JSON.stringify(flagsPayload),
    tags,
    created_at: safeDate(createdAt)?.toISOString() || new Date().toISOString(),
    updated_at: safeDate(updatedAt)?.toISOString() || new Date().toISOString(),
    deleted_at: record.deletedAt ? safeDate(record.deletedAt)?.toISOString() || record.deletedAt : null,
  };
}

async function upsertRawRecords(req, records) {
  const { supabaseUrl } = supabaseConfig();
  const token = requireSupabaseAuth(req);
  const payload = decodeJwtPayload(token);
  const userId = payload?.sub;
  if (!userId) {
    throw new Error('Supabase token missing user id');
  }

  const rows = (records || []).map((r) => mapToRow(req, userId, r));
  if (!rows.length) return [];

  const url = new URL(`${supabaseUrl}/rest/v1/bowel_entries`);
  url.searchParams.set('on_conflict', 'id');
  const result = await supabaseFetch(req, url, {
    method: 'POST',
    headers: {
      Prefer: 'resolution=merge-duplicates,return=representation',
    },
    body: JSON.stringify(rows),
  });
  return Array.isArray(result) ? result.map(recordFromRow) : [];
}

module.exports = {
  listRecords,
  listRawRecords,
  getRecordById,
  getRawRecordById,
  upsertRawRecords,
};
