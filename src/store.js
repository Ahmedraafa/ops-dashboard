// SQLite storage. One table, one index, and every read scoped by a date range
// because that is the only way the dashboard ever asks.
import Database from 'better-sqlite3';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS orders (
  number         TEXT PRIMARY KEY,
  created_at     TEXT NOT NULL,
  status         TEXT NOT NULL,
  payment_method TEXT NOT NULL DEFAULT '',
  total_cents    INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_orders_created ON orders(created_at);
`;

export function openStore(file = 'ops.db') {
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.exec(SCHEMA);

  const insert = db.prepare(`
    INSERT INTO orders (number, created_at, status, payment_method, total_cents)
    VALUES (@number, @created_at, @status, @payment_method, @total_cents)
    ON CONFLICT(number) DO UPDATE SET
      created_at = excluded.created_at,
      status = excluded.status,
      payment_method = excluded.payment_method,
      total_cents = excluded.total_cents
  `);

  return {
    db,
    importOrders(orders) {
      const run = db.transaction((rows) => {
        let written = 0;
        for (const row of rows) {
          insert.run({
            number: String(row.number),
            created_at: String(row.created_at || ''),
            status: String(row.status || 'unknown').toLowerCase(),
            payment_method: String(row.payment_method || ''),
            total_cents: Number(row.total_cents || 0),
          });
          written += 1;
        }
        return written;
      });
      return run(orders);
    },
    listOrders({ from, to, limit = 200 } = {}) {
      const clauses = [];
      const params = {};
      if (from) { clauses.push('created_at >= @from'); params.from = `${from}T00:00:00`; }
      if (to) { clauses.push('created_at <= @to'); params.to = `${to}T23:59:59`; }
      const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
      params.limit = Math.min(Number(limit) || 200, 1000);
      return db.prepare(`SELECT * FROM orders ${where} ORDER BY created_at DESC LIMIT @limit`).all(params);
    },
    allOrders({ from, to } = {}) {
      const clauses = [];
      const params = {};
      if (from) { clauses.push('created_at >= @from'); params.from = `${from}T00:00:00`; }
      if (to) { clauses.push('created_at <= @to'); params.to = `${to}T23:59:59`; }
      const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
      return db.prepare(`SELECT * FROM orders ${where} ORDER BY created_at ASC`).all(params);
    },
    close() { db.close(); },
  };
}
