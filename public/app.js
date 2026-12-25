const el = (id) => document.getElementById(id);

function isoDate(date) {
  return date.toISOString().slice(0, 10);
}

function defaultRange() {
  const to = new Date();
  const from = new Date(to.getTime() - 6 * 86400000);
  return { from: isoDate(from), to: isoDate(to) };
}

async function api(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`request failed: ${response.status}`);
  return response.json();
}

function money(value) {
  return `${Number(value).toLocaleString('en-EG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} EGP`;
}

function renderCards(summary) {
  const cards = [
    { k: 'Orders', n: summary.orders, h: `${summary.orders_including_dead} including cancelled` },
    { k: 'Gross', n: money(summary.gross), h: `average ${money(summary.average)}` },
    { k: 'Paid', n: money(summary.paid), h: 'card or transfer' },
    { k: 'Cash on delivery', n: money(summary.cod), h: 'collected on delivery' },
    { k: 'Days', n: summary.daily.length, h: 'with at least one order' },
  ];
  el('cards').innerHTML = cards.map((card) => `
    <div class="card"><div class="k">${card.k}</div><div class="n">${card.n}</div><div class="h">${card.h}</div></div>`).join('');
}

function renderChart(daily) {
  const max = Math.max(1, ...daily.map((day) => day.gross_cents));
  el('chart').innerHTML = daily.map((day) => {
    const paid = day.gross_cents - day.cod_cents;
    const paidHeight = Math.round((paid / max) * 130);
    const codHeight = Math.round((day.cod_cents / max) * 130);
    return `<div class="bar" title="${day.date}: ${money(day.gross_cents / 100)}">
      <div class="seg cod" style="height:${codHeight}px"></div>
      <div class="seg paid" style="height:${paidHeight}px"></div>
      <div class="label">${day.date.slice(5)}</div>
    </div>`;
  }).join('');
}

function renderOrders(orders) {
  el('empty').hidden = orders.length > 0;
  el('rows').innerHTML = orders.map((order) => `
    <tr>
      <td>${order.number}</td>
      <td>${order.created_at.replace('T', ' ').slice(0, 16)}</td>
      <td>${order.status}</td>
      <td>${order.payment_method || '-'}</td>
      <td class="num">${money(order.total_cents / 100)}</td>
    </tr>`).join('');
}

async function load() {
  const from = el('from').value;
  const to = el('to').value;
  const query = new URLSearchParams({ from, to });
  const [summary, orders] = await Promise.all([
    api(`/api/summary?${query}`),
    api(`/api/orders?${query}&limit=25`),
  ]);
  el('range-label').textContent = `${from} to ${to}`;
  renderCards(summary);
  renderChart(summary.daily);
  renderOrders(orders.orders);
}

el('range-form').addEventListener('submit', (event) => {
  event.preventDefault();
  load().catch((error) => { el('range-label').textContent = error.message; });
});

el('import').addEventListener('change', async (event) => {
  const file = event.target.files && event.target.files[0];
  if (!file) return;
  const text = await file.text();
  const response = await fetch('/api/import', { method: 'POST', headers: { 'Content-Type': 'text/csv' }, body: text });
  const result = await response.json();
  el('range-label').textContent = response.ok ? `Imported ${result.imported} orders` : result.error;
  await load();
});

const range = defaultRange();
el('from').value = range.from;
el('to').value = range.to;
load().catch((error) => { el('range-label').textContent = error.message; });
