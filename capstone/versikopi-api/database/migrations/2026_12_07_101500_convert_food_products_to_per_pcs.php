<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('products')) {
            return;
        }

        $foodIds = DB::table('products')
            ->where('item_type', '!=', 'paketan')
            ->whereIn(DB::raw('LOWER(category)'), ['snack', 'pastry', 'makanan', 'food'])
            ->pluck('id');

        if ($foodIds->isNotEmpty()) {
            DB::table('products')
                ->whereIn('id', $foodIds)
                ->update([
                    'item_type' => 'perporsi',
                    'price_l' => DB::raw('price_m'),
                    'updated_at' => now(),
                ]);

            if (Schema::hasTable('recipes')) {
                DB::table('recipes')->whereIn('product_id', $foodIds)->delete();
            }
        }

        if (Schema::hasTable('ingredients_stock') && Schema::hasTable('recipes')) {
            $usedIngredients = [];
            foreach (DB::table('recipes')->pluck('ingredients') as $json) {
                $decoded = json_decode((string) $json, true);
                if (! is_array($decoded)) {
                    continue;
                }
                foreach ($decoded as $ing) {
                    $key = mb_strtolower(trim((string) ($ing['name'] ?? '')));
                    if ($key !== '') {
                        $usedIngredients[$key] = true;
                    }
                }
            }

            $legacyFoodIngredients = [
                'Kentang & Bumbu Snack',
                'Roti Bun & Patty Burger',
                'Bahan Cireng & Dimsum',
            ];

            foreach ($legacyFoodIngredients as $name) {
                if (! isset($usedIngredients[mb_strtolower($name)])) {
                    DB::table('ingredients_stock')
                        ->whereRaw('LOWER(name) = ?', [mb_strtolower($name)])
                        ->delete();
                }
            }
        }
    }

    public function down(): void
    {
        // Forward-only data migration to avoid restoring obsolete food recipes.
    }
};
