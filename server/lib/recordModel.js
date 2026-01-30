const { formatTime, safeDate } = require('./dates');

const colorClassByIndex = [
  'bg-yellow-100',
  'bg-yellow-500',
  'bg-amber-800',
  'bg-green-700',
  'bg-slate-600',
  'bg-gray-800',
];

const colorHexByIndex = ['#E8E3D2', '#F4D125', '#8B4513', '#4F7942', '#2F4F4F', '#2C2C2C'];

const colorNameByIndex = ['浅黄', '黄色', '褐色', '绿色', '深绿', '黑色'];

const shapeMap = {
  1: { label: '硬球状', emoji: '🪨' },
  2: { label: '颗粒状', emoji: '🪨' },
  3: { label: '有裂缝', emoji: '🪨' },
  4: { label: '香蕉状', emoji: '🍌' },
  5: { label: '软块', emoji: '🍩' },
  6: { label: '糊状', emoji: '🧴' },
  7: { label: '水样', emoji: '💧' },
};

function smoothnessLabel(value) {
  if (value <= 20) return '费力 😫';
  if (value <= 40) return '一般 😟';
  if (value <= 60) return '一般 😐';
  if (value <= 80) return '顺利 😊';
  return '非常顺利 😎';
}

function normalizeColorIndex(colorIndex) {
  const idx = Number(colorIndex);
  if (!Number.isFinite(idx)) return 2;
  if (idx < 0) return 0;
  if (idx >= colorClassByIndex.length) return colorClassByIndex.length - 1;
  return idx;
}

function buildRecordView(raw) {
  const occurredDate = safeDate(raw.occurredAt) || new Date();
  const shape = Number(raw.shape) || 4;
  const shapeInfo = shapeMap[shape] || shapeMap[4];
  const colorIndex = normalizeColorIndex(raw.colorIndex);
  const smoothness = Number.isFinite(Number(raw.smoothness)) ? Number(raw.smoothness) : 50;
  const time = raw.time || formatTime(occurredDate);
  const tags = Array.isArray(raw.tags) ? raw.tags.map((t) => String(t).trim()).filter(Boolean) : [];

  return {
    id: raw.id,
    occurredAt: occurredDate.toISOString(),
    time,
    shape,
    bristol: shape,
    colorIndex,
    colorClass: colorClassByIndex[colorIndex] || colorClassByIndex[2],
    color: colorHexByIndex[colorIndex] || colorHexByIndex[2],
    colorName: colorNameByIndex[colorIndex] || colorNameByIndex[2],
    smoothness,
    summary: `类型 ${shape} · ${shapeInfo.label} · ${smoothnessLabel(smoothness)}`,
    emoji: shapeInfo.emoji,
    note: raw.note || '',
    tags,
    flags: raw.flags || {},
    deviceId: raw.deviceId || 'web',
    createdAt: raw.createdAt || raw.occurredAt || occurredDate.toISOString(),
    updatedAt: raw.updatedAt || raw.occurredAt || occurredDate.toISOString(),
    deletedAt: raw.deletedAt || null,
  };
}

module.exports = {
  buildRecordView,
  colorNameByIndex,
  normalizeColorIndex,
};
