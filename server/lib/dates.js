function pad2(value) {
  return String(value).padStart(2, '0');
}

function toLocalDateKey(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function isSameLocalDay(a, b) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function formatGroupLabel(date, now = new Date()) {
  if (isSameLocalDay(date, now)) return '今天';
  return `${date.getMonth() + 1}月${date.getDate()}日`;
}

function formatTime(date) {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

function safeDate(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date;
}

module.exports = {
  formatGroupLabel,
  formatTime,
  isSameLocalDay,
  safeDate,
  toLocalDateKey,
};

