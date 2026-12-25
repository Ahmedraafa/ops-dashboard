# ops-dashboard

A small backend service and dashboard for a store's daily operations: how much came in, how much of it is cash on delivery, and which days are quiet. It takes an order CSV from `woo-ops-cli` (or any JSON) and answers the questions the morning asks.

![The dashboard](docs/dashboard.png)

## The problem it solves

A spreadsheet per day works until you want last week, or a month, or "which days are we losing money on cash on delivery". At that point someone is copying rows between tabs. This is the smallest honest version of the thing that replaces the tabs: one table, one API, one page.

It is deliberately small. No login, no multi-tenancy, no background jobs: a service you can read in an evening and run on a box next to the store.

## What it does

| Endpoint | Purpose |
| --- | --- |
| `GET /api/summary?from=&to=` | orders, gross, paid, cash on delivery, average, the daily series, status counts |
| `GET /api/orders?from=&to=&limit=` | the orders themselves, newest first |
| `POST /api/import` | import orders as `text/csv` (the CLI's export) or as JSON |
| `GET /api/health` | liveness |

```
node seed.js          # 56 synthetic orders across a week
node server.js        # http://127.0.0.1:3000
npm test              # 13 tests
```

The page at `/` reads the same API the tests do: cards, a stacked bar chart of daily gross split by payment method, and the recent orders table. Import accepts a CSV file straight from the CLI.

## How it works

Three layers, and each one can be tested without the other two:

| Layer | File | Why it is separate |
| --- | --- | --- |
| Aggregation | `src/aggregate.js` | Pure functions over plain rows. No database, no HTTP, so the maths is tested directly. |
| Storage | `src/store.js` | SQLite via `better-sqlite3`, one table, one index, prepared statements. |
| HTTP | `server.js` | Express routes and static files. `createApp(store)` takes a store, which is how the tests use an in-memory database. |

Four decisions that matter:

**Money is integer cents, always.** `toCents()` parses `"545.00"` and `"1,150.50"` into integers at the edge, and every total, average and daily bucket is integer arithmetic. A float total is how a dashboard shows `6995.000000001`. There is a test for the thousands separator, because `1,150.50` becoming `1.15` is the bug that hides a zero in a report for a month.

**Import is idempotent.** Orders are upserted on `number`. Re-importing yesterday's export after fixing one order corrects that order instead of doubling the day. A test imports the same order twice, once as `processing` and once as `cancelled`, and asserts there is still one row.

**Cancelled orders are counted, never summed.** `orders` and `orders_including_dead` are both returned, so the dashboard can say "39 orders, 49 including cancelled" without either number lying.

**Every read is scoped by a date range.** The queries take `from` and `to`, the index is on `created_at`, and the API caps the list. An unbounded `SELECT *` is how a small dashboard falls over on a real store.

## Tests

```
npm test
```

13 tests, no mocks: `tests/api.test.js` starts the real Express app on port 0 against an in-memory SQLite database and talks to it over HTTP, so routing, body parsing, SQL and the JSON shape are all exercised together.

- `aggregate.test.js` - cents parsing including the thousands separator, cancelled orders, payment split, sorted daily series, an empty range returning zeros rather than NaN, and the CLI's CSV format.
- `api.test.js` - health, CSV import then summary, re-import updating instead of duplicating, date filters scoping both endpoints, an empty import rejected with a reason, and unknown routes answering JSON 404.

CI runs the suite on Node 20 and 22.

## Limits, stated honestly

- No authentication. It binds to `127.0.0.1` by default; put it behind a proxy and a password before it faces the internet.
- SQLite, one process. Fine for a small store, wrong for several writers at once.
- No migrations: the schema is created on boot and a change means a new table.
- The chart is inline DOM with no library, so it does one thing well and nothing else.
- `seed.js` generates synthetic orders; no real customer data is in this repo.

## License

MIT
