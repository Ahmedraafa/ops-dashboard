// The API and the static dashboard in one process.
//
//   node server.js            # http://127.0.0.1:3000
//   node seed.js              # fill ops.db with a sample week first
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatSummary, parseOrdersCsv, summarize, toCents } from './src/aggregate.js';
import { openStore } from './src/store.js';

const here = path.dirname(fileURLToPath(import.meta.url));

export function createApp(store) {
  const app = express();
  app.use(express.json({ limit: '2mb' }));
  app.use(express.text({ type: ['text/csv', 'text/plain'], limit: '5mb' }));

  app.get('/api/health', (_req, res) => res.json({ ok: true }));

  app.get('/api/summary', (req, res) => {
    const { from, to } = req.query;
    const summary = summarize(store.allOrders({ from, to }));
    res.json(formatSummary(summary));
  });

  app.get('/api/orders', (req, res) => {
    const { from, to, limit } = req.query;
    const rows = store.listOrders({ from, to, limit });
    res.json({ count: rows.length, orders: rows });
  });

  app.post('/api/import', (req, res) => {
    const isCsv = typeof req.body === 'string';
    const rows = isCsv ? parseOrdersCsv(req.body) : normaliseJson(req.body);
    if (rows.length === 0) return res.status(400).json({ error: 'no orders found in the request body' });
    const written = store.importOrders(rows);
    res.status(201).json({ imported: written });
  });

  app.use(express.static(path.join(here, 'public')));

  app.use((req, res) => res.status(404).json({ error: 'not found' }));
  app.use((error, _req, res, _next) => {
    console.error(error);
    res.status(500).json({ error: 'server error' });
  });

  return app;
}

function normaliseJson(body) {
  const list = Array.isArray(body) ? body : Array.isArray(body?.orders) ? body.orders : [];
  return list
    .filter((row) => row && row.number)
    .map((row) => ({
      number: String(row.number),
      created_at: String(row.created_at || row.date_created || ''),
      status: String(row.status || 'unknown').toLowerCase(),
      payment_method: String(row.payment_method || ''),
      total_cents: row.total_cents !== undefined ? Number(row.total_cents) : toCents(row.total),
    }));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const store = openStore(process.env.OPS_DB || 'ops.db');
  const port = Number(process.env.PORT || 3000);
  createApp(store).listen(port, '127.0.0.1', () => {
    console.log(`ops-dashboard on http://127.0.0.1:${port}`);
  });
}
