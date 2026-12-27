<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Instalasi dari file SQL lama belum menyertakan semua kolom transaksi.
        if (! Schema::hasColumn('orders', 'cashier_id')) {
            Schema::table('orders', function (Blueprint $table): void {
                $table->foreignId('cashier_id')->nullable();
            });
        }
        if (! Schema::hasColumn('orders', 'status')) {
            Schema::table('orders', function (Blueprint $table): void {
                $table->string('status')->default('paid');
            });
        }
        if (! Schema::hasTable('password_reset_tokens')) {
            Schema::create('password_reset_tokens', function (Blueprint $table): void {
                $table->string('email')->primary();
                $table->string('token');
                $table->timestamp('created_at')->nullable();
            });
        }
        if (! Schema::hasTable('store_logos')) {
            (require __DIR__.'/2026_11_21_000000_create_store_logos_table.php')->up();
        }
        if (! Schema::hasTable('product_photos')) {
            (require __DIR__.'/2026_11_21_000001_create_product_photos_table.php')->up();
        }
    }

    public function down(): void
    {
        throw new RuntimeException('Rollback cannot distinguish imported records from newly added data.');
    }
};
