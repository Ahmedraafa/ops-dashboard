// Pure aggregation over order rows. No database, no HTTP, so the numbers can be
// tested on their own. Money is integer cents everywhere: a store total is
// never a float in this codebase.

export function toCents(value) {
  if (value === null || value === undefined || value === '') return 0;
  const cleaned = String(value).replace(/[^\d.,-]/g, '');
  // "1,150.50" is a thousands separator, "545,00" is a decimal comma. Getting
  // this wrong turns 1,150.50 into 1.15, which is the kind of bug that shows up
  // as a missing zero in a monthly report.
  let text = cleaned;
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(cleaned)) text = cleaned.replace(/,/g, '');
  else if (/^\d+,\d{1,2}$/.test(cleaned)) text = cleaned.replace(',', '.');
  const number = Number.parseFloat(text);
  if (!Number.isFinite(number)) return 0;
  return Math.round(number * 100);
}

export function fromCents(cents) {
  return (cents / 100).toFixed(2);
}

export const DEAD_STATUSES = new Set(['cancelled', 'canceled', 'failed', 'refunded', 'trash']);

export function isLive(order) {
  return !DEAD_STATUSES.has(String(order.status || '').toLowerCase());
}

export function dayOf(order) {
  return String(order.created_at || '').slice(0, 10);
}

export function paymentKind(order) {
  const method = String(order.payment_method || '').toLowerCase();
  return method === 'cod' || method === 'cash_on_delivery' ? 'cod' : 'paid';
}

export function summarize(orders) {
  const live = orders.filter(isLive);
  const gross = live.reduce((sum, order) => sum + Number(order.total_cents || 0), 0);
  const cod = live.filter((order) => paymentKind(order) === 'cod')
    .reduce((sum, order) => sum + Number(order.total_cents || 0), 0);

  const byDay = new Map();
  for (const order of live) {
    const day = dayOf(order);
    const bucket = byDay.get(day) || { date: day, orders: 0, gross_cents: 0, cod_cents: 0 };
    bucket.orders += 1;
    bucket.gross_cents += Number(order.total_cents || 0);
    if (paymentKind(order) === 'cod') bucket.cod_cents += Number(order.total_cents || 0);
    byDay.set(day, bucket);
  }

  const statuses = {};
  for (const order of orders) {
    const status = String(order.status || 'unknown').toLowerCase();
    statuses[status] = (statuses[status] || 0) + 1;
  }

  return {
    orders: live.length,
    orders_including_dead: orders.length,
    gross_cents: gross,
    paid_cents: gross - cod,
    cod_cents: cod,
    average_cents: live.length === 0 ? 0 : Math.round(gross / live.length),
    daily: [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date)),
    statuses,
  };
}

export function formatSummary(summary) {
  return {
    ...summary,
    gross: fromCents(summary.gross_cents),
    paid: fromCents(summary.paid_cents),
    cod: fromCents(summary.cod_cents),
    average: fromCents(summary.average_cents),
    daily: summary.daily.map((day) => ({
      ...day,
      gross: fromCents(day.gross_cents),
      cod: fromCents(day.cod_cents),
    })),
  };
}

// The CSV that woo-ops-cli writes: number,date_created,status,payment_method,total
export function parseOrdersCsv(text) {
  const lines = String(text || '').split(/\r?\n/).filter((line) => line.trim());
  if (lines.length === 0) return [];
  const header = lines[0].toLowerCase().split(',').map((cell) => cell.trim());
  const hasHeader = header.includes('number') || header.includes('total');
  const rows = hasHeader ? lines.slice(1) : lines;
  return rows.map((line) => {
    const cells = line.split(',').map((cell) => cell.trim());
    const record = hasHeader
      ? Object.fromEntries(header.map((name, index) => [name, cells[index] ?? '']))
      : { number: cells[0], date_created: cells[1], status: cells[2], payment_method: cells[3], total: cells[4] };
    return {
      number: String(record.number || ''),
      created_at: String(record.date_created || record.created_at || ''),
      status: String(record.status || 'unknown').toLowerCase(),
      payment_method: String(record.payment_method || ''),
      total_cents: toCents(record.total ?? record.total_cents),
    };
  }).filter((order) => order.number);
}
