import assert from 'node:assert/strict';
import {
  loadPage,
  reset as resetPage,
  classes,
  render,
  tree,
  nodes,
  label,
  find,
  byClass,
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
const rotiDrink = { ...drink, id: 2, name: 'Es Roti Susu', category: 'Non-Coffee' };
const pastry = { ...drink, id: 3, name: 'Roti Kopi', category: 'Pastry', item_type: 'perporsi' };
const bundle = {
  ...drink,
  id: 4,
  name: 'Paket A',
  category: 'Bundling',
  item_type: 'paketan',
  bundle_items: [{ product_id: 3, name: 'Roti Kopi', qty: 1 }],
  portion_items: [{ product_id: 3, qty: 1 }],
};
const menu = {
  ...drink,
  id: 5,
  name: 'Cokelat',
  category: 'Non-Coffee',
  recipe_summary: [{ name: 'Susu', amount_m: 150, amount_l: 100, unit: 'ml' }],
};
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
const responses = {
  '/products': [drink, rotiDrink, pastry, bundle, menu],
  '/ingredients': {
    ingredients: [
      { name: 'Susu', unit: 'ml', current_stock: 100, max_stock: 500 },
      { name: 'Syrup', current_stock: 0, max_stock: 300, unit: 'ml' },
    ],
  },
  '/recipes': { recipes: [] },
  '/promos?all=1': [promo],
  '/settings': { tax_percent: 10, service_percent: 5, qris_merchant: 'Demo' },
  '/orders': { orders: [order] },
};
let submitted = [];
globalThis.fixtureApi = {
  get: async (path) => ({ data: structuredClone(responses[path]) }),
  post: async (url, body) => {
    assert.equal(url, '/orders');
    submitted.push(body);
    return { data: { success: true, order_code: 'ORDER', order_id: 2 } };
  },
};
await loadPage('Kasir');
const reset = async () => {
  submitted = [];
  await resetPage();
};
const add = async (quantity = 1, name = 'Kopi') => {
  await click(find((el) => el.type === 'article' && label(el).includes(name)));
  const qty = find((el) => el.props.label === 'Jumlah pesanan');
  qty.props.onCommit(quantity);
  render();
  await click('Tambah ke pesanan');
};
const apply = async () => {
  change(
    find((el) => el.props.placeholder === 'Kode promo'),
    'HEMAT',
  );
  await click('Terapkan');
};
const check = async (title, test) => {
  try {
    await reset();
    await test();
    console.log(title);
  } catch (e) {
    console.error(title, e.message.slice(0, 280));
    process.exitCode = 1;
  }
};
await check('cashier releases promo after lowering subtotal', async () => {
  await add(2);
  await apply();
  await click('Kurangi jumlah Kopi M');
  await click('Lanjut pembayaran');
  await click('Uang pas');
  await click('Konfirmasi pembayaran');
  assert.equal(submitted[0].promo_code, null);
  assert.equal(submitted[0].cash_received, 23000);
});
await check('new cart after removing final line does not inherit promo', async () => {
  await add(2);
  await apply();
  await click('Kurangi jumlah Kopi M');
  await click('Kurangi jumlah Kopi M');
  await add(2);
  assert.ok(!label(byClass('cart-summary')).includes('HEMAT'));
});
await check('paid receipt includes service', async () => {
  await add();
  await click('Lanjut pembayaran');
  await click('Uang pas');
  await click('Konfirmasi pembayaran');
  assert.match(label(byClass('receipt')), /LayananRp 1\.000/);
});
await check('void status is present in receipt and history', async () => {
  await click('Riwayat pesanan');
  assert.match(label(byClass('order-card')), /dibatalkan/i);
  await click('Lihat struk');
  assert.match(label(byClass('receipt')), /dibatalkan/i);
});
await check('print only displays receipt', async () => {
  await click('Riwayat pesanan');
  await click('Lihat struk');
  assert.ok(classes.has('printing'));
  assert.ok(!nodes(byClass('app')).includes(byClass('receipt')));
  await click('Tutup');
  assert.equal(classes.has('printing'), false);
});
await check('QRIS requests manual confirmation without a fake payment payload', async () => {
  await add();
  await click('Lanjut pembayaran');
  await click('QRIS');
  assert.ok(!nodes(byClass('qris-box')).some((el) => el.type === 'img'));
  assert.match(label(byClass('qris-box')), /QRIS resmi toko/i);
});
await check('drink menu size is independent of keywords in item name', async () => {
  await click(find((el) => el.type === 'article' && label(el).includes('Es Roti Susu')));
  assert.equal(nodes().filter((el) => el.props.className?.includes('size-option')).length, 2);
});
await check('all pastry bundle has no sugar option', async () => {
  await click('Menu paketan');
  await click(byClass('pos-card'));
  assert.ok(!nodes().some((el) => el.props.className === 'sugar-grid'));
});
await check('menu search finds ingredient', async () => {
  change(
    find((el) => el.props.placeholder?.includes('Cari kopi')),
    'susu',
  );
  assert.ok(nodes().some((el) => el.type === 'article' && label(el).includes('Cokelat')));
});
await check('when only L is available menu displays L price', async () => {
  const card = find((el) => el.type === 'article' && label(el).includes('Cokelat'));
  assert.match(label(card), /22\.000/);
});
await check('cashiers cannot commit fractional cash amounts', async () => {
  await add();
  await click('Lanjut pembayaran');
  change(
    find((el) => el.props.placeholder === 'Masukkan nominal uang pelanggan'),
    '24000.8',
  );
  assert.equal(button('Konfirmasi pembayaran').props.disabled, true);
});
await check('cart line prices include both sugar choice and current size', async () => {
  await add(1);
  await add(2);
  assert.match(label(byClass('cart-summary')), /69\.000/);
});

await check('history uses the store timezone', async () => {
  await click('Riwayat pesanan');
  assert.match(label(byClass('order-card')), /01\/01\/27, 00.00.00 WIB/);
});
await check('checkout heading shows amount due', async () => {
  await add(1);
  await click('Lanjut pembayaran');
  assert.match(label(byClass('modal-head')), /23\.000/);
});
await check('submitting sale cannot dismiss checkout or change payment method', async () => {
  await add();
  await click('Lanjut pembayaran');
  await click('Uang pas');
  const pending = button('Konfirmasi pembayaran').props.onClick();
  render();
  const disabled = [button('Batal'), button('QRIS'), byClass('modal-close')].every((el) => el.props.disabled);
  await pending;
  assert.ok(disabled);
});
await check('empty cart resets previous payment amount', async () => {
  await add();
  await click('Lanjut pembayaran');
  await click('Uang pas');
  await click('Batal');
  await click('Kurangi jumlah Kopi M');
  await add();
  await click('Lanjut pembayaran');
  assert.equal(button('Konfirmasi pembayaran').props.disabled, true);
});
await check('ingredient drawer provides details when only an ingredient triggers warning', async () => {
  await click('Lihat rincian bahan');
  assert.match(label(byClass('pos-alert-drawer')), /Syrup/);
});
await check('history keeps records on failure independent of checkout', async () => {
  const get = globalThis.fixtureApi.get;
  globalThis.fixtureApi.get = async (path) => {
    if (path === '/orders') throw new Error('no history');
    return get(path);
  };
  try {
    await add();
    await click('Lanjut pembayaran');
    await click('Uang pas');
    await click('Konfirmasi pembayaran');
    await new Promise((r) => setImmediate(r));
    render();
    await click('Tutup');
    await click('Riwayat pesanan');
    assert.ok(label(tree).includes('TEST'));
  } finally {
    globalThis.fixtureApi.get = get;
  }
});

await check('cashier sees a retry message when tax settings fail to load', async () => {
  const original = responses['/settings'];
  responses['/settings'] = null;
  try {
    await reset();
    assert.match(label(tree), /pengaturan toko/i);
    await add();
    assert.equal(button('Lanjut pembayaran').props.disabled, true);
    responses['/settings'] = original;
    await click('Coba lagi');
    await new Promise((r) => setImmediate(r));
    render();
    assert.equal(Boolean(button('Lanjut pembayaran').props.disabled), false);
  } finally {
    responses['/settings'] = original;
  }
});
await check('stock reload prevents checkout of an item that disappeared', async () => {
  const products = responses['/products'];
  try {
    await add();
    globalThis.fixtureApi.put = async () => ({ data: {} });
    responses['/products'] = products.slice(1);
    await click('Promo toko');
    await click('Nonaktifkan');
    await new Promise((r) => setImmediate(r));
    render();
    await click('Menu kasir');
    assert.equal(button('Lanjut pembayaran').props.disabled, true);
    await click('Kurangi jumlah Kopi M');
    assert.ok(label(byClass('cart-panel')).includes('Belum ada pesanan'));
  } finally {
    responses['/products'] = products;
    delete globalThis.fixtureApi.put;
  }
});
await check('price change is visible before payment after reloading the menu', async () => {
  const products = responses['/products'];
  try {
    await add();
    globalThis.fixtureApi.put = async () => ({ data: {} });
    responses['/products'] = [{ ...drink, price_m: 25000 }, ...products.slice(1)];
    await click('Promo toko');
    await click('Nonaktifkan');
    await new Promise((r) => setImmediate(r));
    render();
    await click('Menu kasir');
    assert.match(label(byClass('cart-summary')), /28\.750/);
  } finally {
    responses['/products'] = products;
    delete globalThis.fixtureApi.put;
  }
});

await check('inactive promos remain manageable and cannot be redeemed until enabled', async () => {
  const promos = responses['/promos?all=1'];
  try {
    responses['/promos?all=1'] = [{ ...promo, active: '0' }];
    globalThis.fixtureApi.put = async (path, body) => {
      assert.equal(path, '/promos/1');
      assert.equal(body.active, true);
      responses['/promos?all=1'] = [{ ...promo, active: 1 }];
      return { data: {} };
    };
    await reset();
    await add(2);
    await apply();
    assert.match(label(byClass('cart-summary')), /nonaktif/);
    await click('Promo toko');
    await click('Aktifkan');
    await new Promise((r) => setImmediate(r));
    render();
    await click('Pakai promo');
    assert.match(label(byClass('cart-summary')), /41\.400/);
    await click('Lanjut pembayaran');
    await click('Uang pas');
    await click('Konfirmasi pembayaran');
    assert.equal(submitted[0].promo_code, 'HEMAT');
  } finally {
    responses['/promos?all=1'] = promos;
    delete globalThis.fixtureApi.put;
  }
});

await check(
  'a changed price requires confirmation with a new total and paid receipt uses server time',
  async () => {
    const post = globalThis.fixtureApi.post,
      products = responses['/products'];
    try {
      await add();
      await click('Lanjut pembayaran');
      await click('Uang pas');
      globalThis.fixtureApi.post = async (_, body) => {
        submitted.push(body);
        responses['/products'] = [{ ...drink, price_m: 25000 }, ...products.slice(1)];
        throw { response: { status: 422, data: { errors: { expected_total: ['Total tagihan berubah.'] } } } };
      };
      await click('Konfirmasi pembayaran');
      await new Promise((r) => setImmediate(r));
      render();
      assert.equal(submitted[0].expected_total, 23000);
      assert.match(label(tree), /Total tagihan berubah/);
      assert.match(label(byClass('modal-head')), /28[.]750/);
      assert.ok(button('Konfirmasi pembayaran').props.disabled);
      globalThis.fixtureApi.post = async (_, body) => {
        submitted.push(body);
        return { data: { success: true, order_code: 'BARU', created_at: '2026-12-31 17:00:00' } };
      };
      await click('Uang pas');
      await click('Konfirmasi pembayaran');
      assert.equal(submitted.length, 2);
      assert.equal(submitted[1].expected_total, 28750);
      assert.equal(submitted[1].cash_received, 28750);
      assert.match(label(byClass('receipt')), /01\/01\/27, 00.00.00 WIB/);
    } finally {
      globalThis.fixtureApi.post = post;
      responses['/products'] = products;
    }
  },
);
