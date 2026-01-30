function escapeCsv(value) {
  const text = value === null || value === undefined ? '' : String(value);
  if (/[",\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function exportCsv(records, { includeNote = true } = {}) {
  const header = [
    'id',
    'occurred_at',
    'shape',
    'bristol',
    'color_index',
    'smoothness',
    'note',
    'tags',
    'flags',
    'created_at',
    'updated_at',
  ];
  const lines = [header.join(',')];
  for (const record of records || []) {
    const note = includeNote ? record.note : '';
    const row = [
      record.id,
      record.occurredAt,
      record.shape,
      record.shape,
      record.colorIndex,
      record.smoothness,
      note,
      JSON.stringify(record.tags || []),
      JSON.stringify(record.flags || {}),
      record.createdAt,
      record.updatedAt,
    ].map(escapeCsv);
    lines.push(row.join(','));
  }
  return lines.join('\n');
}

function exportJson(records, { includeNote = true } = {}) {
  const payload = (records || []).map((r) => (includeNote ? r : { ...r, note: '' }));
  return JSON.stringify({ exportedAt: new Date().toISOString(), records: payload }, null, 2);
}

module.exports = { exportCsv, exportJson };
