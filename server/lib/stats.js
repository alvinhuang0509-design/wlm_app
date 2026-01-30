const { formatGroupLabel, isSameLocalDay, safeDate, toLocalDateKey } = require('./dates');

function clampPercent(value) {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

function greetingByHour(hour) {
  if (hour < 6) return '凌晨好';
  if (hour < 12) return '早上好';
  if (hour < 18) return '下午好';
  return '晚上好';
}

function computeLastRecord(records) {
  if (!records.length) {
    return { hours: 0, minutes: 0, status: '今天还没记录' };
  }
  const last = safeDate(records[0].occurredAt) || new Date();
  const diffMs = Date.now() - last.getTime();
  const diffMinutes = Math.max(0, Math.floor(diffMs / 60000));
  const hours = Math.floor(diffMinutes / 60);
  const minutes = diffMinutes % 60;

  const status = (() => {
    if (diffMinutes < 30) return '刚刚记录';
    if (diffMinutes < 240) return '肠道活跃中';
    if (diffMinutes < 720) return '别忘了补水';
    return '该关注一下啦';
  })();

  return { hours, minutes, status };
}

function computeWater(records) {
  const target = 7;
  const current = Math.min(target, Math.max(0, Math.floor(records.length / 2)));
  return { target, current };
}

function computeTips(records) {
  const hasHard = records.some((r) => Number(r.shape) <= 2);
  const hasSoft = records.some((r) => Number(r.shape) >= 6);
  if (hasHard) {
    return [
      {
        title: '多喝水 + 多纤维',
        content: '今天可以优先补水，并增加水果/全谷物的膳食纤维，让排便更顺畅。',
      },
    ];
  }
  if (hasSoft) {
    return [
      {
        title: '留意油腻与乳糖',
        content: '若近期偏稀，可先减少油腻/乳制品并观察，必要时咨询医生。',
      },
    ];
  }
  return [
    {
      title: '多吃高纤维食物',
      content: '在早餐酸奶中加入奇亚籽或亚麻籽，帮助排便顺畅，改善肠道健康。',
    },
  ];
}

function computeDashboard({ records, profile }) {
  const now = new Date();
  return {
    greeting: greetingByHour(now.getHours()),
    user: { name: profile?.name || '你' },
    lastRecord: computeLastRecord(records),
    tips: computeTips(records.slice(0, 20)),
    water: computeWater(records.slice(0, 20)),
  };
}

function computeWeeklyBuckets(records, now = new Date()) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - 6);
  const buckets = Array.from({ length: 7 }, () => 0);

  for (const record of records) {
    const date = safeDate(record.occurredAt);
    if (!date) continue;
    const dayStart = new Date(date);
    dayStart.setHours(0, 0, 0, 0);
    const diffDays = Math.floor((dayStart.getTime() - start.getTime()) / 86400000);
    if (diffDays < 0 || diffDays > 6) continue;
    buckets[diffDays] += 1;
  }

  return buckets;
}

function computeTrends({ records }) {
  const now = new Date();
  const weekBuckets = computeWeeklyBuckets(records, now);
  const weeklyCount = weekBuckets.reduce((sum, v) => sum + v, 0);

  const prevStart = new Date(now);
  prevStart.setHours(0, 0, 0, 0);
  prevStart.setDate(prevStart.getDate() - 13);
  const prevEnd = new Date(prevStart);
  prevEnd.setDate(prevEnd.getDate() + 7);

  const prevWeekCount = records.filter((r) => {
    const date = safeDate(r.occurredAt);
    if (!date) return false;
    return date >= prevStart && date < prevEnd;
  }).length;

  const weeklyDelta = weeklyCount - prevWeekCount;

  const max = Math.max(...weekBuckets, 1);
  const weekly = weekBuckets.map((count) => clampPercent((count / max) * 100));

  const avgBristol = (() => {
    const sample = records
      .map((r) => Number(r.shape))
      .filter((v) => Number.isFinite(v))
      .slice(0, 50);
    if (!sample.length) return 4;
    return sample.reduce((a, b) => a + b, 0) / sample.length;
  })();

  const aiSummary = (() => {
    if (!records.length) return '开始记录后，这里会自动生成你的趋势摘要。';
    const bristolHint = avgBristol >= 3.5 && avgBristol <= 4.5 ? '形状整体接近布里斯托 4 型（理想）' : '形状波动较大';
    const freqHint = weeklyDelta >= 0 ? `本周记录频次略有增加（${weeklyDelta >= 0 ? '+' : ''}${weeklyDelta}）` : `本周记录频次下降（${weeklyDelta}）`;
    return `${freqHint}，${bristolHint}。建议继续保持高纤维饮食与充足饮水。`;
  })();

  return { weeklyCount, weeklyDelta, weekly, aiSummary };
}

function computeMonthSummary(records, now = new Date()) {
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const monthRecords = records.filter((r) => {
    const date = safeDate(r.occurredAt);
    if (!date) return false;
    return date >= start && date < end;
  });

  const daysWithAny = new Set(
    monthRecords
      .map((r) => safeDate(r.occurredAt))
      .filter(Boolean)
      .map((d) => toLocalDateKey(d))
  );
  const daysElapsed = Math.max(1, now.getDate());
  const adherence = clampPercent((daysWithAny.size / daysElapsed) * 100);

  return { count: monthRecords.length, adherence };
}

function computeHistory({ records }) {
  const now = new Date();
  const groupsMap = new Map();

  for (const record of records) {
    const date = safeDate(record.occurredAt);
    if (!date) continue;
    const label = formatGroupLabel(date, now);
    const groupKey = label === '今天' ? 'today' : toLocalDateKey(date);
    const group = groupsMap.get(groupKey) || { label, isToday: label === '今天', records: [] };
    group.records.push(record);
    groupsMap.set(groupKey, group);
  }

  const groups = Array.from(groupsMap.values()).map((group) => {
    group.records.sort((a, b) => (safeDate(b.occurredAt)?.getTime() || 0) - (safeDate(a.occurredAt)?.getTime() || 0));
    return group;
  });

  groups.sort((a, b) => {
    if (a.isToday) return -1;
    if (b.isToday) return 1;
    const aDate = safeDate(a.records?.[0]?.occurredAt);
    const bDate = safeDate(b.records?.[0]?.occurredAt);
    return (bDate?.getTime() || 0) - (aDate?.getTime() || 0);
  });

  return {
    monthSummary: computeMonthSummary(records, now),
    groups,
  };
}

function formatDateRange(now = new Date(), days = 7) {
  const end = new Date(now);
  const start = new Date(now);
  start.setDate(start.getDate() - (days - 1));

  const fmt = (d) => `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
  return `${fmt(start)} - ${fmt(end)}`;
}

function computeAiReportHeuristic(records) {
  if (!records.length) {
    return {
      score: 0,
      summary: '开始记录后，这里会生成你的每周肠道健康周报。',
      advice: '建议先坚持记录 3 天以上，我们会给出更准确的趋势建议。',
      comfort: '未知',
    };
  }
  const sample = records.slice(0, 50);
  const avgBristol = sample.reduce((sum, r) => sum + Number(r.shape || 4), 0) / sample.length;
  const avgSmoothness = sample.reduce((sum, r) => sum + Number(r.smoothness || 50), 0) / sample.length;
  const hasBlood = sample.some((r) => r.flags?.blood);

  const score = clampPercent(100 - Math.abs(avgBristol - 4) * 10 - (hasBlood ? 25 : 0) - Math.abs(avgSmoothness - 70) / 2);
  const summary = score >= 80 ? '本周整体表现很不错，节奏较规律。' : '本周状态有波动，建议继续观察并调整饮食/作息。';
  const advice = hasBlood
    ? '记录中出现了红旗信号（如便血）。建议尽快咨询医生，并继续记录以便复盘。'
    : '建议多补水并增加膳食纤维（燕麦/西蓝花/豆类），保持规律作息。';
  const comfort = avgSmoothness >= 75 ? '清爽' : avgSmoothness >= 55 ? '一般' : '费力';
  return { score, summary, advice, comfort };
}

async function computeAiReport({ records }) {
  const now = new Date();
  const week = records.filter((r) => {
    const date = safeDate(r.occurredAt);
    if (!date) return false;
    const diff = now.getTime() - date.getTime();
    return diff >= 0 && diff <= 86400000 * 7;
  });
  const heuristic = computeAiReportHeuristic(week);
  return {
    score: heuristic.score,
    summary: heuristic.summary,
    advice: heuristic.advice,
    dateRange: formatDateRange(now, 7),
  };
}

module.exports = { computeDashboard, computeTrends, computeHistory, computeAiReport };

