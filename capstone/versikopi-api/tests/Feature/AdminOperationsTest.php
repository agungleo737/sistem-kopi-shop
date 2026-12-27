<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class AdminOperationsTest extends TestCase
{
    use RefreshDatabase;

    private const MENU = ['name' => 'Teh', 'category' => 'Non-Coffee', 'price_m' => 8000, 'price_l' => 10000, 'stock' => 4];

    protected function setUp(): void
    {
        parent::setUp();
        Sanctum::actingAs(User::factory()->create(['role' => 'admin']));
    }

    public function test_editing_a_percent_promo_above_100_returns_422_but_fixed_amounts_are_valid(): void
    {
        $promo = ['code' => 'SIANG', 'type' => 'percent', 'value' => 25, 'min_subtotal' => 0, 'active' => true];
        $id = $this->postJson('/api/promos', $promo)->assertCreated()->json('id');
        $this->putJson("/api/promos/{$id}", ['value' => 101] + $promo)->assertUnprocessable()->assertJsonValidationErrors('value');
        $this->assertDatabaseHas('promos', ['id' => $id, 'value' => 25]);
        $this->putJson("/api/promos/{$id}", ['type' => 'fixed', 'value' => 5000] + $promo)->assertOk();
        $this->assertDatabaseHas('promos', ['id' => $id, 'value' => 5000]);
    }

    public function test_stock_adjustments_record_the_actual_fractional_delta_and_skip_unchanged_balances(): void
    {
        $id = DB::table('ingredients_stock')->insertGetId(['name' => 'Sirop', 'unit' => 'ml', 'current_stock' => 10, 'max_stock' => 10]);
        $ingredient = ['ingredient_id' => $id, 'name' => 'Sirop', 'unit' => 'ml', 'amount' => 4.125, 'mode' => 'set'];
        $this->postJson('/api/ingredients/restock', $ingredient)->assertOk();
        $this->assertDatabaseHas('inventory_logs', ['type' => 'out', 'qty' => 5.875, 'stock_after' => 4.125]);
        $this->postJson('/api/ingredients/restock', $ingredient)->assertOk();
        $this->assertDatabaseCount('inventory_logs', 1);
        $this->postJson('/api/ingredients/restock', ['mode' => 'add', 'amount' => 0.15] + $ingredient)->assertOk();
        $this->assertDatabaseHas('inventory_logs', ['type' => 'in', 'qty' => 0.15, 'stock_after' => 4.275]);
        $this->getJson('/api/ingredients')->assertOk()->assertJsonPath('ingredients.0.current_stock', 4.275);
    }

    public function test_subunit_capacity_is_shown_as_full_and_not_rounded_up_to_one_unit(): void
    {
        $this->postJson('/api/ingredients/restock', ['name' => 'Gula', 'amount' => 0.125, 'unit' => 'gr'])->assertOk();
        $this->getJson('/api/ingredients')->assertOk()->assertJsonPath('ingredients.0.stock_percent', 100)
            ->assertJsonPath('ingredients.0.max_stock', 0.125)->assertJsonPath('ingredients.0.is_warning', false);
    }

    public function test_missing_or_nested_bundle_components_return_422_without_a_partial_save(): void
    {
        $id = $this->postJson('/api/products', self::MENU)->assertCreated()->json('id');
        $pack = ['name' => 'Paket', 'item_type' => 'paketan', 'category' => 'Bundling'] + self::MENU;
        $item = ['product_id' => $id, 'qty' => 1];
        $this->postJson('/api/products', $pack)->assertUnprocessable()->assertJsonValidationErrors('bundle_items');
        $this->postJson('/api/products', ['bundle_items' => [$item, ['product_id' => 99, 'qty' => 1]]] + $pack)->assertUnprocessable();
        $bundleId = $this->postJson('/api/products', ['bundle_items' => [$item]] + $pack)->assertCreated()->json('id');
        $this->putJson("/api/products/{$bundleId}", ['bundle_items' => [['product_id' => $bundleId, 'qty' => 1]]] + $pack)->assertUnprocessable();
        $this->postJson('/api/products', ['name' => 'Lain', 'bundle_items' => [['product_id' => $bundleId, 'qty' => 2]]] + $pack)->assertUnprocessable();
        $this->assertDatabaseCount('products', 2);
        $this->getJson('/api/products')->assertOk()->assertJsonPath('1.bundle_items.0.product_id', $id);
    }

    public function test_products_used_in_bundles_must_be_detached_before_removal_or_conversion(): void
    {
        $id = $this->postJson('/api/products', self::MENU)->assertCreated()->json('id');
        $other = $this->postJson('/api/products', ['name' => 'Susu'] + self::MENU)->assertCreated()->json('id');
        $pack = ['name' => 'Paket', 'item_type' => 'paketan', 'bundle_items' => [['product_id' => $id, 'qty' => 2]]] + self::MENU;
        $bundleId = $this->postJson('/api/products', $pack)->assertCreated()->json('id');
        $this->deleteJson("/api/products/{$id}")->assertUnprocessable();
        $this->putJson("/api/products/{$id}", ['name' => 'Paket Baru', 'bundle_items' => [['product_id' => $other, 'qty' => 1]]] + $pack)->assertUnprocessable();
        $this->deleteJson("/api/products/{$bundleId}")->assertOk();
        $this->deleteJson("/api/products/{$id}")->assertOk();
    }

    public function test_recipe_amounts_must_be_decimal_numbers_with_a_positive_total_per_size(): void
    {
        $id = $this->postJson('/api/products', self::MENU)->assertCreated()->json('id');
        $row = ['name' => 'Daun', 'unit' => 'gr', 'amount_m' => '2', 'amount_l' => '3'];
        foreach (['abc', '-1', '0', '0.0001'] as $value) {
            $this->postJson('/api/recipes', ['product_id' => $id, 'ingredients' => [['amount_l' => $value] + $row]])->assertUnprocessable();
        }
        $this->assertDatabaseCount('ingredients_stock', 0);
        $this->postJson('/api/recipes', ['product_id' => $id, 'ingredients' => [
            ['amount_m' => 0] + $row,
            ['name' => 'Gula', 'amount_m' => '0.125', 'amount_l' => 0] + $row,
        ]])->assertOk();
        $this->getJson('/api/ingredients')->assertOk()->assertJsonPath('ingredients.0.used_by.0.product_id', $id);
        $ingredient = DB::table('ingredients_stock')->where('name', 'Daun')->value('id');
        $this->deleteJson("/api/ingredients/{$ingredient}")->assertUnprocessable();
        $this->assertDatabaseCount('ingredients_stock', 2);
    }

    public function test_admin_can_prepare_a_recipe_without_activating_the_menu_for_sale(): void
    {
        $id = $this->postJson('/api/products', self::MENU)->assertCreated()->json('id');
        $this->patchJson("/api/products/{$id}/status", ['active' => false])->assertOk();

        $this->postJson('/api/recipes', [
            'product_id' => $id,
            'ingredients' => [['name' => 'Daun', 'amount_m' => '2', 'amount_l' => '3', 'unit' => 'gr']],
        ])->assertOk();

        $this->assertDatabaseHas('recipes', ['product_id' => $id]);
        $this->assertDatabaseHas('products', ['id' => $id, 'active' => false]);
        $this->getJson('/api/products')->assertOk()->assertExactJson([]);
    }

    public function test_recipes_cannot_be_attached_to_bundles_and_old_recipes_do_not_reappear(): void
    {
        $id = $this->postJson('/api/products', self::MENU)->assertCreated()->json('id');
        $other = $this->postJson('/api/products', ['name' => 'Madu'] + self::MENU)->assertCreated()->json('id');
        $recipe = ['product_id' => $id, 'ingredients' => [['name' => 'Teh', 'unit' => 'gr', 'amount_m' => '1', 'amount_l' => '2']]];
        $this->postJson('/api/recipes', $recipe)->assertOk();
        $this->putJson("/api/products/{$id}", ['item_type' => 'paketan', 'bundle_items' => [['product_id' => $other, 'qty' => 1]]] + self::MENU)->assertOk();
        $this->getJson('/api/recipes')->assertOk()->assertJsonCount(0, 'recipes');
        $this->assertDatabaseMissing('recipes', ['product_id' => $id]);
        $this->postJson('/api/recipes', $recipe)->assertUnprocessable()->assertJsonValidationErrors('product_id');
    }

    public function test_admin_sees_unavailable_bundle_stock_and_current_component_names(): void
    {
        $id = $this->postJson('/api/products', self::MENU)->assertCreated()->json('id');
        $pack = ['name' => 'Paket', 'item_type' => 'paketan', 'bundle_items' => [['product_id' => $id, 'qty' => 2]]] + self::MENU;
        $this->postJson('/api/products', $pack)->assertCreated();
        $this->putJson("/api/products/{$id}", ['name' => 'Teh Melati'] + self::MENU)->assertOk();
        $this->getJson('/api/products')->assertOk()->assertJsonPath('1.bundle_items.0.name', 'Teh Melati');
        $this->patchJson("/api/products/{$id}/status", ['active' => false])->assertOk();
        $this->getJson('/api/admin/products')->assertOk()->assertJsonPath('1.stock_m', 0)
            ->assertJsonPath('1.stock_l', 0)->assertJsonPath('1.is_locked', true);
        $this->patchJson("/api/products/{$id}/status", ['active' => true])->assertOk();
        $this->getJson('/api/admin/products')->assertOk()->assertJsonPath('1.stock_m', 2)->assertJsonPath('1.is_locked', false);
    }

    public function test_order_date_filters_use_wib_and_include_only_the_requested_days(): void
    {
        foreach (['2026-12-30 16:59:59', '2026-12-30 17:00:00', '2026-12-31 16:59:59', '2026-12-31 17:00:00'] as $i => $time) {
            $this->recordOrder($i, $time);
        }
        $orders = $this->getJson('/api/orders?from=2026-12-31&to=2026-12-31')->assertOk()->json('orders');
        $this->assertSame(['ORD-2', 'ORD-1'], array_column($orders, 'code'));
        $this->getJson('/api/orders?to=2026-12-30')->assertOk()->assertJsonCount(1, 'orders');
        $this->getJson('/api/orders?from=2026-12-31&to=2026-12-30')->assertUnprocessable()->assertJsonValidationErrors('to');
    }

    public function test_order_pages_are_stable_when_a_new_sale_arrives(): void
    {
        foreach ([1, 2, 3] as $i) {
            $this->recordOrder($i, '2026-12-20 11:30:00');
        }
        $page = $this->getJson('/api/orders?per_page=2')->assertOk()->assertJsonCount(2, 'orders')->json();
        $this->assertSame($page['orders'][1]['id'], $page['next_before_id']);
        $this->recordOrder(4, '2026-12-20 11:31:00');
        $this->getJson('/api/orders?per_page=2&before_id='.$page['next_before_id'])->assertOk()
            ->assertJsonCount(1, 'orders')->assertJsonPath('orders.0.code', 'ORD-1')->assertJsonPath('next_before_id', null);
    }

    private function recordOrder(int $i, string $time): void
    {
        DB::table('orders')->insert([
            'code' => "ORD-{$i}", 'cashier_name' => 'Kasir', 'items' => '[]', 'payment_method' => 'cash',
            'subtotal' => 8000, 'total' => 8000, 'created_at' => $time,
        ]);
    }
}
