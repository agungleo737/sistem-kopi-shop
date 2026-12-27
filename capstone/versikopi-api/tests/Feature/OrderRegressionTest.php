<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class OrderRegressionTest extends TestCase
{
    use RefreshDatabase;

    private int $drink;

    private int $milk;

    private int $snack;

    private int $bundle;

    protected function setUp(): void
    {
        parent::setUp();
        Sanctum::actingAs(User::factory()->create(['role' => 'admin']));
        $this->drink = DB::table('products')->insertGetId([
            'name' => 'Latte', 'category' => 'Coffee', 'price_m' => 10000, 'price_l' => 15000, 'stock' => 7,
        ]);
        $this->milk = DB::table('ingredients_stock')->insertGetId([
            'name' => 'Susu', 'unit' => 'ml', 'current_stock' => 1000, 'max_stock' => 1000,
        ]);
        $this->snack = DB::table('products')->insertGetId([
            'name' => 'Kue', 'category' => 'Pastry', 'price_m' => 5000, 'price_l' => 5000, 'stock' => 5,
        ]);
        $this->bundle = DB::table('products')->insertGetId([
            'name' => 'Dua Latte dan Kue', 'category' => 'Bundling', 'item_type' => 'paketan',
            'price_m' => 22000, 'price_l' => 32000,
            'bundle_items' => json_encode([
                ['product_id' => $this->drink, 'qty' => 2], ['product_id' => $this->snack, 'qty' => 1],
            ]),
        ]);
    }

    private function setRecipe(float $medium = 100, float $large = 150): void
    {
        DB::table('recipes')->updateOrInsert(['product_id' => $this->drink], [
            'ingredients' => json_encode([
                ['name' => 'Susu', 'amount_m' => $medium, 'amount_l' => $large, 'unit' => 'ml'],
            ]),
        ]);
    }

    public function test_recipe_sale_leaves_manual_product_stock_untouched_if_recipe_is_removed(): void
    {
        $this->setRecipe();
        $this->postJson('/api/orders', [
            'items' => [['id' => $this->drink, 'qty' => 1, 'size' => 'L']], 'payment_method' => 'qris',
        ])->assertCreated();

        $this->assertDatabaseHas('ingredients_stock', ['id' => $this->milk, 'current_stock' => 850]);
        $this->deleteJson("/api/recipes/{$this->drink}")->assertOk();
        $this->getJson('/api/products')->assertOk()->assertJsonPath('0.stock', 7);
    }

    public function test_void_uses_original_sizes_and_amounts_after_recipe_changes_and_restock(): void
    {
        $this->setRecipe(12.5, 25.25);
        $id = $this->postJson('/api/orders', [
            'items' => [
                ['id' => $this->drink, 'qty' => 2, 'size' => 'M'],
                ['id' => $this->drink, 'qty' => 1, 'size' => 'L'],
            ],
            'payment_method' => 'qris',
        ])->assertCreated()->json('order_id');
        $this->assertDatabaseHas('ingredients_stock', ['id' => $this->milk, 'current_stock' => 949.75]);

        $this->setRecipe(50, 70);
        DB::table('ingredients_stock')->where('id', $this->milk)->increment('current_stock', 100);
        $this->postJson("/api/orders/{$id}/void")->assertOk();
        $this->postJson("/api/orders/{$id}/void")->assertUnprocessable();
        $this->assertDatabaseHas('ingredients_stock', ['id' => $this->milk, 'current_stock' => 1100, 'max_stock' => 1100]);
    }

    public function test_void_restores_the_original_bundle_contents_after_bundle_and_drink_deletion(): void
    {
        $this->setRecipe();
        $id = $this->postJson('/api/orders', [
            'items' => [['id' => $this->bundle, 'qty' => 2, 'size' => 'L'], ['id' => $this->drink, 'qty' => 1]],
            'payment_method' => 'qris',
        ])->assertCreated()->assertJsonPath('total', 74000)->json('order_id');
        $this->assertDatabaseHas('ingredients_stock', ['id' => $this->milk, 'current_stock' => 300]);
        $this->assertDatabaseHas('products', ['id' => $this->snack, 'stock' => 3]);

        DB::table('products')->whereIn('id', [$this->bundle, $this->drink])->delete();
        $this->postJson("/api/orders/{$id}/void")->assertOk();
        $this->assertDatabaseHas('ingredients_stock', ['id' => $this->milk, 'current_stock' => 1000]);
        $this->assertDatabaseHas('products', ['id' => $this->snack, 'stock' => 5]);
    }

    public function test_void_of_direct_stock_sale_never_credits_a_recipe_added_later(): void
    {
        $id = $this->postJson('/api/orders', [
            'items' => [['id' => $this->drink, 'qty' => 2]], 'payment_method' => 'qris',
        ])->assertCreated()->json('order_id');
        $this->assertDatabaseHas('products', ['id' => $this->drink, 'stock' => 5]);
        $this->setRecipe();
        $this->postJson("/api/orders/{$id}/void")->assertOk();
        $this->assertDatabaseHas('products', ['id' => $this->drink, 'stock' => 7]);
        $this->assertDatabaseHas('ingredients_stock', ['id' => $this->milk, 'current_stock' => 1000]);
    }

    public function test_void_cannot_partially_restore_a_bundle_or_credit_a_replacement_ingredient(): void
    {
        $this->setRecipe();
        $id = $this->postJson('/api/orders', [
            'items' => [['id' => $this->bundle, 'qty' => 1]], 'payment_method' => 'qris',
        ])->assertCreated()->json('order_id');

        DB::table('ingredients_stock')->where('id', $this->milk)->delete();
        DB::table('ingredients_stock')->insert(['name' => 'Susu', 'unit' => 'ml', 'current_stock' => 60]);
        $this->postJson("/api/orders/{$id}/void")->assertUnprocessable();
        $this->assertDatabaseHas('orders', ['id' => $id, 'status' => 'paid']);
        $this->assertDatabaseHas('ingredients_stock', ['name' => 'Susu', 'current_stock' => 60]);
        $this->assertDatabaseHas('products', ['id' => $this->snack, 'stock' => 4]);
        $this->assertDatabaseMissing('inventory_logs', ['type' => 'in']);
    }

    public function test_void_rolls_back_when_a_sold_piece_is_missing(): void
    {
        $this->setRecipe();
        $id = $this->postJson('/api/orders', [
            'items' => [['id' => $this->drink, 'qty' => 1], ['id' => $this->snack, 'qty' => 2]],
            'payment_method' => 'qris',
        ])->assertCreated()->json('order_id');

        DB::table('products')->where('id', $this->snack)->delete();
        $this->postJson("/api/orders/{$id}/void")->assertUnprocessable();
        $this->assertDatabaseHas('orders', ['id' => $id, 'status' => 'paid']);
        $this->assertDatabaseHas('ingredients_stock', ['id' => $this->milk, 'current_stock' => 900]);
        $this->assertDatabaseMissing('inventory_logs', ['type' => 'in']);
    }

    public function test_legacy_void_uses_the_logged_ingredient_amount_if_the_recipe_changed(): void
    {
        $this->setRecipe(90, 200);
        $id = DB::table('orders')->insertGetId([
            'code' => 'OLD-001', 'cashier_name' => 'Kasir', 'payment_method' => 'qris',
            'subtotal' => 15000, 'total' => 15000,
            'items' => json_encode([['id' => $this->drink, 'size' => 'L', 'qty' => 1, 'stock_movements' => []]]),
        ]);
        DB::table('ingredients_stock')->where('id', $this->milk)->update(['current_stock' => 850]);
        DB::table('inventory_logs')->insert([
            'reference' => 'OLD-001', 'product_id' => $this->milk, 'product_name' => 'Bahan: Susu (ml)',
            'type' => 'out', 'qty' => 150, 'stock_after' => 850,
        ]);

        $this->postJson("/api/orders/{$id}/void")->assertOk();
        $this->assertDatabaseHas('ingredients_stock', ['id' => $this->milk, 'current_stock' => 1000]);
    }

    public function test_exact_fractional_portions_are_sellable_and_recorded_without_rounding_to_whole_units(): void
    {
        $this->setRecipe(0.1, 0.2);
        DB::table('ingredients_stock')->where('id', $this->milk)->update(['current_stock' => 0.3]);
        $this->getJson('/api/products')->assertOk()->assertJsonPath('0.stock_m', 3);
        $id = $this->postJson('/api/orders', [
            'items' => [
                ['id' => $this->drink, 'qty' => 1, 'size' => 'M'],
                ['id' => $this->drink, 'qty' => 1, 'size' => 'L'],
            ],
            'payment_method' => 'qris',
        ])->assertCreated()->json('order_id');
        $this->assertDatabaseHas('ingredients_stock', ['id' => $this->milk, 'current_stock' => 0]);
        $this->assertEqualsWithDelta(0.3, DB::table('inventory_logs')->where('type', 'out')->sum('qty'), 1e-8);

        $this->postJson("/api/orders/{$id}/void")->assertOk();
        $this->assertDatabaseHas('ingredients_stock', ['id' => $this->milk, 'current_stock' => 0.3]);
        $this->assertEqualsWithDelta(0.3, DB::table('inventory_logs')->where('type', 'in')->sum('qty'), 1e-8);
    }

    public function test_an_empty_size_cannot_draw_on_manual_stock_or_be_sold_in_a_bundle(): void
    {
        $this->setRecipe(100, 0);
        $this->getJson('/api/products')->assertOk()
            ->assertJsonPath('0.stock_m', 10)->assertJsonPath('0.stock_l', 0)
            ->assertJsonPath('2.stock_m', 5)->assertJsonPath('2.stock_l', 0);

        foreach ([$this->drink, $this->bundle] as $product) {
            $this->postJson('/api/orders', [
                'items' => [['id' => $product, 'qty' => 1, 'size' => 'L']], 'payment_method' => 'qris',
            ])->assertUnprocessable()->assertJsonValidationErrors('items');
        }
        $this->assertDatabaseCount('orders', 0);
        $this->assertDatabaseCount('inventory_logs', 0);
    }

    public function test_a_second_drinks_recipe_does_not_hide_an_empty_component_size(): void
    {
        $this->setRecipe(0, 150);
        $other = DB::table('products')->insertGetId([
            'name' => 'Cappuccino', 'category' => 'Coffee', 'price_m' => 10000, 'price_l' => 15000,
        ]);
        DB::table('recipes')->insert([
            'product_id' => $other,
            'ingredients' => json_encode([['name' => 'Susu', 'amount_m' => 50, 'amount_l' => 100, 'unit' => 'ml']]),
        ]);
        DB::table('products')->where('id', $this->bundle)->update(['bundle_items' => json_encode([
            ['product_id' => $this->drink, 'qty' => 1], ['product_id' => $other, 'qty' => 1],
        ])]);
        $this->getJson('/api/products')->assertOk()
            ->assertJsonPath('2.stock_m', 0)->assertJsonPath('2.stock_l', 4);
        $this->postJson('/api/orders', [
            'items' => [['id' => $this->bundle, 'qty' => 1, 'size' => 'M']], 'payment_method' => 'qris',
        ])->assertUnprocessable()->assertJsonValidationErrors('items');
    }

    public function test_an_all_zero_recipe_does_not_allow_bundles_using_only_snack_stock(): void
    {
        $this->setRecipe(0, 0);
        $this->postJson('/api/orders', [
            'items' => [['id' => $this->bundle, 'qty' => 1]], 'payment_method' => 'qris',
        ])->assertUnprocessable()->assertJsonValidationErrors('items');
        $this->getJson('/api/products')->assertOk()
            ->assertJsonPath('0.is_locked', true)->assertJsonPath('2.is_locked', true);
        $this->assertDatabaseHas('products', ['id' => $this->snack, 'stock' => 5]);
    }

    public function test_checkout_honours_a_valid_zero_promo_code_before_tax_service_and_change(): void
    {
        DB::table('promos')->insert([
            'code' => '0', 'value' => 30, 'type' => 'percent', 'min_subtotal' => 10000, 'max_discount' => 2000,
        ]);
        DB::table('settings')->insert([
            ['key' => 'tax_percent', 'value' => '10'], ['key' => 'service_percent', 'value' => '2.5'],
        ]);
        $this->postJson('/api/orders', [
            'items' => [['id' => $this->drink, 'qty' => 1]], 'payment_method' => 'cash',
            'cash_received' => 10000, 'promo_code' => '0',
        ])->assertCreated()->assertJsonPath('discount', 2000)->assertJsonPath('tax', 800)
            ->assertJsonPath('service', 200)->assertJsonPath('total', 9000)->assertJsonPath('change_amount', 1000);
        $this->assertDatabaseHas('orders', ['promo_code' => '0', 'total' => 9000]);
    }

    public function test_unprepared_drinks_share_unit_stock_between_bundles_and_single_sales_and_log_the_deduction(): void
    {
        $receipt = $this->postJson('/api/orders', [
            'items' => [['id' => $this->bundle, 'qty' => 3], ['id' => $this->drink, 'qty' => 1]],
            'payment_method' => 'qris',
        ])->assertCreated();
        $this->assertDatabaseHas('products', ['id' => $this->drink, 'stock' => 0]);
        $this->assertDatabaseHas('inventory_logs', [
            'reference' => $receipt->json('order_code'), 'product_id' => $this->drink,
            'type' => 'out', 'qty' => 7, 'stock_after' => 0,
        ]);
        $this->postJson('/api/orders/'.$receipt->json('order_id').'/void')->assertOk();
        $this->assertDatabaseHas('products', ['id' => $this->drink, 'stock' => 7]);
        $this->assertDatabaseHas('products', ['id' => $this->snack, 'stock' => 5]);
    }

    public function test_gap_in_order_codes_does_not_reuse_an_existing_receipt_number(): void
    {
        $this->travelTo(now()->setDate(2026, 11, 24)->setTime(18, 30));
        DB::table('orders')->insert([
            'code' => 'KS-20261125-002', 'cashier_name' => 'Kasir', 'payment_method' => 'qris',
            'subtotal' => 15000, 'total' => 15000, 'items' => '[]',
        ]);
        $this->postJson('/api/orders', [
            'items' => [['id' => $this->drink, 'qty' => 1]], 'payment_method' => 'qris',
        ])->assertCreated()->assertJsonPath('order_code', 'KS-20261125-003');
    }

    public function test_legacy_bundle_without_logs_does_not_restore_a_recipe_for_a_component_sold_by_piece(): void
    {
        $this->setRecipe();
        DB::table('products')->where('id', $this->drink)->update(['stock' => 5]);
        DB::table('products')->where('id', $this->snack)->update(['stock' => 4]);
        $id = DB::table('orders')->insertGetId([
            'code' => 'OLD-PCS', 'cashier_name' => 'Kasir', 'payment_method' => 'qris',
            'subtotal' => 22000, 'total' => 22000,
            'items' => json_encode([[
                'id' => $this->bundle, 'qty' => 1, 'item_type' => 'paketan',
                'stock_movements' => [
                    ['product_id' => $this->drink, 'qty' => 2], ['product_id' => $this->snack, 'qty' => 1],
                ],
            ]]),
        ]);

        $this->postJson("/api/orders/{$id}/void")->assertOk();
        $this->assertDatabaseHas('products', ['id' => $this->drink, 'stock' => 7]);
        $this->assertDatabaseHas('products', ['id' => $this->snack, 'stock' => 5]);
        $this->assertDatabaseHas('ingredients_stock', ['id' => $this->milk, 'current_stock' => 1000]);
    }

    public function test_legacy_order_without_a_piece_snapshot_can_restore_the_recorded_piece_log(): void
    {
        $id = DB::table('orders')->insertGetId([
            'code' => 'OLD-SNACK', 'cashier_name' => 'Kasir', 'payment_method' => 'qris',
            'subtotal' => 5000, 'total' => 5000,
            'items' => json_encode([['id' => $this->snack, 'qty' => 1]]),
        ]);
        DB::table('products')->where('id', $this->snack)->update(['stock' => 4]);
        DB::table('inventory_logs')->insert([
            'reference' => 'OLD-SNACK', 'product_id' => $this->snack, 'product_name' => 'Kue (pcs)',
            'type' => 'out', 'qty' => 1, 'stock_after' => 4,
        ]);

        $this->postJson("/api/orders/{$id}/void")->assertOk();
        $this->assertDatabaseHas('products', ['id' => $this->snack, 'stock' => 5]);
    }

    public function test_an_incomplete_snapshot_cannot_restore_the_sale_twice(): void
    {
        $this->setRecipe();
        $id = $this->postJson('/api/orders', [
            'items' => [
                ['id' => $this->drink, 'qty' => 1, 'size' => 'M'],
                ['id' => $this->drink, 'qty' => 1, 'size' => 'L'],
            ], 'payment_method' => 'qris',
        ])->assertCreated()->json('order_id');
        $order = DB::table('orders')->where('id', $id);
        $items = json_decode($order->value('items'), true);
        unset($items[0]['ingredient_movements']);
        $order->update(['items' => json_encode($items)]);

        $this->postJson("/api/orders/{$id}/void")->assertUnprocessable()->assertJsonValidationErrors('items');
        $this->assertDatabaseHas('orders', ['id' => $id, 'status' => 'paid']);
        $this->assertDatabaseHas('ingredients_stock', ['id' => $this->milk, 'current_stock' => 750]);
    }

    public function test_legacy_order_without_recoverable_movements_requires_manual_review(): void
    {
        $id = DB::table('orders')->insertGetId([
            'code' => 'OLD-UNKNOWN', 'cashier_name' => 'Kasir', 'payment_method' => 'cash',
            'subtotal' => 5000, 'total' => 5000, 'items' => json_encode([['id' => 999, 'qty' => 1]]),
        ]);

        $this->postJson("/api/orders/{$id}/void")->assertUnprocessable()->assertJsonValidationErrors('items');

        $this->assertDatabaseHas('orders', ['id' => $id, 'status' => 'paid']);
        $this->assertDatabaseCount('inventory_logs', 0);
    }

    public function test_incomplete_stock_record_cannot_restore_only_the_readable_part_of_an_order(): void
    {
        $item = [
            'stock_movements' => [['product_id' => $this->snack, 'qty' => 1]],
            'ingredient_movements' => [['ingredient_id' => $this->milk]],
        ];
        $id = DB::table('orders')->insertGetId([
            'code' => 'INCOMPLETE', 'cashier_name' => 'Kasir', 'payment_method' => 'qris',
            'subtotal' => 5000, 'total' => 5000, 'items' => json_encode([$item]),
        ]);

        $this->postJson("/api/orders/{$id}/void")->assertUnprocessable()->assertJsonValidationErrors('items');

        $this->assertDatabaseHas('products', ['id' => $this->snack, 'stock' => 5]);
        $this->assertDatabaseHas('orders', ['id' => $id, 'status' => 'paid']);
        $this->assertDatabaseCount('inventory_logs', 0);
    }

    public function test_invalid_receipt_items_do_not_mark_an_order_void_without_restoring_stock(): void
    {
        $id = DB::table('orders')->insertGetId([
            'code' => 'OLD-DAMAGED', 'cashier_name' => 'Kasir', 'payment_method' => 'qris',
            'subtotal' => 5000, 'total' => 5000, 'items' => '[{',
        ]);
        $this->postJson("/api/orders/{$id}/void")->assertUnprocessable()->assertJsonValidationErrors('items');
        $this->assertDatabaseHas('orders', ['id' => $id, 'status' => 'paid']);
    }

    public function test_ingredient_history_keeps_the_sold_menu_and_size_even_after_a_rename(): void
    {
        $this->setRecipe();
        $id = $this->postJson('/api/orders', [
            'items' => [['id' => $this->drink, 'qty' => 2, 'size' => 'L']], 'payment_method' => 'qris',
        ])->assertCreated()->json('order_id');
        DB::table('products')->where('id', $this->drink)->update(['name' => 'Kopi Susu']);
        $this->postJson("/api/orders/{$id}/void")->assertOk();

        $logs = $this->getJson('/api/inventory-logs')->assertOk()->assertJsonCount(2, 'logs');
        $this->assertStringContainsString('2x Latte (L)', $logs->json('logs.0.note'));
        $this->assertStringContainsString('2x Latte (L)', $logs->json('logs.1.note'));
    }

    public function test_a_usable_large_recipe_shows_the_actual_stock_level_even_without_a_medium_recipe(): void
    {
        $this->setRecipe(0, 0.125);
        DB::table('ingredients_stock')->where('id', $this->milk)->update(['current_stock' => 0.125, 'max_stock' => 0.125]);
        $menu = $this->getJson('/api/products')->assertOk()->assertJsonPath('0.stock_m', 0)
            ->assertJsonPath('0.stock_l', 1)->assertJsonPath('0.stock_percent', 100)->assertJsonPath('0.is_warning', false);
        $this->assertStringContainsString('0.125 ml', $menu->json('0.limiting_reason'));
    }
}
