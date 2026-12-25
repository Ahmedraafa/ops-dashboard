// Fill ops.db with a week of synthetic orders so the dashboard has something to
// show. Nothing here is real customer data.
import { openStore } from './src/store.js';

const methods = ['cod', 'cod', 'cod', 'bacs'];
const statuses = ['processing', 'processing', 'completed', 'processing', 'cancelled'];
const amounts = [335, 520, 545, 455, 1150, 1700, 2290, 415, 1040, 1280, 780, 610];

const store = openStore(process.env.OPS_DB || 'ops.db');
const rows = [];
for (let day = 18; day <= 24; day += 1) {
  const count = 6 + ((day * 7) % 5);
  for (let i = 0; i < count; i += 1) {
    const hour = String((i * 3 + day) % 24).padStart(2, '0');
    const minute = String((i * 17) % 60).padStart(2, '0');
    rows.push({
      number: `107${day}${String(i).padStart(2, '0')}`,
      created_at: `2026-12-${String(day).padStart(2, '0')}T${hour}:${minute}:00`,
      status: statuses[(i + day) % statuses.length],
      payment_method: methods[(i + day) % methods.length],
      total_cents: amounts[(i * 3 + day) % amounts.length] * 100,
    });
  }
}
const written = store.importOrders(rows);
store.close();
console.log(`seeded ${written} orders`);
