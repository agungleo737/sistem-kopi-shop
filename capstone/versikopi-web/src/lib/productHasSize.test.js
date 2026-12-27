import assert from 'node:assert/strict';
import test from 'node:test';
import { menuOffer, productHasSize, productHasSugar } from './productHasSize.js';

const cases = [
  { name: 'Per Porsi non-food tidak memiliki ukuran', product: { item_type: 'perporsi', category: 'Coffee' }, isFood: false, expected: false },
  {
    name: 'Coffee dengan harga M/L sama tetap menawarkan kedua ukuran',
    product: { category: 'Coffee', item_type: 'satuan', price_m: 18000, price_l: 18000 },
    isFood: false,
    expected: true,
  },
  {
    name: 'harga M/L sama berupa string dari API tetap menawarkan ukuran',
    product: { category: 'Coffee', item_type: 'satuan', price_m: '18000.00', price_l: '18000.00' },
    isFood: false,
    expected: true,
  },
  {
    name: 'minuman dengan harga M/L berbeda tetap menawarkan ukuran',
    product: { category: 'Non Coffee', item_type: 'satuan', price_m: 18000, price_l: 22000 },
    isFood: false,
    expected: true,
  },
  {
    name: 'Food tetap tanpa ukuran meskipun harga berbeda',
    product: { category: 'Food', item_type: 'satuan', price_m: 18000, price_l: 22000 },
    isFood: true,
    expected: false,
  },
  {
    name: 'paketan minuman tetap tanpa ukuran meskipun harga berbeda',
    product: { category: 'Coffee', item_type: 'paketan', price_m: 18000, price_l: 22000 },
    isFood: false,
    expected: false,
  },
  {
    name: 'tanpa produk terpilih tidak menawarkan ukuran',
    product: null,
    isFood: false,
    expected: false,
  },
];

for (const { name, product, isFood, expected } of cases) {
  test(name, () => {
    assert.equal(productHasSize(product, isFood), expected);
  });
}

test('kasir memakai kategori dan jenis produk tanpa menebak dari nama menu', () => {
  assert.equal(productHasSize({ name: 'Roti Kopi', category: ' pastry ', item_type: 'satuan' }), false);
  assert.equal(productHasSize({ name: 'Es Roti Susu', category: 'Non-Coffee', item_type: 'satuan' }), true);
});

test('opsi gula pada paketan mengikuti isi paket termasuk minuman tanpa kata kopi', () => {
  const pastry = { id: 1, name: 'Roti Kopi', item_type: 'perporsi', category: 'Pastry' };
  const chocolate = { id: 2, name: 'Cokelat', item_type: 'satuan', category: 'Non-Coffee' };
  const pack = { item_type: 'paketan', bundle_items: [{ product_id: 1, name: 'Roti Kopi' }] };
  assert.equal(productHasSugar(pack, [pastry, chocolate]), false);
  pack.bundle_items.push({ product_id: '2', name: 'Cokelat' });
  assert.equal(productHasSugar(pack, [pastry, chocolate]), true);
});

test('kartu menu memakai harga L hanya saat M habis dan L dapat dibeli', () => {
  const drink = { item_type: 'satuan', category: 'Coffee', stock_m: 0, stock_l: 3, price_m: '18000', price_l: '21000' };
  assert.deepEqual(menuOffer(drink), { size: 'L', price: 21000 });
  assert.deepEqual(menuOffer({ ...drink, stock_m: 1 }), { size: 'M', price: 18000 });
  assert.deepEqual(menuOffer({ ...drink, item_type: 'paketan' }), { size: 'M', price: 18000 });
});
