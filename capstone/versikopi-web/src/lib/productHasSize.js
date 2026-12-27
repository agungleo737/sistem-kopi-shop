const isFoodCategory = (category) => ['snack', 'pastry', 'makanan', 'food'].includes((category || '').trim().toLowerCase());

export const productHasSize = (product, isFood = isFoodCategory(product?.category)) => Boolean(
  product &&
  !isFood &&
  product.item_type !== 'perporsi' &&
  product.item_type !== 'paketan'
);

export function productHasSugar(product, products) {
  if (product?.item_type !== 'paketan') return productHasSize(product);
  return (product.bundle_items || []).some((item) =>
    productHasSize(products.find((row) => Number(row.id) === Number(item.product_id)))
  );
}

export function menuOffer(product) {
  const large = productHasSize(product) && product.stock_m < 1 && product.stock_l > 0;
  return { size: large ? 'L' : 'M', price: Number(large ? product.price_l : product.price_m) };
}
