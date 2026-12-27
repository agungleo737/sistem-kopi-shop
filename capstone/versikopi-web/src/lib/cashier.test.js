import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateCheckout, cartAdditionLimit, cartQuantityLimits, receiptCharges, refreshCartItems, validCashPayment } from './cashier.js';

const cart = [{ unit_price: 20000, qty: 2 }];
const settings = { tax_percent: '10', service_percent: '5' };
const promo = { code: 'HEMAT', active: 1, type: 'percent', value: 25, min_subtotal: '40000', max_discount: '5000' };

test('a cart below the minimum no longer submits its old promo', () => {
  const bill = calculateCheckout([{ unit_price: 20000, qty: 1 }], settings, promo);
  assert.equal(bill.appliedPromo, null);
  assert.equal(bill.discount, 0);
  assert.equal(bill.total, 23000);
});

test('turning a promo off removes it from the amount due and the order', () => {
  for (const active of [false, 0, '0']) {
    const bill = calculateCheckout(cart, settings, { ...promo, active });
    assert.equal(bill.appliedPromo, null);
    assert.equal(bill.discount, 0);
    assert.equal(bill.total, 46000);
  }
});

test('service, tax and discount on a receipt add up to the amount due', () => {
  const bill = calculateCheckout(cart, settings, promo);
  assert.equal(bill.appliedPromo.code, 'HEMAT');
  assert.equal(bill.total, 40250);
  assert.deepEqual(receiptCharges(bill), [['Subtotal', 40000], ['Diskon', -5000], ['Pajak', 3500], ['Layanan', 1750]]);
  assert.deepEqual(receiptCharges({ subtotal: '15000', service: '750', tax: '0' }), [['Subtotal', 15000], ['Layanan', 750]]);
});

test('fixed discounts cannot exceed the subtotal or leave fees on a free sale', () => {
  const bill = calculateCheckout(cart, settings, { ...promo, type: 'fixed', value: 60000 });
  assert.equal(bill.discount, 40000);
  assert.equal(bill.total, 0);
  assert.deepEqual(receiptCharges(bill), [['Subtotal', 40000], ['Diskon', -40000]]);
});

test('decimal tax rates round half a rupiah up, consistent with order processing', () => {
  const bill = calculateCheckout([{ unit_price: 25000, qty: 1 }], { tax_percent: '0.29' });
  assert.equal(bill.tax, 73);
  assert.equal(bill.total, 25073);
});

test('cash must cover the total in whole rupiah within the accepted order limit', () => {
  for (const amount of ['22999', '23000.1', '100000001', Infinity, 'x']) {
    assert.equal(validCashPayment(amount, 23000), false);
  }
  assert.equal(validCashPayment('23000', 23000), true);
  assert.equal(validCashPayment('100000000', 23000), true);
  assert.equal(validCashPayment('', 0), true);
});

test('a refreshed menu updates each price by size and preserves missing rows for removal', () => {
  const menu = [{ id: 1, name: 'Kopi', item_type: 'satuan', price_m: '20000', price_l: '24000' }];
  const medium = { id: 1, size: 'M', item_type: 'satuan', qty: 1, note: 'Hangat', unit_price: 16000 };
  const missing = { ...medium, id: 2 };
  const updated = refreshCartItems([medium, { ...medium, size: 'L' }, missing], menu);
  assert.equal(updated[0].unit_price, 20000);
  assert.equal(updated[0].note, 'Hangat');
  assert.equal(updated[1].unit_price, 24000);
  assert.deepEqual(updated[2], missing);
  assert.equal(medium.unit_price, 16000);
});

test('cart quantity limits release only their own reservation and lock removed or converted products', () => {
  const menu = [{ id: 1, item_type: 'satuan', stock: 8 }, { id: 2, item_type: 'perporsi', stock: 9 }];
  const line = { id: 1, item_type: 'satuan', size: 'L', qty: 3, cartItemId: 'a' };
  const items = [line, { ...line, cartItemId: 'b', qty: 2 }, { ...line, cartItemId: 'c', id: 2 }, { ...line, cartItemId: 'd', id: 3 }];
  const limits = cartQuantityLimits(items, menu, []);
  assert.deepEqual([...limits.values()], [6, 5, 0, 0]);
});

test('at 100 order lines an existing variant may still be increased up to 500', () => {
  const items = Array.from({ length: 100 }, (_, id) => ({ cartItemId: String(id), qty: 498 }));
  assert.equal(cartAdditionLimit(items, '100', 20), 0);
  assert.equal(cartAdditionLimit(items, '99', 20), 2);
  assert.equal(cartAdditionLimit(items, '99', 1), 1);
  assert.equal(cartAdditionLimit(items.slice(1), '100', 800), 500);
});
