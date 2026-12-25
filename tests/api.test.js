import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server.js';
import { openStore } from '../src/store.js';

async function withServer(run) {
  const store = openStore(':memory:');
  const server = createApp(store).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await run(base, store);
  } finally {
    server.close();
    store.close();
  }
}

test('health check answers', async () => {
  await withServer(async (base) => {
    const body = await (await fetch(`${base}/api/health`)).json();
    assert.deepEqual(body, { ok: true });
  });
});

test('importing the CLI CSV fills the dashboard', async () => {
  await withServer(async (base) => {
    const csv = 'number,date_created,status,payment_method,total\n'
      + '107256,2026-12-24T21:19:22,processing,cod,545.00\n'
      + '107257,2026-12-24T23:23:12,processing,bacs,455.00\n';
    const imported = await (await fetch(`${base}/api/import`, {
      method: 'POST', headers: { 'Content-Type': 'text/csv' }, body: csv,
    })).json();
    assert.equal(imported.imported, 2);

    const summary = await (await fetch(`${base}/api/summary?from=2026-12-24&to=2026-12-24`)).json();
    assert.equal(summary.orders, 2);
    assert.equal(summary.gross, '1000.00');
    assert.equal(summary.cod, '545.00');
    assert.equal(summary.paid, '455.00');
  });
});

test('re-importing the same order updates instead of duplicating', async () => {
  await withServer(async (base) => {
    const post = (status, total) => fetch(`${base}/api/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify([{ number: 'A-1', created_at: '2026-12-24T10:00:00', status, payment_method: 'cod', total }]),
    });
    await post('processing', '100.00');
    await post('cancelled', '100.00');
    const summary = await (await fetch(`${base}/api/summary`)).json();
    assert.equal(summary.orders_including_dead, 1);
    assert.equal(summary.orders, 0);
  });
});

test('date filters scope both the summary and the list', async () => {
  await withServer(async (base) => {
    const rows = [
      { number: 'B-1', created_at: '2026-12-20T10:00:00', status: 'completed', payment_method: 'bacs', total: '300.00' },
      { number: 'B-2', created_at: '2026-12-24T10:00:00', status: 'completed', payment_method: 'bacs', total: '700.00' },
    ];
    await fetch(`${base}/api/import`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(rows),
    });
    const summary = await (await fetch(`${base}/api/summary?from=2026-12-24&to=2026-12-24`)).json();
    assert.equal(summary.orders, 1);
    assert.equal(summary.gross, '700.00');
    const list = await (await fetch(`${base}/api/orders?from=2026-12-24&to=2026-12-24`)).json();
    assert.equal(list.count, 1);
    assert.equal(list.orders[0].number, 'B-2');
  });
});

test('an empty import is rejected with a reason', async () => {
  await withServer(async (base) => {
    const response = await fetch(`${base}/api/import`, {
      method: 'POST', headers: { 'Content-Type': 'text/csv' }, body: 'number,date_created\n',
    });
    assert.equal(response.status, 400);
    const body = await response.json();
    assert.match(body.error, /no orders/i);
  });
});

test('unknown routes answer 404 as JSON', async () => {
  await withServer(async (base) => {
    const response = await fetch(`${base}/api/nope`);
    assert.equal(response.status, 404);
    assert.equal((await response.json()).error, 'not found');
  });
});
