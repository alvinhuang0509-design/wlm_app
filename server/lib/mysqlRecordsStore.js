const { buildRecordView, colorNameByIndex } = require('./recordModel');
const { safeDate } = require('./dates');
const { getMysqlPool } = require('./mysqlPool');
const { getSupabaseUserId, requireSupabaseAuth } = require('./supabase');

function toMysqlDatetime(value) {
  const date = value instanceof Date ? value : safeDate(value);
  if (!date) return null;
  return date.toISOString().replace('T', ' ').replace('Z', '');
}

function toIso(value) {
  if (!value) return value;
  if (value instanceof Date) return value.toISOString();
  const text = String(value);
  if (text.includes('T')) return text;
  const match = text.match(/^(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2}:\d{2})(\.\d+)?$/);
  if (!match) return text;
  return `${match[1]}T${match[2]}${match[3] || ''}Z`;
}

function mapToColor(colorIndex) {
  const idx = Number(colorIndex);
  return colorNameByIndex[idx] || colorNameByIndex[2];
}

function mapFromColor(color) {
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
    occurredAt: toIso(row.occurred_at),
    shape: Number(row.bristol) || 4,
    colorIndex: Number.isFinite(Number(flagsColorIndex)) ? Number(flagsColorIndex) : mapFromColor(row.color),
    smoothness: Number.isFinite(Number(flagsSmoothness)) ? Number(flagsSmoothness) : 50,
    note: row.note_text || '',
    tags: normalizedTags,
    flags: {
      ...cleanFlags,
      blood: parsedFlags.blood,
      painLevel: parsedFlags.painLevel,
      urgencyLevel: parsedFlags.urgencyLevel,
    },
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
    deletedAt: row.deleted_at ? toIso(row.deleted_at) : null,
    dirty: false,
  };
}

async function listMysqlRows(req) {
  requireSupabaseAuth(req);
  const userId = getSupabaseUserId(req);
  const pool = getMysqlPool();
  const [rows] = await pool.execute(
    [
      'select',
      'id, device_id, occurred_at, color, bristol, pain_level, urgency_level, blood, note_text, flags_text, tags, created_at, updated_at, deleted_at',
      'from bowel_entries',
      'where user_id = ?',
      'order by updated_at desc',
    ].join(' '),
    [userId]
  );
  return Array.isArray(rows) ? rows : [];
}

async function listRecords(req) {
  const rows = await listMysqlRows(req);
  return rows.map(recordFromRow).map(buildRecordView);
}

async function listRawRecords(req) {
  const rows = await listMysqlRows(req);
  return rows.map(recordFromRow);
}

async function getRawRecordById(req, id) {
  requireSupabaseAuth(req);
  const userId = getSupabaseUserId(req);
  const pool = getMysqlPool();
  const [rows] = await pool.execute(
    [
      'select',
      'id, device_id, occurred_at, color, bristol, pain_level, urgency_level, blood, note_text, flags_text, tags, created_at, updated_at, deleted_at',
      'from bowel_entries where user_id = ? and id = ? limit 1',
    ].join(' '),
    [userId, String(id)]
  );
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
    occurred_at: toMysqlDatetime(record.occurredAt) || toMysqlDatetime(new Date()),
    color: mapToColor(record.colorIndex),
    bristol: Number(record.shape) || 4,
    pain_level: flagsPayload.painLevel ?? null,
    urgency_level: flagsPayload.urgencyLevel ?? null,
    blood: flagsPayload.blood ?? false,
    note_text: record.note || '',
    flags_text: JSON.stringify(flagsPayload),
    tags: JSON.stringify(tags),
    created_at: toMysqlDatetime(createdAt) || toMysqlDatetime(new Date()),
    updated_at: toMysqlDatetime(updatedAt) || toMysqlDatetime(new Date()),
    deleted_at: record.deletedAt ? toMysqlDatetime(record.deletedAt) : null,
  };
}

async function upsertRawRecords(req, records) {
  requireSupabaseAuth(req);
  const userId = getSupabaseUserId(req);
  const pool = getMysqlPool();

  const rows = (records || []).map((r) => mapToRow(req, userId, r));
  if (!rows.length) return [];

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    for (const row of rows) {
      await connection.execute(
        [
          'insert into bowel_entries',
          '(id, user_id, device_id, occurred_at, color, bristol, pain_level, urgency_level, blood, note_text, flags_text, tags, created_at, updated_at, deleted_at)',
          'values (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
          'on duplicate key update',
          'device_id=values(device_id),',
          'occurred_at=values(occurred_at),',
          'color=values(color),',
          'bristol=values(bristol),',
          'pain_level=values(pain_level),',
          'urgency_level=values(urgency_level),',
          'blood=values(blood),',
          'note_text=values(note_text),',
          'flags_text=values(flags_text),',
          'tags=values(tags),',
          'created_at=values(created_at),',
          'updated_at=values(updated_at),',
          'deleted_at=values(deleted_at)',
        ].join(' '),
        [
          row.id,
          row.user_id,
          row.device_id,
          row.occurred_at,
          row.color,
          row.bristol,
          row.pain_level,
          row.urgency_level,
          row.blood ? 1 : 0,
          row.note_text,
          row.flags_text,
          row.tags,
          row.created_at,
          row.updated_at,
          row.deleted_at,
        ]
      );
    }
    await connection.commit();
  } catch (error) {
    await connection.rollback().catch(() => null);
    throw error;
  } finally {
    connection.release();
  }

  const ids = rows.map((r) => String(r.id));
  const placeholders = ids.map(() => '?').join(',');
  const [selected] = await pool.execute(
    [
      'select',
      'id, device_id, occurred_at, color, bristol, pain_level, urgency_level, blood, note_text, flags_text, tags, created_at, updated_at, deleted_at',
      'from bowel_entries where user_id = ? and id in (' + placeholders + ')',
    ].join(' '),
    [userId, ...ids]
  );

  return Array.isArray(selected) ? selected.map(recordFromRow) : [];
}

module.exports = {
  listRecords,
  listRawRecords,
  getRawRecordById,
  upsertRawRecords,
};
