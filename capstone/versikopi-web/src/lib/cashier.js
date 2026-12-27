import { calculateInventory } from './inventory.js';

export function refreshCartItems(cart, products) {
  return cart.map((item) => {
    const product = products.find((row) => row.id === item.id);
    if (!product || product.item_type !== item.item_type) return item;
    return {
      ...item,
      name: product.name,
      category: product.category,
      bundle_items: product.bundle_items || [],
      unit_price: Number(item.size === 'L' ? product.price_l : product.price_m),
    };
  });
}

export function cartQuantityLimits(cart, products, ingredients) {
  return new Map(cart.map((item) => {
    const others = cart.filter((row) => row.cartItemId !== item.cartItemId);
    const { liveProducts } = calculateInventory(products, ingredients, others);
    const product = liveProducts.find((row) => row.id === item.id && row.item_type === item.item_type);
    const limit = item.size === 'L' ? product?.stock_l : product?.stock_m;
    return [item.cartItemId, Math.min(500, limit ?? 0)];
  }));
}

export function cartAdditionLimit(cart, cartItemId, available) {
  const existing = cart.find((item) => item.cartItemId === cartItemId);
  if (!existing && cart.length >= 100) return 0;
  return Math.min(available, 500 - (existing?.qty || 0));
}

function percentageCharge(subtotal, percent) {
  const amount = subtotal * percent / 100;
  // PHP rounds half-rupiah charges up even when a decimal rate loses a bit of precision.
  return Math.round(amount + amount * Number.EPSILON);
}

export function calculateCheckout(cart, settings, promo) {
  const subtotal = cart.reduce((acc, item) => acc + item.unit_price * item.qty, 0);
  const appliedPromo = cart.length && Number(promo?.active) === 1 && subtotal >= Number(promo.min_subtotal || 0)
    ? promo : null;

  let discount = 0;
  if (appliedPromo) {
    if (appliedPromo.type === 'percent') {
      discount = Math.round((subtotal * Number(appliedPromo.value)) / 100);
      if (Number(appliedPromo.max_discount) > 0 && discount > Number(appliedPromo.max_discount)) {
        discount = Number(appliedPromo.max_discount);
      }
    } else {
      discount = Number(appliedPromo.value);
    }
    discount = Math.min(discount, subtotal);
  }

  const taxPercent = Number(settings.tax_percent || 0);
  const servicePercent = Number(settings.service_percent || 0);
  const taxable = Math.max(0, subtotal - discount);
  const tax = percentageCharge(taxable, taxPercent);
  const service = percentageCharge(taxable, servicePercent);
  const total = Math.max(0, taxable + tax + service);
  return { subtotal, appliedPromo, discount, taxPercent, servicePercent, tax, service, total };
}

export function validCashPayment(cashReceived, total) {
  const cash = Number(cashReceived);
  return Number.isInteger(cash) && cash >= total && cash <= 100000000;
}

export function receiptCharges(order) {
  return [
    ['Subtotal', Number(order.subtotal)],
    ['Diskon', -Number(order.discount)],
    ['Pajak', Number(order.tax)],
    ['Layanan', Number(order.service)],
  ].filter(([, amount]) => amount);
}
