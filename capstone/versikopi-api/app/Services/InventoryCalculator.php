<?php

namespace App\Services;

use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

class InventoryCalculator
{
    // hitung stok bahan bersama
    public function enrich(Collection $products): Collection
    {

        $recipesByProdId = DB::table('recipes')->get()->keyBy('product_id');
        $ingredientsMap = DB::table('ingredients_stock')->get()->keyBy(function ($item) {
            return mb_strtolower(trim($item->name));
        });

        // hitung porsi dari kebutuhan bahan
        $calcFromIngredientNeeds = function (array $needsMap, string $size, int $fallbackStock, int $fallbackMaxStock) use ($ingredientsMap): array {
            $fallback = [
                'stock' => max(0, $fallbackStock),
                'max_stock' => max(1, $fallbackStock, $fallbackMaxStock),
                'stock_percent' => (int) round(max(0, $fallbackStock) / max(1, $fallbackStock, $fallbackMaxStock) * 100),
                'limiting_reason' => null,
            ];
            if (empty($needsMap)) {
                return $fallback;
            }

            $minPortions = null;
            $maxPortionsForLimiting = null;
            $minPercent = null;
            $limitingName = null;

            foreach ($needsMap as $key => $info) {
                $need = (float) ($size === 'L' ? ($info['need_l'] ?? $info['need'] ?? 0) : ($info['need'] ?? 0));
                if ($need <= 0) {
                    continue;
                }
                if (! isset($ingredientsMap[$key])) {
                    return [
                        'stock' => 0,
                        'max_stock' => 1,
                        'stock_percent' => 0,
                        'limiting_reason' => "{$info['label']} tidak tersedia di gudang",
                    ];
                }
                $stockRow = $ingredientsMap[$key];
                $curAmt = max(0.0, (float) $stockRow->current_stock);
                $maxAmt = max($curAmt, (float) $stockRow->max_stock, $need);

                // Hitung dalam seperseribu satuan agar 0,3 / 0,1 tetap tiga porsi.
                $needUnits = (int) round($need * 1000);
                $possiblePortions = intdiv((int) round($curAmt * 1000), $needUnits);
                $maxPossiblePortions = max(1, intdiv((int) round($maxAmt * 1000), $needUnits));
                $ingPct = $maxAmt > 0 ? round(($curAmt / $maxAmt) * 100, 1) : 100.0;

                if ($minPortions === null || $possiblePortions < $minPortions) {
                    $minPortions = $possiblePortions;
                    $maxPortionsForLimiting = $maxPossiblePortions;
                    $limitingName = "{$stockRow->name} (sisa ".round($curAmt, 3)." {$stockRow->unit})";
                }
                if ($minPercent === null || $ingPct < $minPercent) {
                    $minPercent = $ingPct;
                }
            }

            if ($minPortions === null) {
                return $fallback;
            }

            return [
                'stock' => $minPortions,
                'max_stock' => $maxPortionsForLimiting ?? max(20, $minPortions),
                'stock_percent' => (int) round($minPercent ?? 100),
                'limiting_reason' => $limitingName,
            ];
        };

        $productsById = $products->keyBy('id');

        return collect($products)->map(function ($prod) use ($productsById, $recipesByProdId, $ingredientsMap, $calcFromIngredientNeeds) {
            $itemType = $prod->item_type ?? 'satuan';
            if ($itemType !== 'paketan' && $this->isPerPiece($prod)) {
                $itemType = 'perporsi';
            }
            $bundleItems = $itemType === 'paketan' ? json_decode($prod->bundle_items ?? '[]', true) : [];
            $bundleItems = is_array($bundleItems) ? $bundleItems : [];
            $components = $itemType === 'paketan' ? $bundleItems : [['product_id' => $prod->id, 'qty' => 1]];
            $needsMap = [];
            $portionItems = [];
            $missingSize = [];

            $bundleUnavailable = $itemType === 'paketan' && $components === [];
            foreach ($components as $index => $item) {
                $id = (int) ($item['product_id'] ?? 0);
                $qty = max(1, (int) ($item['qty'] ?? 1));
                $component = $productsById->get($id);
                if (! $component || $component->item_type === 'paketan') {
                    $bundleUnavailable = true;

                    continue;
                }
                if ($itemType === 'paketan') {
                    $bundleItems[$index]['name'] = $component->name;
                    $bundleUnavailable = $bundleUnavailable || ! $component->active;
                }
                if ($this->isPerPiece($component) || ! isset($recipesByProdId[$id])) {
                    if ($itemType === 'paketan') {
                        $portionItems[$id] = [
                            'product_id' => $id,
                            'qty' => ($portionItems[$id]['qty'] ?? 0) + $qty,
                        ];
                    }

                    continue;
                }

                $ingredients = json_decode($recipesByProdId[$id]->ingredients, true);
                $hasMedium = $hasLarge = false;
                foreach (is_array($ingredients) ? $ingredients : [] as $ingredient) {
                    $name = trim($ingredient['name'] ?? '');
                    $key = mb_strtolower($name);
                    $medium = max(0, round((float) ($ingredient['amount_m'] ?? 0), 3));
                    $large = max(0, round((float) ($ingredient['amount_l'] ?? $medium), 3));
                    if ($key === '' || ($medium <= 0 && $large <= 0)) {
                        continue;
                    }
                    $hasMedium = $hasMedium || $medium > 0;
                    $hasLarge = $hasLarge || $large > 0;
                    $needsMap[$key] = [
                        'need' => round(($needsMap[$key]['need'] ?? 0) + $medium * $qty, 3),
                        'need_l' => round(($needsMap[$key]['need_l'] ?? 0) + $large * $qty, 3),
                        'label' => $name,
                        'unit' => $ingredient['unit'] ?? 'ml',
                    ];
                }
                // Setiap minuman dalam paket harus punya takaran untuk ukuran yang dijual.
                if (! $hasMedium) {
                    $missingSize['M'] = $component->name;
                }
                if (! $hasLarge) {
                    $missingSize['L'] = $component->name;
                }
            }

            $recipeSummary = [];
            foreach ($needsMap as $key => $info) {
                $recipeSummary[] = [
                    'ingredient_id' => $ingredientsMap[$key]->id ?? null,
                    'name' => $info['label'],
                    'amount_m' => $info['need'],
                    'amount_l' => $info['need_l'],
                    'unit' => $info['unit'],
                ];
            }

            $fallbackStock = (int) ($prod->stock ?? 0);
            $fallbackMaxStock = (int) ($prod->max_stock ?? $fallbackStock);
            $calc = $calcFromIngredientNeeds($needsMap, 'M', $fallbackStock, $fallbackMaxStock);
            $calcL = $calcFromIngredientNeeds($needsMap, 'L', $fallbackStock, $fallbackMaxStock);
            if ($portionItems !== []) {
                if ($needsMap === []) {
                    $calc['stock'] = $calcL['stock'] = PHP_INT_MAX;
                    $calc['stock_percent'] = $calcL['stock_percent'] = 100;
                }
                foreach ($portionItems as $portionItem) {
                    $component = $productsById->get($portionItem['product_id']);
                    $count = max(0, (int) $component->stock);
                    $capacity = max(1, $count, (int) ($component->max_stock ?? $count));
                    $available = (int) floor($count / $portionItem['qty']);
                    $maximum = max(1, (int) floor($capacity / $portionItem['qty']));
                    foreach (['M', 'L'] as $size) {
                        $current = $size === 'M' ? $calc : $calcL;
                        if ($available < $current['stock']) {
                            $current['stock'] = $available;
                            $current['max_stock'] = $maximum;
                            $current['limiting_reason'] = "{$component->name} (sisa {$count} pcs)";
                        }
                        $current['stock_percent'] = min($current['stock_percent'], (int) round($count / $capacity * 100));
                        if ($size === 'M') {
                            $calc = $current;
                        } else {
                            $calcL = $current;
                        }
                    }
                }
            }
            foreach ($missingSize as $size => $name) {
                $locked = [
                    'stock' => 0, 'max_stock' => 1, 'stock_percent' => 0,
                    'limiting_reason' => "{$name} belum memiliki takaran ukuran {$size}",
                ];
                if ($size === 'M') {
                    $calc = $locked;
                } else {
                    $calcL = $locked;
                }
            }
            if ($bundleUnavailable) {
                $calc = $calcL = [
                    'stock' => 0, 'max_stock' => 1, 'stock_percent' => 0,
                    'limiting_reason' => 'komponen paket tidak tersedia atau nonaktif',
                ];
            }
            $effectiveStock = (int) $calc['stock'];
            $availableSize = $itemType !== 'paketan' && $effectiveStock < 1 && $calcL['stock'] > 0 ? $calcL : $calc;
            $maxStock = (int) $availableSize['max_stock'];
            $stockPercent = (int) $availableSize['stock_percent'];
            $limitingReason = $availableSize['limiting_reason'];

            // batas kunci stok
            $isLocked = $effectiveStock < 1 && ($itemType === 'paketan' || (int) $calcL['stock'] < 1);

            // batas peringatan stok
            $isWarning = ! $isLocked && $stockPercent <= 20;

            $prodObj = (array) $prod;
            $prodObj['item_type'] = $itemType;
            $prodObj['bundle_items'] = $bundleItems;
            $prodObj['recipe_summary'] = $recipeSummary;
            $prodObj['portion_items'] = array_values($portionItems);
            if ($itemType === 'perporsi') {
                $prodObj['price_l'] = (int) $prod->price_m;
            }
            $prodObj['stock'] = $effectiveStock;
            $prodObj['stock_m'] = $effectiveStock;
            $prodObj['stock_l'] = (int) $calcL['stock'];
            $prodObj['is_locked_m'] = $effectiveStock < 1;
            $prodObj['is_locked_l'] = (int) $calcL['stock'] < 1;
            $prodObj['raw_stock'] = $effectiveStock;
            $prodObj['max_stock'] = $maxStock;
            $prodObj['stock_percent'] = $stockPercent;
            $prodObj['is_locked'] = $isLocked;
            $prodObj['is_warning'] = $isWarning;
            $prodObj['limiting_reason'] = $limitingReason ? "Bahan {$limitingReason}" : null;

            return $prodObj;
        })->values();
    }

    private function isPerPiece(object $product): bool
    {
        return ($product->item_type ?? '') === 'perporsi'
            || in_array(mb_strtolower(trim((string) ($product->category ?? ''))), ['snack', 'pastry', 'makanan', 'food'], true);
    }
}
