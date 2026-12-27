<?php

namespace Tests\Feature;

use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class PosSchemaUpgradeTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config([
            'database.default' => 'upgrade_test',
            'database.connections.upgrade_test' => ['driver' => 'sqlite', 'database' => ':memory:'],
        ]);
        Schema::create('ingredients_stock', function (Blueprint $table): void {
            $table->id();
            $table->double('current_stock');
            $table->double('max_stock');
        });
    }

    public function test_integer_logs_keep_existing_balances_and_accept_fractional_movements(): void
    {
        Schema::create('inventory_logs', function (Blueprint $table): void {
            $table->id();
            $table->integer('qty');
            $table->integer('stock_after');
        });
        DB::table('inventory_logs')->insert(['qty' => 4, 'stock_after' => 12]);
        $migration = require database_path('migrations/2026_12_25_110339_preserve_fractional_inventory_movements.php');

        $migration->up();
        DB::table('inventory_logs')->insert(['qty' => 0.125, 'stock_after' => 11.875]);

        $this->assertNotSame('integer', Schema::getColumnType('inventory_logs', 'qty'));
        $this->assertNotSame('integer', Schema::getColumnType('inventory_logs', 'stock_after'));
        $this->assertDatabaseHas('inventory_logs', ['qty' => 4, 'stock_after' => 12]);
        $this->assertDatabaseHas('inventory_logs', ['qty' => 0.125, 'stock_after' => 11.875]);
    }

    public function test_legacy_text_logs_keep_their_original_units(): void
    {
        Schema::create('inventory_logs', function (Blueprint $table): void {
            $table->id();
            $table->string('qty', 50);
            $table->string('stock_after', 50)->nullable();
        });
        $entry = ['qty' => '0.25 ml', 'stock_after' => '9.75 ml'];
        DB::table('inventory_logs')->insert($entry);
        $migration = require database_path('migrations/2026_12_25_110339_preserve_fractional_inventory_movements.php');

        $migration->up();

        $this->assertSame('varchar', Schema::getColumnType('inventory_logs', 'qty'));
        $this->assertDatabaseHas('inventory_logs', $entry);
    }

    public function test_standalone_import_gains_missing_fields_without_overwriting_orders_or_photos(): void
    {
        Schema::create('products', fn (Blueprint $table) => $table->id());
        Schema::create('orders', function (Blueprint $table): void {
            $table->id();
            $table->string('code');
        });
        DB::table('orders')->insert(['code' => 'LAMA']);
        $migration = require database_path('migrations/2026_12_25_113013_complete_imported_pos_schema.php');

        $migration->up();

        $this->assertDatabaseHas('orders', ['code' => 'LAMA', 'cashier_id' => null, 'status' => 'paid']);
        $this->assertTrue(Schema::hasColumns('password_reset_tokens', ['email', 'token', 'created_at']));
        $this->assertTrue(Schema::hasColumns('store_logos', ['id', 'mime', 'version', 'encoded_image']));
        $this->assertTrue(Schema::hasColumns('product_photos', ['product_id', 'mime', 'encoded_image']));
        DB::table('orders')->update(['status' => 'void']);
        DB::table('products')->insert(['id' => 1]);
        $photo = ['product_id' => 1, 'mime' => 'image/png', 'encoded_image' => 'foto'];
        DB::table('product_photos')->insert($photo);

        $migration->up();

        $this->assertDatabaseHas('orders', ['code' => 'LAMA', 'status' => 'void']);
        $this->assertDatabaseHas('product_photos', $photo);
    }
}
