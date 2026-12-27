const timeZone = 'Asia/Jakarta';
const dayFormatter = new Intl.DateTimeFormat('sv-SE', { timeZone });
const timeFormatter = new Intl.DateTimeFormat('id-ID', { dateStyle: 'short', timeStyle: 'medium', timeZone });

function parseTime(value) {
  if (value == null || value === '') return null;
  // Laravel stores UTC and returns SQL timestamps without a timezone.
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(value)) {
    value = value.replace(' ', 'T') + 'Z';
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatStoreTime(value, options) {
  const date = parseTime(value);
  if (!date) return '-';
  return options ? date.toLocaleString('id-ID', { ...options, timeZone }) : timeFormatter.format(date);
}

export function storeDate(value = new Date()) {
  const date = parseTime(value);
  return date ? dayFormatter.format(date) : '';
}

export function orderPeriod(period, from, to, now = new Date()) {
  if (period === 'all') return () => true;
  const today = storeDate(now);
  if (period === 'today') from = to = today;
  if (period === 'month') {
    from = today.slice(0, 7) + '-01';
    to = today;
  }
  if (period === '7d') {
    from = storeDate(now.getTime() - 6 * 86400000);
    to = today;
  }
  return (order) => {
    const date = storeDate(order.created_at ?? null);
    return Boolean(date) && (!from || date >= from) && (!to || date <= to);
  };
}
