import assert from 'node:assert/strict';
import {
  loadPage,
  reset as resetPage,
  render,
  tree,
  nodes,
  label,
  find,
  button,
  click,
  change,
} from './page-fixture.mjs';
const drink = {
  id: 1,
  name: 'Kopi',
  category: 'Coffee',
  item_type: 'satuan',
  price_m: 20000,
  price_l: 22000,
  stock: 100,
  stock_m: 100,
  stock_l: 100,
  max_stock: 100,
  recipe_summary: [],
  active: 1,
};
const pastry = { ...drink, id: 3, name: 'Roti Kopi', category: 'Pastry', item_type: 'perporsi' };
const promo = {
  id: 1,
  code: 'HEMAT',
  type: 'percent',
  value: 10,
  min_subtotal: 40000,
  max_discount: 5000,
  active: 1,
};
const order = {
  id: 1,
  code: 'TEST',
  status: 'void',
  payment_method: 'cash',
  cashier_name: 'Demo',
  subtotal: 20000,
  tax: 2000,
  service: 1000,
  discount: 0,
  total: 23000,
  cash_received: 30000,
  change_amount: 7000,
  created_at: '2026-12-31 17:00:00',
  items: JSON.stringify([{ ...drink, qty: 1, unit_price: 20000, size: 'M' }]),
};
const recipes = [
  {
    id: 1,
    product_id: 1,
    prep_time: '3 Menit',
    ingredients: [{ name: 'Susu', amount_m: 1.2, unit: 'ml' }],
    steps: 'Tuang',
    barista_note: '',
  },
];
const seed = {
  '/admin/products': [drink, pastry],
  '/ingredients': {
    ingredients: [
      {
        id: 7,
        name: 'Susu',
        unit: 'ml',
        current_stock: 100,
        stock_amount: 100,
        max_stock: 500,
        max_amount: 500,
        stock_percent: 20,
        used_by: [],
      },
    ],
  },
  '/recipes': { recipes },
  '/promos?all=1': [{ ...promo, active: '0' }],
  '/settings': { store_name: 'Demo Toko', tax_percent: 10, service_percent: 5, qris_merchant: 'Demo' },
  '/orders': {
    orders: [
      order,
      { ...order, id: 2, status: 'paid', code: 'OK123' },
      { ...order, id: 3, status: 'paid', code: 'OK456', created_at: '2026-12-31 16:59:59' },
    ],
  },
  '/inventory-logs': { logs: [] },
  '/users': { users: [{ id: 4, name: 'Demo', email: 'demo@example.test', role: 'kasir' }] },
};
let responses,
  submitted = [];
const send = async (url, body) => {
  submitted.push({ url, body });
  if (url === '/settings') responses[url] = body;
  return { data: { success: true, settings: body } };
};
globalThis.fixtureApi = {
  get: async (path) => ({ data: structuredClone(responses[path]) }),
  post: send,
  put: send,
};
globalThis.window = { confirm: () => true, scrollTo: () => {} };
await loadPage('Admin');
const reset = async () => {
  submitted = [];
  await resetPage();
};
const check = async (title, test) => {
  try {
    responses = structuredClone(seed);
    await reset();
    await test();
    console.log(title);
  } catch (e) {
    console.error(title, e.message.slice(0, 280));
    process.exitCode = 1;
  }
};
const flush = async () => {
  await new Promise((r) => setImmediate(r));
  render();
};
const form = () => find((e) => e.type === 'form');
const field = (value) => find((e) => e.type === 'input' && e.props.value === value);
const submit = async () => {
  await form().props.onSubmit({ preventDefault() {} });
  await flush();
};
const setField = (value) => {
  const node = field('Demo Toko');
  change(node, value);
  form().props.onChange();
  render();
};
await check('dashboard ignores void revenue and uses local date boundaries', async () => {
  assert.match(label(tree), /46[.]000/);
  await click('Pilih tanggal');
  const dates = () => nodes().filter((n) => n.props.type === 'date');
  change(dates()[0], '2027-01-01');
  change(dates()[1], '2027-01-01');
  assert.match(label(tree), /OK123/);
  assert.doesNotMatch(label(tree), /OK456/);
  assert.match(label(tree), /23[.]000/);
});
await check('orders outage disables export then recovers on retry', async () => {
  responses['/orders'] = null;
  await reset();
  assert.ok(button('Ekspor CSV').props.disabled);
  responses['/orders'] = seed['/orders'];
  await click('Coba lagi');
  await flush();
  assert.ok(!button('Ekspor CSV').props.disabled);
  assert.match(label(tree), /OK456/);
});
await check('editing a portion name skips the current stock', async () => {
  await click('Kelola menu');
  await click('Pastry');
  await click('Ubah');
  change(field('Roti Kopi'), 'Roti Kopi Baru');
  await submit();
  assert.equal(submitted[0].url, '/products/3');
  assert.equal(submitted[0].body.name, 'Roti Kopi Baru');
  assert.ok(!('stock' in submitted[0].body));
});
await check('editing portion quantity sends integer stock', async () => {
  await click('Kelola menu');
  await click('Pastry');
  await click('Ubah');
  change(field('100'), '16');
  await submit();
  assert.equal(submitted[0].body.stock, 16);
});
await check('inactive promo edit preserves status and percentage limit', async () => {
  await click('Promo toko');
  await click('Ubah promo');
  const pct = field('10');
  assert.equal(Number(pct.props.max), 100);
  change(pct, '81');
  await submit();
  assert.equal(submitted[0].url, '/promos/1');
  assert.equal(submitted[0].body.value, 81);
  assert.equal(submitted[0].body.active, false);
});
await check('recipe editor reads old rows and keeps decimals', async () => {
  await click('Resep dan takaran');
  await click('Ubah resep');
  assert.equal(nodes().filter((n) => n.props.value === '1.2').length, 2);
  change(field('1.2'), '0,125');
  await submit();
  assert.equal(submitted[0].url, '/recipes');
  assert.equal(submitted[0].body.ingredients[0].amount_m, '0.125');
  assert.equal(submitted[0].body.ingredients[0].amount_l, '1.2');
});
await check('ingredient restocking preserves unit and fractional value', async () => {
  await click('Stok gudang');
  await click('Stok bahan baku');
  await click('Tambah stok (ml)');
  assert.ok(field('Susu').props.readOnly);
  change(
    find((e) => e.props.placeholder === 'Contoh: 500'),
    '0.125',
  );
  await submit();
  assert.equal(submitted[0].url, '/ingredients/restock');
  assert.equal(submitted[0].body.ingredient_id, 7);
  assert.equal(submitted[0].body.amount, 0.125);
  assert.equal(submitted[0].body.unit, 'ml');
});
await check('portion count can be set to zero', async () => {
  await click('Stok gudang');
  await click('Atur kapasitas');
  change(
    find((e) => e.type === 'select' && label(e).includes('Pilih menu makanan')),
    '3',
  );
  change(field('100'), '0');
  await submit();
  assert.equal(submitted[0].url, '/products/3/restock');
  assert.equal(submitted[0].body.qty, 0);
  assert.equal(submitted[0].body.mode, 'set');
});
await check(
  'unsaved settings survive a promo reload and saved settings appear on the next load',
  async () => {
    await click('Pengaturan toko');
    setField('Demo Baru');
    await click('Promo toko');
    await click('Aktifkan');
    await flush();
    await click('Pengaturan toko');
    assert.ok(field('Demo Baru'));
    await submit();
    assert.equal(submitted.at(-1).url, '/settings');
    assert.equal(responses['/settings'].store_name, 'Demo Baru');
    await reset();
    await click('Pengaturan toko');
    assert.ok(field('Demo Baru'));
  },
);
await check('settings unavailable prevents saving defaults', async () => {
  responses['/settings'] = null;
  await reset();
  await click('Pengaturan toko');
  assert.ok(button('Simpan pengaturan').props.disabled);
  assert.ok(field('Versi Kopi').props.disabled);
  responses['/settings'] = seed['/settings'];
  await click('Coba lagi');
  assert.ok(field('Demo Toko'));
  assert.ok(!button('Simpan pengaturan').props.disabled);
});
await check('account edit keeps the selected user and role', async () => {
  await click('Kelola akun');
  await click('Ubah');
  change(field('Demo'), 'Demo Baru');
  await submit();
  assert.equal(submitted[0].url, '/users/4');
  assert.equal(submitted[0].body.name, 'Demo Baru');
  assert.equal(submitted[0].body.role, 'kasir');
});
await check('menu reload does not write over a recent sale if editor is open', async () => {
  responses['/orders'] = null;
  await reset();
  await click('Kelola menu');
  await click('Pastry');
  await click('Ubah');
  change(field('Roti Kopi'), 'Roti Susu');
  responses['/admin/products'][1].stock_m = 95;
  responses['/admin/products'][1].stock = 95;
  responses['/orders'] = seed['/orders'];
  await click('Coba lagi');
  await flush();
  await submit();
  assert.ok(!('stock' in submitted[0].body));
});
