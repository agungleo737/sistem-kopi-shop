<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class PosWorkflowCheckoutTest extends TestCase
{
    use RefreshDatabase;

    private const SNACK = ['name' => 'Roti Cokelat', 'category' => 'Snack', 'stock' => 10, 'price_m' => 12500];

    public function test_fractional_cash_does_not_create_an_order_or_change_stock(): void
    {
        Sanctum::actingAs(User::factory()->create(['role' => 'admin']));
        $id = $this->postJson('/api/products', self::SNACK)->assertCreated()->json('id');

        $response = $this->postJson('/api/orders', [
            'payment_method' => 'cash', 'cash_received' => 12500.75,
            'items' => [['id' => $id, 'qty' => 1]],
        ]);

        $response->assertUnprocessable()->assertJsonValidationErrors('cash_received');
        $this->assertDatabaseCount('orders', 0);
        $this->assertDatabaseHas('products', ['id' => $id, 'stock' => 10]);
    }

    public function test_price_changes_require_review_before_payment_and_keep_the_original_receipt_time(): void
    {
        Sanctum::actingAs(User::factory()->create(['role' => 'admin']));
        $id = $this->postJson('/api/products', self::SNACK)->assertCreated()->json('id');
        $sale = ['payment_method' => 'qris', 'items' => [['id' => $id, 'qty' => 1]]];
        $this->putJson("/api/products/{$id}", ['price_m' => 15000] + self::SNACK)->assertOk();
        $this->postJson('/api/orders', ['expected_total' => 12500] + $sale)
            ->assertUnprocessable()->assertJsonValidationErrors('expected_total');
        $this->assertDatabaseCount('orders', 0);
        $this->assertDatabaseHas('products', ['id' => $id, 'stock' => 10]);

        $this->travelTo(now()->setDate(2026, 12, 31)->setTime(17, 0));
        $this->postJson('/api/orders', ['expected_total' => 15000] + $sale)->assertCreated()
            ->assertJsonPath('total', 15000)->assertJsonPath('created_at', '2026-12-31 17:00:00')
            ->assertJsonPath('order_code', 'KS-20270101-001');
        $this->getJson('/api/orders')->assertOk()->assertJsonPath('orders.0.created_at', '2026-12-31 17:00:00');
        $this->assertDatabaseHas('products', ['id' => $id, 'stock' => 9]);
    }

    public function test_takeaway_receipt_keeps_the_fixed_discount_after_the_promo_ends(): void
    {
        Sanctum::actingAs(User::factory()->create(['role' => 'admin']));
        $productId = $this->postJson('/api/products', self::SNACK)->assertCreated()->json('id');
        Sanctum::actingAs(User::factory()->create(['role' => 'kasir']));
        $promo = ['code' => 'pagi', 'type' => 'fixed', 'value' => 3000, 'min_subtotal' => 25000];
        $promoId = $this->postJson('/api/promos', $promo)->assertCreated()->json('id');
        $this->getJson('/api/promos')->assertOk()->assertJsonPath('0.code', 'PAGI')->assertJsonPath('0.id', $promoId);

        $orderId = $this->postJson('/api/orders', [
            'items' => [['id' => $productId, 'qty' => 2, 'note' => 'Pisah bungkus']],
            'order_type' => 'takeaway', 'payment_method' => 'qris', 'promo_code' => 'pagi',
        ])->assertCreated()->assertJsonPaths([
            'items.0.note' => 'Pisah bungkus', 'discount' => 3000, 'total' => 22000,
            'cash_received' => 22000, 'change_amount' => 0,
        ])->json('order_id');

        $this->putJson("/api/promos/{$promoId}", ['active' => false, 'value' => 4000] + $promo)->assertOk();
        $this->getJson('/api/promos')->assertOk()->assertExactJson([]);
        $this->getJson('/api/promos?all=1')->assertOk()->assertJsonPath('0.id', $promoId)->assertJsonPath('0.value', 4000);
        $this->deleteJson("/api/promos/{$promoId}")->assertOk()->assertJsonPath('success', true);
        $this->getJson('/api/promos?all=1')->assertOk()->assertExactJson([]);
        $this->getJson('/api/orders')->assertOk()->assertJson(['orders' => [[
            'id' => $orderId, 'order_type' => 'takeaway', 'payment_method' => 'qris',
            'promo_code' => 'PAGI', 'discount' => 3000, 'total' => 22000,
        ]]]);
    }

    public function test_cash_sale_applies_rates_after_the_capped_discount_and_void_restores_stock(): void
    {
        $admin = User::factory()->create(['role' => 'admin', 'name' => 'Mira']);
        $cashier = User::factory()->create(['role' => 'kasir', 'name' => 'Raka']);
        Sanctum::actingAs($admin);
        $productId = $this->postJson('/api/products', self::SNACK)->assertCreated()->json('id');
        $this->putJson('/api/settings', ['store_name' => 'Kedai Jati', 'tax_percent' => 10, 'service_percent' => 2.5])
            ->assertOk();
        $this->postJson('/api/promos', [
            'code' => 'HEMAT20', 'type' => 'percent', 'value' => 20, 'min_subtotal' => 30000, 'max_discount' => 6000,
        ])->assertCreated();

        Sanctum::actingAs($cashier);
        $this->getJson('/api/settings')->assertOk()->assertJsonPaths(['tax_percent' => '10', 'service_percent' => '2.5']);
        $receipt = $this->postJson('/api/orders', [
            'items' => [['id' => $productId, 'qty' => 4]],
            'order_type' => 'dine_in', 'table_number' => 'A3', 'customer_name' => 'Dewi',
            'payment_method' => 'cash', 'cash_received' => 50000, 'promo_code' => 'HEMAT20',
        ])->assertCreated()->assertJsonPaths([
            'subtotal' => 50000, 'discount' => 6000, 'tax' => 4400, 'service' => 1100,
            'total' => 49500, 'change_amount' => 500,
        ]);
        $orderId = $receipt->json('order_id');
        $code = $receipt->json('order_code');
        $this->getJson('/api/orders')->assertOk()->assertJsonCount(1, 'orders')->assertJson(['orders' => [[
            'id' => $orderId, 'code' => $code, 'status' => 'paid', 'total' => 49500,
            'cashier_id' => $cashier->id, 'cashier_name' => 'Raka', 'customer_name' => 'Dewi', 'table_number' => 'A3',
        ]]]);
        $this->getJson('/api/products')->assertOk()->assertJsonPath('0.stock', 6);

        Sanctum::actingAs($admin);
        $this->postJson("/api/orders/{$orderId}/void")->assertOk()->assertJsonPath('success', true);
        $this->getJson('/api/orders')->assertOk()->assertJsonPath('orders.0.status', 'void');
        $this->getJson('/api/products')->assertOk()->assertJsonPath('0.stock', 10);
        $this->getJson('/api/inventory-logs')->assertOk()->assertJson(['logs' => [
            ['reference' => $code, 'actor_name' => 'Mira', 'type' => 'in', 'qty' => 4, 'stock_after' => 10],
            ['reference' => $code, 'actor_name' => 'Raka', 'type' => 'out', 'qty' => 4, 'stock_after' => 6],
        ]]);
    }
}
