<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class PosWorkflowCatalogTest extends TestCase
{
    use RefreshDatabase;

    public function test_admin_can_reprice_restock_and_retire_a_seasonal_pastry(): void
    {
        Sanctum::actingAs(User::factory()->create(['role' => 'admin', 'name' => 'Ayu']));
        $pastry = ['name' => 'Roti Kayu Manis', 'category' => 'Pastry', 'price_m' => 14000];
        $photo = UploadedFile::fake()->image('roti.png', 80, 80);
        $id = $this->post('/api/products', $pastry + ['stock' => 5, 'photo' => $photo], ['Accept' => 'application/json'])
            ->assertCreated()->json('id');

        $this->putJson("/api/products/{$id}", ['price_m' => 15000] + $pastry)->assertOk();
        $this->postJson("/api/products/{$id}/restock", ['mode' => 'add', 'qty' => 3, 'note' => 'Kiriman sore'])
            ->assertOk()->assertJsonPath('new_stock', 8);
        $this->getJson('/api/products')->assertOk()->assertJsonCount(1)
            ->assertJsonPaths(['0.id' => $id, '0.price_m' => 15000, '0.stock' => 8]);
        $this->get("/api/products/{$id}/photo")->assertOk()->assertContent($photo->get());
        $this->getJson('/api/inventory-logs')->assertOk()->assertJson(['logs' => [[
            'product_id' => $id, 'type' => 'in', 'qty' => 3, 'stock_after' => 8,
            'reference' => 'RESTOCK-PCS', 'actor_name' => 'Ayu', 'note' => 'Kiriman sore',
        ]]]);

        $this->patchJson("/api/products/{$id}/status", ['active' => false])->assertOk()->assertJsonPath('active', false);
        $this->getJson('/api/admin/products')->assertOk()->assertJsonPath('0.id', $id)->assertJsonPath('0.active', 0);
        $this->deleteJson("/api/products/{$id}")->assertOk()->assertJsonPath('success', true);
        $this->getJson('/api/admin/products')->assertOk()->assertExactJson([]);
        $this->assertDatabaseMissing('product_photos', ['product_id' => $id]);
    }

    public function test_restock_updates_servings_by_size_and_removing_a_recipe_preserves_ingredients(): void
    {
        Sanctum::actingAs(User::factory()->create(['role' => 'admin']));
        $productId = $this->postJson('/api/products', [
            'name' => 'Cold Brew', 'category' => 'Coffee', 'price_m' => 18000, 'price_l' => 22000, 'stock' => 0,
        ])->assertCreated()->json('id');
        $base = ['name' => 'Kopi Seduh', 'unit' => 'ml'];
        $this->postJson('/api/ingredients/restock', $base + ['amount' => 600])->assertOk();
        $ingredientId = $this->getJson('/api/ingredients')->assertOk()->assertJsonCount(1, 'ingredients')
            ->assertJsonPath('ingredients.0.current_stock', 600)->json('ingredients.0.id');

        $this->postJson('/api/recipes', [
            'product_id' => $productId, 'steps' => 'Tuang di atas es.',
            'ingredients' => [$base + ['amount_m' => '150', 'amount_l' => '200']],
        ])->assertOk();
        $this->getJson('/api/recipes')->assertOk()->assertJsonPaths([
            'recipes.0.product_id' => $productId, 'recipes.0.steps' => 'Tuang di atas es.',
            'recipes.0.ingredients.0.name' => $base['name'],
        ]);
        $this->getJson('/api/ingredients')->assertOk()->assertJsonPath('ingredients.0.used_by.0.product_id', $productId);
        $this->getJson('/api/products')->assertOk()->assertJsonPath('0.stock_m', 4)->assertJsonPath('0.stock_l', 3);

        $this->postJson('/api/ingredients/restock', $base + ['ingredient_id' => $ingredientId, 'mode' => 'add', 'amount' => 300])
            ->assertOk();
        $this->getJson('/api/products')->assertOk()->assertJsonPath('0.stock_m', 6)->assertJsonPath('0.stock_l', 4);

        $this->deleteJson("/api/recipes/{$productId}")->assertOk()->assertJsonPath('success', true);
        $this->getJson('/api/recipes')->assertOk()->assertJsonPath('recipes', []);
        $this->getJson('/api/ingredients')->assertOk()->assertJsonPath('ingredients.0.used_by', [])
            ->assertJsonPath('ingredients.0.current_stock', 900);
        $this->deleteJson("/api/ingredients/{$ingredientId}")->assertOk()->assertJsonPath('success', true);
        $this->getJson('/api/ingredients')->assertOk()->assertJsonPath('ingredients', []);
    }
}
