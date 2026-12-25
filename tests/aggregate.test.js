import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatSummary, fromCents, parseOrdersCsv, paymentKind, summarize, toCents,
} from '../src/aggregate.js';

const order = (total, method = 'cod', status = 'processing', created = '2026-12-24T10:00:00') => ({
  number: Math.random().toString(36).slice(2),
  created_at: created,
  status,
  payment_method: method,
  total_cents: total,
});

test('money is parsed into integer cents', () => {
  assert.equal(toCents('545.00'), 54500);
  assert.equal(toCents('1,150.50'), 115050);
  assert.equal(toCents(''), 0);
  assert.equal(toCents('not a number'), 0);
  assert.equal(fromCents(169500), '1695.00');
});

test('cancelled orders count but never add to gross', () => {
  const summary = summarize([order(50000), order(90000, 'cod', 'cancelled')]);
  assert.equal(summary.orders, 1);
  assert.equal(summary.orders_including_dead, 2);
  assert.equal(summary.gross_cents, 50000);
  assert.equal(summary.statuses.cancelled, 1);
});

test('cash on delivery is split from paid', () => {
  const summary = summarize([order(54500, 'cod'), order(45500, 'bacs'), order(115000, 'bacs')]);
  assert.equal(summary.cod_cents, 54500);
  assert.equal(summary.paid_cents, 160500);
  assert.equal(paymentKind({ payment_method: 'COD' }), 'cod');
  assert.equal(paymentKind({ payment_method: 'stripe' }), 'paid');
});

test('daily series is sorted and carries the cod share', () => {
  const summary = summarize([
    order(10000, 'cod', 'processing', '2026-12-24T09:00:00'),
    order(20000, 'bacs', 'processing', '2026-12-23T09:00:00'),
    order(5000, 'cod', 'processing', '2026-12-24T18:00:00'),
  ]);
  assert.deepEqual(summary.daily.map((day) => day.date), ['2026-12-23', '2026-12-24']);
  assert.equal(summary.daily[1].gross_cents, 15000);
  assert.equal(summary.daily[1].cod_cents, 15000);
});

test('an empty range summarises to zeros, not NaN', () => {
  const summary = formatSummary(summarize([]));
  assert.equal(summary.orders, 0);
  assert.equal(summary.average, '0.00');
  assert.deepEqual(summary.daily, []);
});

test('parses the CSV that the CLI exports', () => {
  const rows = parseOrdersCsv('number,date_created,status,payment_method,total\n107256,2026-12-24T21:19:22,processing,cod,545.00');
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0], {
    number: '107256',
    created_at: '2026-12-24T21:19:22',
    status: 'processing',
    payment_method: 'cod',
    total_cents: 54500,
  });
});

test('CSV rows without a header still parse, and rows without a number are dropped', () => {
  const rows = parseOrdersCsv('107257,2026-12-24T23:23:12,processing,bacs,455.00\n,2026-12-24T23:30:00,processing,cod,1.00');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].number, '107257');
});
