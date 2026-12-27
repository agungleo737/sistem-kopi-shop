import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPosData } from './posData.js';
import { productStockUpdate, recipeRows, topSellingMenus, orderCsv } from './admin.js';

test('failed sections stay separate from valid empty results including a blank catalog', async () => {
  const fixtures = {
    '/admin/products': [], '/ingredients': { ingredients: [] }, '/recipes': { recipes: [] },
    '/promos?all=1': [{ active: '0' }], '/settings': null, '/users': { users: [] }, '/inventory-logs': { logs: [] },
  };
  const api = { get: async (path) => {
    if (!(path in fixtures)) throw new Error('Offline');
    return { data: fixtures[path] };
  } };
  const result = await loadPosData(api, true);
  assert.deepEqual(result.errors.sort(), ['pengaturan toko', 'transaksi']);
  assert.equal(result.orders, undefined);
  assert.equal(result.settings, undefined);
  assert.deepEqual(result.products, []);
  assert.equal(result.promos[0].active, false);
});

test('editing product details does not write back an old portion stock after a sale', () => {
  const current = { item_type: 'perporsi', stock_m: 6 };
  assert.deepEqual(productStockUpdate(current, 'perporsi', '6'), {});
  assert.deepEqual(productStockUpdate(current, 'perporsi', '0'), { stock: 0 });
  assert.deepEqual(productStockUpdate(null, 'perporsi', '7'), { stock: 7 });
  assert.deepEqual(productStockUpdate(null, 'satuan', '8'), { stock: 0 });
  assert.deepEqual(productStockUpdate({ item_type: 'satuan' }, 'perporsi', '3'), { stock: 3 });
});

test('legacy recipes keep M quantities for absent L and retain explicit zero values', () => {
  const rows = recipeRows([{ name: 'Teh', amount_m: 2 }, { name: 'Gula', amount_m: '1,25', amount_l: 0 }]);
  assert.equal(rows[0].amount_l, '2');
  assert.equal(rows[1].amount_l, '0');
  assert.equal(rows[1].amount_m, '1.25');
});

test('top menus combine receipt formats and skip incomplete history items', () => {
  const item = { name: 'Teh', qty: 2, unit_price: 6000 };
  const orders = [{ items: [item, null] }, { items: JSON.stringify([item]) }, { items: 'old' }];
  assert.deepEqual(topSellingMenus(orders), [{ name: 'Teh', qty: 4, revenue: 24000 }]);
});

test('CSV shows the same paid revenue and keeps original totals for voids', () => {
  const order = { code: 'A', cashier_name: 'Kopi, "Uji"', payment_method: 'cash', total: 11200,
    subtotal: 12000, discount: 2000, tax: 1000, service: 200, created_at: '2026-12-31 17:00:00' };
  const lines = orderCsv([order, { ...order, code: 'B', status: 'void' }]).split('\n');
  assert.equal(lines.length, 3);
  assert.ok(lines[1].includes('"Kopi, ""Uji"""'));
  assert.ok(lines[1].endsWith('"12000","2000","1000","200","11200","11200"'));
  assert.ok(lines[2].endsWith('"11200","0"'));
});
