import { formatStoreTime } from './storeTime.js';

export function productStockUpdate(original, type, amount) {
  if (type !== 'perporsi') return original ? {} : { stock: 0 };
  const stock = Number(amount);
  if (original?.item_type === 'perporsi' && stock === Number(original.stock_m ?? original.stock)) return {};
  return { stock };
}

export function recipeRows(ingredients) {
  const amount = (value) => String(value ?? '').trim().replace(',', '.');
  return ingredients.map((row) => ({
    ...row, amount_m: amount(row.amount_m), amount_l: amount(row.amount_l ?? row.amount_m),
  }));
}

export function topSellingMenus(orders) {
  const menus = new Map();
  for (const order of orders) {
    let items = order.items;
    if (typeof items === 'string') {
      try { items = JSON.parse(items); } catch { continue; }
    }
    if (!Array.isArray(items)) continue;
    for (const item of items) {
      const name = String(item?.name ?? '').trim();
      const qty = Number(item?.qty);
      if (!name || !Number.isInteger(qty) || qty <= 0) continue;
      const entry = menus.get(name) ?? { name, qty: 0, revenue: 0 };
      entry.qty += qty;
      entry.revenue += (Number(item.unit_price) || 0) * qty;
      menus.set(name, entry);
    }
  }
  return [...menus.values()].sort((a, b) => b.qty - a.qty || b.revenue - a.revenue).slice(0, 8);
}

export function orderCsv(orders) {
  const headers = ['Kode Order', 'Waktu (WIB)', 'Kasir', 'Metode', 'Status', 'Subtotal', 'Diskon', 'Pajak', 'Layanan', 'Total', 'Omzet'];
  const rows = orders.map((order) => [
    order.code ?? '', formatStoreTime(order.created_at), order.cashier_name ?? '',
    (order.payment_method ?? '').toUpperCase(), (order.status || 'paid').toUpperCase(),
    order.subtotal ?? 0, order.discount ?? 0, order.tax ?? 0, order.service ?? 0,
    order.total ?? 0, order.status === 'void' ? 0 : order.total ?? 0,
  ]);
  return [headers, ...rows].map((row) => row.map((value) => '"' + String(value).replaceAll('"', '""') + '"').join(',')).join('\n');
}
