export const normalizeName = (name) => (name || '').trim().replace(/\s+/g, ' ').toLowerCase();
export const findDuplicateName = (rows, name, ownId = null) => rows.find((row) =>
  normalizeName(name) && normalizeName(row.name) === normalizeName(name) &&
  (ownId === null || String(row.id) !== String(ownId))
);
export function hasDuplicateNames(rows) {
  const names = rows.map((row) => normalizeName(row.name)).filter(Boolean);
  return new Set(names).size !== names.length;
}
export function apiErrorMessage(error, fallback) {
  const data = error.response?.data;
  const first = Object.values(data?.errors || {}).flat()[0];
  return first || data?.message || fallback;
}
const ingredientKey = normalizeName;
const nonNegative = (value) => Number.isFinite(Number(value)) ? Math.max(0, Number(value)) : 0;
const summaryFor = (product) => product?.item_type !== 'perporsi' && Array.isArray(product?.recipe_summary) ? product.recipe_summary : [];
const usesOwnStock = (product) => product.item_type !== 'paketan' && summaryFor(product).length === 0;
const asUnits = (amount) => Math.round(nonNegative(amount) * 1000);
const recipeUnits = (row, size) => asUnits(size === 'L' ? row.amount_l ?? row.amount_m : row.amount_m);
export const ingredientAmount = (row, size, qty = 1) => recipeUnits(row, size) * qty / 1000;
const percent = (stock, max) => max > 0 ? Math.min(100, Math.round(stock / max * 100)) : 0;
const stockForSize = (product, size) => Math.floor(nonNegative(
  size === 'L' && product.item_type !== 'perporsi' ? product.stock_l ?? product.stock : product.stock_m ?? product.stock
));

function portionNeeds(product) {
  const needs = new Map();
  if (product.item_type === 'paketan') {
    for (const row of product.portion_items || []) {
      const id = Number(row.product_id);
      needs.set(id, (needs.get(id) || 0) + nonNegative(row.qty));
    }
  }
  return needs;
}

// Match the warehouse precision by adding and subtracting integer thousandths.
function recipeNeeds(product, size) {
  const needs = new Map();
  for (const row of summaryFor(product)) {
    const need = recipeUnits(row, size);
    if (need > 0) {
      const key = ingredientKey(row.name);
      needs.set(key, (needs.get(key) || 0) + need);
    }
  }
  return needs;
}

function availability(product, size, ingredients, products) {
  if (usesOwnStock(product)) {
    const stock = stockForSize(product, size);
    return {
      stock,
      pct: percent(stock, product.max_stock),
      reason: product.item_type === 'perporsi' ? 'Stok per pcs' : product.limiting_reason,
    };
  }
  const needs = recipeNeeds(product, size);
  const portions = portionNeeds(product);
  if (needs.size === 0 && (summaryFor(product).length > 0 || portions.size === 0)) {
    return { stock: 0, pct: 0, reason: 'Takaran tidak tersedia' };
  }

  let stock = Infinity;
  let pct = 100;
  let reason;
  const limit = (capacity, percentage, label) => {
    if (capacity < stock) {
      stock = capacity;
      reason = label;
    }
    pct = Math.min(pct, percentage);
  };
  for (const [key, need] of needs) {
    const ingredient = ingredients.get(key);
    if (!ingredient) return { stock: 0, pct: 0, reason: `Bahan tidak tersedia: ${key}` };
    const current = nonNegative(ingredient.current_stock ?? ingredient.stock_amount);
    limit(Math.floor(asUnits(current) / need), percent(current, ingredient.max_stock ?? ingredient.max_amount),
      `${ingredient.name} (${current} ${ingredient.unit || ''})`);
  }
  for (const [id, qty] of portions) {
    const component = products.get(id);
    if (!component || !usesOwnStock(component) || Number(component.active ?? 1) !== 1 || qty <= 0) {
      return { stock: 0, pct: 0, reason: 'Komponen paket tidak tersedia' };
    }
    const current = stockForSize(component, 'M');
    limit(Math.floor(current / qty), percent(current, component.max_stock), `${component.name} (${current} pcs)`);
  }
  // Bundle summaries can hide a component with no recipe for this size.
  if (stock > 0 && (size === 'L' ? product.is_locked_l : product.is_locked_m)) {
    return { stock: 0, pct: 0, reason: product.limiting_reason || 'Takaran tidak tersedia' };
  }
  return { stock, pct, reason };
}

export function getOrderableForProduct(product, liveIngredients, size = 'M', products = null) {
  if (!product) return 0;
  const ingredients = new Map(liveIngredients.map((row) => [ingredientKey(row.name), row]));
  const components = new Map((products || []).map((row) => [Number(row.id), row]));
  return availability(product, size, ingredients, components).stock;
}

export function calculateInventory(products, ingredients, cart = []) {
  const ingMap = new Map(ingredients.map((ingredient) => {
    const current = nonNegative(ingredient.current_stock ?? ingredient.stock_amount);
    return [ingredientKey(ingredient.name), {
      ...ingredient,
      current_stock: current,
      max_stock: nonNegative(ingredient.max_stock ?? ingredient.max_amount ?? current),
    }];
  }));
  const remaining = new Map(products.map((product) => [Number(product.id), product]));
  const used = new Map();
  for (const item of cart) {
    const product = remaining.get(Number(item.id));
    if (!product) continue;
    const qty = nonNegative(item.qty);
    const id = Number(product.id);
    used.set(id, (used.get(id) || 0) + qty);
    for (const [componentId, count] of portionNeeds(product)) {
      used.set(componentId, (used.get(componentId) || 0) + count * qty);
    }
    for (const [key, need] of recipeNeeds(product, item.size)) {
      const ingredient = ingMap.get(key);
      if (ingredient) ingredient.current_stock = Math.max(0, asUnits(ingredient.current_stock) - need * qty) / 1000;
    }
  }
  const liveIngredients = [...ingMap.values()].map((ingredient) => {
    const pct = percent(ingredient.current_stock, ingredient.max_stock);
    return {
      ...ingredient,
      stock_amount: ingredient.current_stock,
      max_amount: ingredient.max_stock,
      stock_percent: pct,
      is_locked: ingredient.current_stock <= 0,
      is_warning: ingredient.current_stock > 0 && pct <= 20,
    };
  });
  for (const [id, qty] of used) {
    const product = remaining.get(id);
    if (!product || !usesOwnStock(product)) continue;
    remaining.set(id, {
      ...product,
      stock_m: Math.max(0, stockForSize(product, 'M') - qty),
      stock_l: Math.max(0, stockForSize(product, 'L') - qty),
    });
  }
  const liveProducts = [...remaining.values()].map((product) => {
    const medium = availability(product, 'M', ingMap, remaining);
    const large = availability(product, 'L', ingMap, remaining);
    const display = medium.stock < 1 && large.stock > 0 && product.item_type !== 'paketan' ? large : medium;
    const locked = medium.stock < 1 && (product.item_type === 'paketan' || large.stock < 1);
    return {
      ...product,
      ...(product.item_type === 'perporsi' ? { recipe_summary: [] } : {}),
      stock: medium.stock,
      raw_stock: medium.stock,
      stock_m: medium.stock,
      stock_l: large.stock,
      stock_percent: display.pct,
      is_locked_m: medium.stock < 1,
      is_locked_l: large.stock < 1,
      is_locked: locked,
      is_warning: !locked && display.pct <= 20,
      limiting_reason: display.reason,
    };
  });
  return { liveProducts, liveIngredients };
}

// Zero is returned only if nothing is available; callers disable/remove that
// row instead of ever committing an invalid positive-quantity order item.
export function normalizeQuantity(value, max) {
  const limit = Math.min(500, Math.floor(nonNegative(max)));
  if (limit < 1) return 0;
  const parsed = Number(value);
  return Math.min(limit, Math.max(1, Number.isFinite(parsed) ? Math.floor(parsed) : 1));
}
