import { fetchOrders } from './orders.js';

export async function loadPosData(api, admin = false) {
  const result = { errors: [] };
  async function section(name, label, path, field) {
    try {
      const data = path ? (await api.get(path)).data : await fetchOrders(api);
      const value = field ? data?.[field] : data;
      if (name === 'settings') {
        if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(label);
      } else if (!Array.isArray(value)) {
        throw new Error(label);
      }
      result[name] = value;
    } catch {
      result.errors.push(label);
    }
  }
  await Promise.all([
    section('products', 'daftar menu', admin ? '/admin/products' : '/products'),
    section('ingredients', 'bahan', '/ingredients', 'ingredients'),
    section('promos', 'promo', '/promos?all=1'),
    section('recipes', 'resep', '/recipes', 'recipes'),
    section('orders', 'transaksi'),
    section('settings', 'pengaturan toko', '/settings'),
    admin && section('logs', 'riwayat stok', '/inventory-logs', 'logs'),
    admin && section('users', 'akun', '/users', 'users'),
  ]);
  if (result.promos) result.promos = result.promos.map((promo) => ({ ...promo, active: Number(promo.active) === 1 }));
  return result;
}
