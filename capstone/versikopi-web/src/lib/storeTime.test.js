import test from 'node:test';
import assert from 'node:assert/strict';
import { formatStoreTime, storeDate, orderPeriod } from './storeTime.js';
import { fetchOrders } from './orders.js';

test('WIB uses UTC database values and preserves explicit offsets', () => {
  assert.equal(storeDate('2026-12-31 16:59:59'), '2026-12-31');
  assert.equal(storeDate('2026-12-31 17:00:00'), '2027-01-01');
  assert.equal(storeDate('2027-01-01T00:05:00+08:00'), '2026-12-31');
  assert.equal(formatStoreTime('2026-12-31 17:00:00'), formatStoreTime('2027-01-01T00:00:00+07:00'));
  assert.equal(formatStoreTime(null), '-');
});

test('order periods start and end at local midnight across month and year changes', () => {
  const matches = (period, from, to) => orderPeriod(period, from, to, new Date('2026-12-31T18:00:00Z'));
  const yesterday = { created_at: '2026-12-31 16:59:59' };
  const today = { created_at: '2026-12-31 17:00:00' };
  assert.equal(matches('today')(today), true);
  assert.equal(matches('month')(yesterday), false);
  assert.equal(matches('month')(today), true);
  assert.equal(matches('7d')({ created_at: '2026-12-25 17:00:00' }), true);
  assert.equal(matches('7d')({ created_at: '2026-12-25 16:59:59' }), false);
  assert.equal(matches('7d')({ created_at: '2027-01-01 17:00:00' }), false);
  assert.equal(matches('custom', '2026-12-31', '2026-12-31')(yesterday), true);
  assert.equal(matches('custom', '', '2026-12-31')(today), false);
  assert.equal(matches('custom', '2027-01-01', '')(yesterday), false);
  assert.equal(matches('today')({ created_at: null }), false);
  assert.equal(matches('all')({ created_at: null }), true);
});

test('order history follows the cursor without shifting rows between pages', async () => {
  const calls = [];
  const api = { get: async (path, { params }) => {
    assert.equal(path, '/orders');
    calls.push(params.before_id);
    return { data: params.before_id === 2
      ? { orders: [{ id: 1 }], next_before_id: null }
      : { orders: [{ id: 3 }, { id: 2 }], next_before_id: 2 } };
  } };
  assert.deepEqual(await fetchOrders(api), [{ id: 3 }, { id: 2 }, { id: 1 }]);
  assert.deepEqual(calls, [undefined, 2]);
});

test('an incomplete page must not be displayed as an empty or complete sales report', async () => {
  await assert.rejects(fetchOrders({ get: async () => ({ data: {} }) }));
  await assert.rejects(fetchOrders({ get: async () => ({ data: { orders: [{ id: 2 }], next_before_id: 2 } }) }));
});
