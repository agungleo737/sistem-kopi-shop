export async function fetchOrders(api) {
  const orders = [];
  let before;
  do {
    const { data } = await api.get('/orders', { params: { before_id: before } });
    if (!Array.isArray(data?.orders)) throw new Error('Riwayat transaksi tidak lengkap.');
    orders.push(...data.orders);
    const next = data.next_before_id;
    if (next != null && (!Number.isInteger(next) || next <= 0 || next >= before)) {
      throw new Error('Halaman riwayat transaksi tidak valid.');
    }
    before = next;
  } while (before != null);
  return orders;
}

export function paymentLabel(method) {
  if (method === 'cash') return 'Tunai';
  if (method === 'qris') return 'QRIS';
  return method || 'Belum tercatat';
}
