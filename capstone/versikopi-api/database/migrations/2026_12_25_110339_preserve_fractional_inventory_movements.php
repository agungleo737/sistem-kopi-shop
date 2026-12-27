<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Older imports keep text descriptions in the log columns.
        foreach (['qty', 'stock_after'] as $column) {
            if (in_array(Schema::getColumnType('inventory_logs', $column), ['int', 'integer'], true)) {
                Schema::table('inventory_logs', function (Blueprint $table) use ($column): void {
                    $table->decimal($column, 18, 3)->change();
                });
            }
        }

        foreach (['current_stock' => 0, 'max_stock' => 1000] as $column => $default) {
            if (Schema::getColumnType('ingredients_stock', $column) === 'float') {
                Schema::table('ingredients_stock', function (Blueprint $table) use ($column, $default): void {
                    $table->double($column)->default($default)->change();
                });
            }
        }
    }

    public function down(): void
    {
        throw new RuntimeException('Rollback would discard fractional quantities in inventory history.');
    }
};
