<?php

namespace App\Http\Controllers;

use App\Services\InventoryCalculator;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class PosController extends Controller
{
    private const ALLOWED_CATEGORIES = ['Signature', 'Coffee', 'Non-Coffee', 'Pastry', 'Snack', 'Bundling'];

    private const FOOD_CATEGORIES = ['Pastry', 'Snack'];

    private function isFoodCategory(?string $category): bool
    {
        return in_array(mb_strtolower(trim((string) $category)), ['snack', 'pastry', 'makanan', 'food'], true);
    }

    private function isPerPcsProduct(object|array $product): bool
    {
        $itemType = is_array($product) ? ($product['item_type'] ?? 'satuan') : ($product->item_type ?? 'satuan');
        $category = is_array($product) ? ($product['category'] ?? '') : ($product->category ?? '');

        return $itemType === 'perporsi' || ($itemType !== 'paketan' && $this->isFoodCategory($category));
    }

    private const ALLOWED_SUGAR = ['100%', '75%', '50%', '25%', '0%'];

    private const ALLOWED_UNITS = ['ml', 'gr', 'shot', 'pump', 'pcs', 'sdm', 'sdt'];

    private const ALLOWED_SETTINGS = [
        'store_name',
        'tagline',
        'address',
        'phone',
        'tax_percent',
        'service_percent',
        'receipt_footer',
        'custom_note',
        'qris_merchant',
        'auto_print',
        'notification_sound',
    ];

    private function cleanText(?string $value, int $maxLength = 255): string
    {
        if ($value === null) {
            return '';
        }
        $cleaned = preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/u', '', strip_tags($value));

        return mb_substr(trim((string) $cleaned), 0, $maxLength);
    }

    private function cleanName(string $name): string
    {
        return preg_replace('/\s+/u', ' ', $this->cleanText($name, 120));
    }

    private function namedRecord(string $table, string $name, ?int $exceptId = null): ?object
    {
        $key = mb_strtolower($this->cleanName($name));

        return DB::table($table)->get()->first(fn (object $row): bool => (int) $row->id !== $exceptId && mb_strtolower($this->cleanName($row->name)) === $key);
    }

    private function assertUniqueMenuName(string $name, ?int $exceptId = null): void
    {
        if ($this->namedRecord('products', $name, $exceptId)) {
            throw ValidationException::withMessages(['name' => ['Menu sudah ada. Gunakan menu yang sudah terdaftar.']]);
        }
    }

    private function logoVersion(): ?string
    {
        return DB::table('store_logos')->where('id', 1)->value('version');
    }

    public function getBranding(): JsonResponse
    {
        $branding = DB::table('settings')->whereIn('key', ['store_name', 'tagline'])->pluck('value', 'key');

        return response()->json([
            'store_name' => $branding['store_name'] ?? null,
            'tagline' => $branding['tagline'] ?? null,
            'logo_version' => $this->logoVersion(),
        ]);
    }

    public function getStoreLogo(): Response
    {
        $logo = DB::table('store_logos')->where('id', 1)->first();
        abort_if($logo === null, 404);

        return response(base64_decode($logo->encoded_image, true), 200, [
            'Content-Type' => $logo->mime,
            'Cache-Control' => 'no-cache',
        ]);
    }

    public function getSettings(): JsonResponse
    {
        $settings = DB::table('settings')
            ->whereIn('key', self::ALLOWED_SETTINGS)
            ->pluck('value', 'key');

        return response()->json($settings->put('logo_version', $this->logoVersion()));
    }

    public function updateSettings(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'store_name' => ['required', 'string', 'max:100'],
            'tagline' => ['nullable', 'string', 'max:160'],
            'address' => ['nullable', 'string', 'max:255'],
            'phone' => ['nullable', 'string', 'max:40'],
            'tax_percent' => ['nullable', 'numeric', 'min:0', 'max:100'],
            'service_percent' => ['nullable', 'numeric', 'min:0', 'max:100'],
            'qris_merchant' => ['nullable', 'string', 'max:100'],
            'receipt_footer' => ['nullable', 'string', 'max:255'],
            'custom_note' => ['nullable', 'string', 'max:255'],
            'logo' => ['nullable', 'image', 'mimes:png,jpg,jpeg,webp', 'max:1024', 'dimensions:max_width=1600,max_height=1600', 'prohibited_if:remove_logo,1'],
            'remove_logo' => ['sometimes', 'boolean'],
        ]);

        $logo = $request->file('logo');
        $removeLogo = $request->boolean('remove_logo');

        DB::transaction(function () use ($validated, $logo, $removeLogo) {
            foreach ($validated as $key => $val) {
                if (! in_array($key, self::ALLOWED_SETTINGS, true)) {
                    continue;
                }
                $cleanVal = is_numeric($val) ? (string) $val : $this->cleanText((string) $val, 255);
                DB::table('settings')->updateOrInsert(
                    ['key' => $key],
                    ['value' => $cleanVal, 'updated_at' => now(), 'created_at' => now()]
                );
            }
            if ($logo !== null) {
                $image = $logo->get();
                DB::table('store_logos')->upsert([[
                    'id' => 1,
                    'mime' => $logo->getMimeType(),
                    'version' => hash('sha256', $image),
                    'encoded_image' => base64_encode($image),
                ]], ['id'], ['mime', 'version', 'encoded_image']);
            } elseif ($removeLogo) {
                DB::table('store_logos')->where('id', 1)->delete();
            }
        });

        return response()->json([
            'success' => true,
            'message' => 'Pengaturan toko diperbarui.',
            'settings' => DB::table('settings')->pluck('value', 'key')->put('logo_version', $this->logoVersion()),
        ]);
    }

    public function getPromos(Request $request)
    {
        $query = DB::table('promos')->orderBy('id', 'desc');
        if (! $request->boolean('all')) {
            $query->where('active', 1);
        }

        return response()->json($query->get());
    }

    private function promoData(Request $request, bool $editing): array
    {
        $data = $request->validate([
            'code' => ['required', 'string', 'max:32', 'regex:/^[A-Za-z0-9_-]+$/'],
            'type' => ['required', 'string', 'in:percent,fixed'],
            'value' => ['required', 'integer', 'min:1', 'max:10000000'],
            'min_subtotal' => ['required', 'integer', 'min:0', 'max:100000000'],
            'max_discount' => ['nullable', 'integer', 'min:0', 'max:100000000'],
            'active' => [$editing ? 'required' : 'nullable', 'boolean'],
        ]);

        if ($data['type'] === 'percent' && (int) $data['value'] > 100) {
            throw ValidationException::withMessages([
                'value' => ['Nilai diskon persentase tidak boleh lebih dari 100%.'],
            ]);
        }

        return $data;
    }

    public function storePromo(Request $request)
    {
        $data = $this->promoData($request, false);
        $code = strtoupper($this->cleanText($data['code'], 32));

        $exists = DB::table('promos')->where('code', $code)->exists();
        if ($exists) {
            throw ValidationException::withMessages([
                'code' => ["Kode promo {$code} sudah terdaftar."],
            ]);
        }

        $id = DB::table('promos')->insertGetId([
            'code' => $code,
            'type' => $data['type'],
            'value' => (int) $data['value'],
            'min_subtotal' => (int) $data['min_subtotal'],
            'max_discount' => (int) ($data['max_discount'] ?? 0),
            'active' => isset($data['active']) ? (int) (bool) $data['active'] : 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        return response()->json([
            'success' => true,
            'id' => $id,
            'message' => "Promo {$code} ditambahkan.",
        ], 201);
    }

    public function updatePromo(Request $request, int $id)
    {
        $promo = DB::table('promos')->where('id', $id)->first();
        if (! $promo) {
            return response()->json(['message' => 'Promo tidak ditemukan.'], 404);
        }

        $data = $this->promoData($request, true);
        $code = strtoupper($this->cleanText($data['code'], 32));
        $duplicate = DB::table('promos')->where('code', $code)->where('id', '!=', $id)->exists();
        if ($duplicate) {
            throw ValidationException::withMessages([
                'code' => ["Kode promo {$code} sudah digunakan promo lain."],
            ]);
        }

        DB::table('promos')->where('id', $id)->update([
            'code' => $code,
            'type' => $data['type'],
            'value' => (int) $data['value'],
            'min_subtotal' => (int) $data['min_subtotal'],
            'max_discount' => (int) ($data['max_discount'] ?? 0),
            'active' => (int) (bool) $data['active'],
            'updated_at' => now(),
        ]);

        return response()->json([
            'success' => true,
            'message' => "Promo {$code} diperbarui.",
        ]);
    }

    public function deletePromo(int $id)
    {
        DB::table('promos')->where('id', $id)->delete();

        return response()->json([
            'success' => true,
            'message' => 'Kode promo dihapus.',
        ]);
    }

    public function getProducts()
    {

        $products = DB::table('products')
            ->where('active', 1)
            ->orderBy('id', 'asc')
            ->get();

        return response()->json($this->availableProducts(app(InventoryCalculator::class)->enrich($products)));
    }

    private function availableProducts(Collection $products): Collection
    {
        $activeIds = $products->keyBy('id');

        return $products->filter(fn (array $product): bool => $product['item_type'] !== 'paketan'
            || ($product['bundle_items'] !== [] && collect($product['bundle_items'])->every(function ($item) use ($activeIds): bool {
                $component = $activeIds->get($item['product_id'] ?? 0);

                return $component !== null && in_array($component['item_type'], ['satuan', 'perporsi'], true);
            })))->values();
    }

    public function getManagedProducts(): JsonResponse
    {

        return response()->json(app(InventoryCalculator::class)->enrich(DB::table('products')->orderBy('id')->get()));
    }

    public function updateProductStatus(Request $request, int $id): JsonResponse
    {
        $data = $request->validate(['active' => ['required', 'boolean']]);
        abort_unless(DB::table('products')->where('id', $id)->exists(), 404);
        DB::table('products')->where('id', $id)->update(['active' => (bool) $data['active'], 'updated_at' => now()]);

        return response()->json(['active' => (bool) $data['active']]);
    }

    public function getProductPhoto(int $id): Response
    {
        $photo = DB::table('product_photos')->where('product_id', $id)->first();
        abort_if($photo === null, 404);

        return response(base64_decode($photo->encoded_image, true), 200, [
            'Content-Type' => $photo->mime,
            'Cache-Control' => 'no-cache',
        ]);
    }

    private const PRODUCT_PHOTO_RULES = ['nullable', 'image', 'mimes:png,jpg,jpeg,webp', 'max:2048', 'dimensions:max_width=2400,max_height=2400'];

    private function saveProductPhoto(int $id, UploadedFile $photo): void
    {
        $image = $photo->get();
        DB::table('product_photos')->upsert([[
            'product_id' => $id,
            'mime' => $photo->getMimeType(),
            'encoded_image' => base64_encode($image),
        ]], ['product_id'], ['mime', 'encoded_image']);
        DB::table('products')->where('id', $id)->update([
            'image_url' => "/api/products/{$id}/photo?v=".hash('sha256', $image),
        ]);
    }

    private function productData(Request $request, bool $editing): array
    {
        return $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'category' => ['required', 'string', 'in:'.implode(',', self::ALLOWED_CATEGORIES)],
            'item_type' => ['nullable', 'string', 'in:satuan,paketan,perporsi'],
            'bundle_items' => ['nullable', 'array'],
            'bundle_items.*.product_id' => ['required_with:bundle_items', 'integer', 'min:1'],
            'bundle_items.*.qty' => ['required_with:bundle_items', 'integer', 'min:1', 'max:50'],
            'description' => ['nullable', 'string', 'max:500'],
            'price_m' => ['required', 'integer', 'min:0', 'max:10000000'],
            'price_l' => ['nullable', 'integer', 'min:0', 'max:10000000'],
            'stock' => [$editing ? 'nullable' : 'required', 'integer', 'min:0', 'max:100000'],
            'max_stock' => ['nullable', 'integer', 'min:1', 'max:100000'],
            'gradient' => ['nullable', 'string', 'regex:/^#[0-9A-Fa-f]{6},#[0-9A-Fa-f]{6}$/'],
            'photo' => self::PRODUCT_PHOTO_RULES,
        ]);
    }

    private function bundleItems(string $type, array $items, ?int $id = null): array
    {
        if ($type !== 'paketan') {
            return [];
        }
        if ($items === []) {
            throw ValidationException::withMessages(['bundle_items' => 'Pilih minimal satu komponen paket.']);
        }
        $products = DB::table('products')->whereIn('id', array_column($items, 'product_id'))
            ->whereIn('item_type', ['satuan', 'perporsi'])->pluck('name', 'id');
        $components = [];
        foreach ($items as $item) {
            $componentId = (int) $item['product_id'];
            if ($componentId === $id || ! $products->has($componentId)) {
                throw ValidationException::withMessages(['bundle_items' => 'Pilih menu satuan atau per pcs yang masih terdaftar.']);
            }
            $components[] = ['product_id' => $componentId, 'name' => $products[$componentId], 'qty' => (int) $item['qty']];
        }

        return $components;
    }

    private function ensureOutsideBundles(int $id): void
    {
        $bundles = DB::table('products')->where('item_type', 'paketan')->where('id', '!=', $id)->get(['name', 'bundle_items']);
        foreach ($bundles as $bundle) {
            $items = json_decode($bundle->bundle_items ?? '[]', true);
            foreach (is_array($items) ? $items : [] as $item) {
                if ((int) ($item['product_id'] ?? 0) === $id) {
                    throw ValidationException::withMessages(['product_id' => "Keluarkan menu ini dari paket {$bundle->name} terlebih dahulu."]);
                }
            }
        }
    }

    public function storeProduct(Request $request)
    {

        $data = $this->productData($request, false);

        $actorName = $this->cleanText($request->user()?->name ?? 'Admin', 100);
        $name = $this->cleanName($data['name']);
        $this->assertUniqueMenuName($name);
        $itemType = $data['item_type'] ?? 'satuan';
        if ($itemType !== 'paketan' && $this->isFoodCategory($data['category'])) {
            $itemType = 'perporsi';
        }
        $description = $this->cleanText($data['description'] ?? '', 500);
        $gradient = $data['gradient'] ?? '#D8B493,#A67C58';
        $photo = $request->file('photo');
        $stock = (int) $data['stock'];
        $maxStock = max($stock, (int) ($data['max_stock'] ?? max(60, $stock)));

        $cleanBundles = $this->bundleItems($itemType, $data['bundle_items'] ?? []);

        $id = DB::transaction(function () use ($name, $data, $itemType, $cleanBundles, $description, $stock, $maxStock, $gradient, $photo, $actorName) {
            $productId = DB::table('products')->insertGetId([
                'name' => $name,
                'category' => $itemType === 'paketan' ? 'Bundling' : $data['category'],
                'item_type' => $itemType,
                'description' => $description,
                'bundle_items' => ! empty($cleanBundles) ? json_encode($cleanBundles, JSON_UNESCAPED_UNICODE) : null,
                'price_m' => (int) $data['price_m'],
                'price_l' => (int) ($itemType === 'perporsi' ? $data['price_m'] : ($data['price_l'] ?? $data['price_m'])),
                'stock' => $stock,
                'max_stock' => $maxStock,
                'emoji' => '',
                'gradient' => $gradient,
                'active' => 1,
                'created_at' => now(),
                'updated_at' => now(),
            ]);

            DB::table('inventory_logs')->insert([
                'product_id' => $productId,
                'product_name' => $name,
                'type' => 'in',
                'qty' => $stock,
                'stock_after' => $stock,
                'note' => 'Stok awal penambahan menu baru',
                'reference' => 'NEW-ITEM',
                'actor_name' => $actorName,
                'created_at' => now(),
                'updated_at' => now(),
            ]);

            if ($photo !== null) {
                $this->saveProductPhoto($productId, $photo);
            }

            return $productId;
        });

        return response()->json([
            'success' => true,
            'id' => $id,
            'message' => 'Menu baru ditambahkan.',
        ], 201);
    }

    public function updateProduct(Request $request, int $id)
    {

        $data = $this->productData($request, true);

        $product = DB::table('products')->where('id', $id)->first();
        if (! $product) {
            return response()->json(['message' => 'Produk tidak ditemukan.'], 404);
        }

        $itemType = $data['item_type'] ?? ($product->item_type ?? 'satuan');
        if ($itemType !== 'paketan' && $this->isFoodCategory($data['category'])) {
            $itemType = 'perporsi';
        }
        $this->assertUniqueMenuName($data['name'], $id);
        if ($itemType === 'paketan' && $product->item_type !== 'paketan') {
            $this->ensureOutsideBundles($id);
        }
        $cleanBundles = $this->bundleItems($itemType, $data['bundle_items'] ?? [], $id);

        DB::transaction(function () use ($request, $id, $data, $itemType, $cleanBundles, $product) {
            DB::table('products')->where('id', $id)->update([
                'name' => $this->cleanName($data['name']),
                'category' => $itemType === 'paketan' ? 'Bundling' : $data['category'],
                'item_type' => $itemType,
                'description' => $this->cleanText($data['description'] ?? '', 500),
                'bundle_items' => $itemType === 'paketan' ? json_encode($cleanBundles, JSON_UNESCAPED_UNICODE) : null,
                'price_m' => (int) $data['price_m'],
                'price_l' => (int) ($itemType === 'perporsi' ? $data['price_m'] : ($data['price_l'] ?? $data['price_m'])),
                'max_stock' => isset($data['max_stock']) ? max(1, (int) $data['max_stock']) : ($product->max_stock ?? 60),
                'gradient' => $data['gradient'] ?? $product->gradient,
                'updated_at' => now(),
            ]);
            if ($itemType !== 'satuan') {
                DB::table('recipes')->where('product_id', $id)->delete();
            }
            if ($itemType === 'perporsi' && isset($data['stock'])) {
                $previousStock = (int) DB::table('products')->where('id', $id)->lockForUpdate()->value('stock');
                $newStock = (int) $data['stock'];
                $newMax = max($newStock, (int) ($data['max_stock'] ?? $product->max_stock ?? 60), 1);
                DB::table('products')->where('id', $id)->update(['stock' => $newStock, 'max_stock' => $newMax]);
                if ($newStock !== $previousStock) {
                    DB::table('inventory_logs')->insert([
                        'product_id' => $id, 'product_name' => $this->cleanName($data['name']).' (pcs)',
                        'type' => $newStock > $previousStock ? 'in' : 'out',
                        'qty' => abs($newStock - $previousStock), 'stock_after' => $newStock,
                        'note' => 'Atur jumlah stok makanan (pcs)', 'reference' => 'SET-PCS',
                        'actor_name' => $this->cleanText($request->user()?->name ?? 'Admin', 100),
                        'created_at' => now(), 'updated_at' => now(),
                    ]);
                }
            }
            if ($request->hasFile('photo')) {
                $this->saveProductPhoto($id, $request->file('photo'));
            }
        });

        return response()->json([
            'success' => true,
            'message' => 'Data menu diperbarui.',
        ]);
    }

    // hapus menu permanen
    public function deleteProduct(int $id)
    {
        $product = DB::table('products')->where('id', $id)->first();
        if (! $product) {
            return response()->json(['message' => 'Produk tidak ditemukan.'], 404);
        }

        DB::transaction(function () use ($id) {
            $this->ensureOutsideBundles($id);
            DB::table('recipes')->where('product_id', $id)->delete();
            DB::table('products')->where('id', $id)->delete();
        });

        return response()->json([
            'success' => true,
            'message' => "Menu \"{$product->name}\" dihapus permanen.",
        ]);
    }

    public function getIngredients()
    {

        $productsById = DB::table('products')->where('active', 1)->get()->keyBy('id');
        $recipes = DB::table('recipes')->get();
        $usedByMap = [];

        foreach ($recipes as $rec) {
            $prod = $productsById[$rec->product_id] ?? null;
            if (! $prod || $this->isPerPcsProduct($prod) || $prod->item_type === 'paketan') {
                continue;
            }
            $ingList = json_decode($rec->ingredients, true);
            if (! is_array($ingList)) {
                continue;
            }
            foreach ($ingList as $ing) {
                $key = mb_strtolower(trim($ing['name'] ?? ''));
                $amtM = (float) ($ing['amount_m'] ?? 0);
                $amtL = (float) ($ing['amount_l'] ?? $amtM);
                if ($key !== '' && ($amtM > 0 || $amtL > 0)) {
                    $usedByMap[$key][] = [
                        'product_id' => (int) $prod->id,
                        'product_name' => $prod->name,
                        'amount_m' => $amtM,
                        'amount_l' => $amtL,
                        'unit' => $ing['unit'] ?? 'ml',
                    ];
                }
            }
        }

        $rows = DB::table('ingredients_stock')->orderBy('name', 'asc')->get()->map(function ($ing) use ($usedByMap) {
            $cur = max(0, round((float) $ing->current_stock, 3));
            $max = max(0.001, $cur, round((float) $ing->max_stock, 3));
            $pct = (int) round(($cur / $max) * 100);
            $key = mb_strtolower(trim($ing->name));

            return [
                'id' => (int) $ing->id,
                'name' => $ing->name,
                'unit' => $ing->unit,
                'current_stock' => $cur,
                'max_stock' => $max,
                'stock_amount' => $cur,
                'max_amount' => $max,
                'stock_percent' => $pct,
                'is_locked' => $cur <= 0,
                'is_warning' => $cur > 0 && $pct <= 20,
                'used_by' => $usedByMap[$key] ?? [],
            ];
        });

        return response()->json(['ingredients' => $rows]);
    }

    public function restockIngredient(Request $request)
    {

        $rawAmt = $request->input('amount', $request->input('qty'));
        $request->merge(['amount' => $rawAmt]);

        $data = $request->validate([
            'ingredient_id' => ['nullable', 'integer', 'min:1', 'exists:ingredients_stock,id'],
            'name' => ['required', 'string', 'max:120'],
            'unit' => ['required', 'string', 'in:'.implode(',', self::ALLOWED_UNITS)],
            'amount' => ['required', 'decimal:0,3', 'min:0.001', 'max:1000000'],
            'mode' => ['nullable', 'string', 'in:add,set'],
            'note' => ['nullable', 'string', 'max:255'],
        ]);

        $name = $this->cleanName($data['name']);
        $qty = (float) $data['amount'];
        $mode = $data['mode'] ?? 'add';
        $actorName = $this->cleanText($request->user()?->name ?? 'Admin', 100);
        $note = $this->cleanText($data['note'] ?? '', 255) ?: ($mode === 'set' ? 'Atur stok penuh bahan baku (100%)' : 'Tambah stok bahan baku gudang');

        DB::transaction(function () use ($name, $qty, $mode, $actorName, $note, $data): void {
            $existing = isset($data['ingredient_id'])
                ? DB::table('ingredients_stock')->where('id', $data['ingredient_id'])->lockForUpdate()->first()
                : $this->namedRecord('ingredients_stock', $name);
            if ($existing && (int) ($data['ingredient_id'] ?? 0) !== (int) $existing->id) {
                throw ValidationException::withMessages([
                    'name' => ['Bahan sudah ada. Pilih bahan yang sudah ada untuk restock.'],
                ]);
            }
            if (isset($data['ingredient_id']) && (! $existing || mb_strtolower($this->cleanName($existing->name)) !== mb_strtolower($name))) {
                throw ValidationException::withMessages(['ingredient_id' => ['Bahan yang dipilih tidak sesuai dengan nama bahan.']]);
            }
            if ($existing && $data['unit'] !== $existing->unit) {
                throw ValidationException::withMessages(['unit' => ['Satuan bahan harus sama dengan bahan yang sudah terdaftar.']]);
            }

            $previous = (float) ($existing->current_stock ?? 0);
            $balance = $mode === 'set' ? $qty : round($previous + $qty, 3);
            $capacity = $mode === 'set' ? $qty : max((float) ($existing->max_stock ?? 0), $balance);
            $values = ['current_stock' => $balance, 'max_stock' => $capacity, 'updated_at' => now()];
            if ($existing) {
                $id = $existing->id;
                DB::table('ingredients_stock')->where('id', $id)->update($values);
            } else {
                $id = DB::table('ingredients_stock')->insertGetId($values + [
                    'name' => $name, 'unit' => $data['unit'], 'created_at' => now(),
                ]);
            }

            $change = round($balance - $previous, 3);
            if ($change != 0) {
                DB::table('inventory_logs')->insert([
                    'product_id' => $id,
                    'product_name' => "Bahan: {$name} ({$data['unit']})",
                    'type' => $change < 0 ? 'out' : 'in',
                    'qty' => abs($change),
                    'stock_after' => $balance,
                    'note' => $note,
                    'reference' => $mode === 'set' ? 'SET-100%' : 'RESTOCK-BAHAN',
                    'actor_name' => $actorName,
                    'created_at' => now(),
                    'updated_at' => now(),
                ]);
            }
        });

        return response()->json([
            'success' => true,
            'message' => $mode === 'set'
                ? "Kapasitas bahan {$name} diatur ke {$qty} {$data['unit']}."
                : "Stok {$name} bertambah {$qty} {$data['unit']}.",
        ]);
    }

    public function getRecipes()
    {

        $rows = DB::table('recipes')->whereIn('product_id',
            DB::table('products')
                ->where('item_type', 'satuan')
                ->whereNotIn('category', self::FOOD_CATEGORIES)
                ->select('id')
        )->orderBy('product_id', 'asc')->get();
        $recipes = $rows->map(function ($row) {
            $decoded = json_decode($row->ingredients, true);

            return [
                'id' => (int) $row->id,
                'product_id' => (int) $row->product_id,
                'prep_time' => $row->prep_time,
                'ingredients' => is_array($decoded) ? $decoded : [],
                'steps' => $row->steps ?? '',
                'barista_note' => $row->barista_note ?? '',
                'updated_at' => $row->updated_at,
            ];
        });

        return response()->json(['recipes' => $recipes]);
    }

    public function saveRecipe(Request $request)
    {

        $data = $request->validate([
            'recipe_id' => ['nullable', 'integer', 'min:1'],
            'product_id' => ['required', 'integer', 'min:1'],
            'prep_time' => ['nullable', 'string', 'max:50'],
            'ingredients' => ['required', 'array', 'min:1', 'max:40'],
            'ingredients.*.name' => ['required', 'string', 'max:120'],
            'ingredients.*.amount_m' => ['required', 'decimal:0,3', 'min:0', 'max:1000000'],
            'ingredients.*.amount_l' => ['required', 'decimal:0,3', 'min:0', 'max:1000000'],
            'ingredients.*.unit' => ['required', 'string', 'in:'.implode(',', self::ALLOWED_UNITS)],
            'steps' => ['nullable', 'string', 'max:2000'],
            'barista_note' => ['nullable', 'string', 'max:255'],
        ], [
            'ingredients.*.*.decimal' => 'Takaran harus berupa angka dengan maksimal tiga angka desimal.',
            'ingredients.*.*.min' => 'Takaran tidak boleh negatif.',
        ]);

        $productId = (int) $data['product_id'];
        $product = DB::table('products')->where('id', $productId)->first();

        if (! $product) {
            return response()->json(['message' => 'Produk tidak ditemukan.'], 404);
        }

        if ($product->item_type === 'paketan') {
            throw ValidationException::withMessages(['product_id' => 'Resep paket mengikuti komponen menu satuan.']);
        }
        if ($this->isPerPcsProduct($product)) {
            throw ValidationException::withMessages(['product_id' => ['Menu makanan / per pcs tidak memakai bahan atau resep.']]);
        }
        $existingRecipe = DB::table('recipes')->where('product_id', $productId)->first();
        if ($existingRecipe && (int) ($data['recipe_id'] ?? 0) !== (int) $existingRecipe->id) {
            throw ValidationException::withMessages(['product_id' => ['Resep sudah ada. Gunakan Ubah Resep untuk memperbaruinya.']]);
        }
        if (! $existingRecipe && isset($data['recipe_id'])) {
            throw ValidationException::withMessages(['recipe_id' => ['Resep yang akan diubah tidak ditemukan untuk menu ini.']]);
        }

        $cleanIngredients = [];
        $ingredientNames = [];
        foreach ($data['ingredients'] as $ing) {
            $name = $this->cleanName($ing['name']);
            if ($name === '' || ((float) $ing['amount_m'] === 0.0 && (float) $ing['amount_l'] === 0.0)) {
                throw ValidationException::withMessages(['ingredients' => 'Isi nama bahan dan takaran positif untuk minimal satu ukuran.']);
            }
            $key = mb_strtolower($name);
            if (isset($ingredientNames[$key])) {
                throw ValidationException::withMessages(['ingredients' => ['Bahan sudah ada dalam resep. Gunakan satu baris untuk setiap bahan.']]);
            }
            $ingredientNames[$key] = true;
            $existingIngredient = $this->namedRecord('ingredients_stock', $name);
            if ($existingIngredient && $existingIngredient->unit !== $ing['unit']) {
                throw ValidationException::withMessages(['ingredients' => ['Satuan bahan harus sama dengan bahan yang sudah terdaftar.']]);
            }
            $cleanIngredients[] = [
                'name' => $existingIngredient->name ?? $name,
                'amount_m' => (string) $ing['amount_m'],
                'amount_l' => (string) $ing['amount_l'],
                'unit' => $ing['unit'],
            ];

        }

        if (array_sum(array_column($cleanIngredients, 'amount_m')) <= 0 || array_sum(array_column($cleanIngredients, 'amount_l')) <= 0) {
            throw ValidationException::withMessages([
                'ingredients' => ['Isi minimal satu takaran positif untuk masing-masing ukuran M dan L.'],
            ]);
        }

        $prepTime = $this->cleanText($data['prep_time'] ?? '2 Menit', 50) ?: '2 Menit';
        $steps = $this->cleanText($data['steps'] ?? '', 2000);
        $baristaNote = $this->cleanText($data['barista_note'] ?? '', 255);

        DB::transaction(function () use ($productId, $data, $cleanIngredients, $prepTime, $steps, $baristaNote) {
            $product = DB::table('products')->where('id', $productId)->lockForUpdate()->first();
            if (! $product || $product->item_type === 'paketan' || $this->isPerPcsProduct($product)) {
                throw ValidationException::withMessages(['product_id' => ['Menu makanan / per pcs tidak memakai bahan atau resep.']]);
            }
            $recipe = DB::table('recipes')->where('product_id', $productId)->first();
            if ($recipe && (int) ($data['recipe_id'] ?? 0) !== (int) $recipe->id) {
                throw ValidationException::withMessages(['product_id' => ['Resep sudah ada. Gunakan Ubah Resep untuk memperbaruinya.']]);
            }
            foreach ($cleanIngredients as $ingredient) {
                if (! $this->namedRecord('ingredients_stock', $ingredient['name'])) {
                    DB::table('ingredients_stock')->insert([
                        'name' => $ingredient['name'], 'unit' => $ingredient['unit'],
                        'current_stock' => 0, 'max_stock' => 1, 'created_at' => now(), 'updated_at' => now(),
                    ]);
                }
            }
            $values = [
                'prep_time' => $prepTime,
                'ingredients' => json_encode($cleanIngredients, JSON_UNESCAPED_UNICODE),
                'steps' => $steps,
                'barista_note' => $baristaNote,
                'updated_at' => now(),
            ];
            if ($recipe) {
                DB::table('recipes')->where('id', $recipe->id)->update($values);
            } else {
                DB::table('recipes')->insert($values + ['product_id' => $productId, 'created_at' => now()]);
            }
        });

        return response()->json([
            'success' => true,
            'message' => "Resep untuk {$product->name} disimpan.",
        ]);
    }

    public function deleteRecipe(int $productId)
    {

        DB::table('recipes')->where('product_id', $productId)->delete();

        return response()->json([
            'success' => true,
            'message' => 'Resep dihapus.',
        ]);
    }

    public function restockProduct(Request $request, int $id)
    {
        $mode = (string) $request->input('mode', 'add');
        $data = $request->validate([
            'qty' => ['required', 'integer', $mode === 'set' ? 'min:0' : 'min:1', 'max:50000'],
            'mode' => ['nullable', 'string', 'in:add,set'],
            'note' => ['nullable', 'string', 'max:255'],
        ]);

        $qty = (int) $data['qty'];
        $mode = $data['mode'] ?? 'add';
        $note = $this->cleanText($data['note'] ?? '', 255) ?: ($mode === 'set' ? 'Atur stok penuh makanan (pcs)' : 'Tambah stok makanan (pcs)');
        $actorName = $this->cleanText($request->user()?->name ?? 'Admin', 100);

        $result = DB::transaction(function () use ($id, $qty, $mode, $note, $actorName) {
            $product = DB::table('products')->where('id', $id)->lockForUpdate()->first();

            if (! $product) {
                return null;
            }

            $previousStock = (int) $product->stock;
            if ($mode === 'set') {
                $newStock = $qty;
                $newMaxStock = max(1, $qty);
                $logType = $newStock >= $previousStock ? 'in' : 'out';
                $logQty = abs($newStock - $previousStock);
                $reference = 'SET-PCS';
            } else {
                $newStock = $previousStock + $qty;
                $newMaxStock = max((int) ($product->max_stock ?? 60), $newStock, 1);
                $logType = 'in';
                $logQty = $qty;
                $reference = 'RESTOCK-PCS';
            }

            DB::table('products')->where('id', $id)->update([
                'stock' => $newStock,
                'max_stock' => $newMaxStock,
                'updated_at' => now(),
            ]);

            if ($mode === 'add' || $newStock !== $previousStock) {
                DB::table('inventory_logs')->insert([
                    'product_id' => $id,
                    'product_name' => "{$product->name} (pcs)",
                    'type' => $logType,
                    'qty' => $logQty,
                    'stock_after' => $newStock,
                    'note' => $note,
                    'reference' => $reference,
                    'actor_name' => $actorName,
                    'created_at' => now(),
                    'updated_at' => now(),
                ]);
            }

            return ['stock' => $newStock, 'name' => $product->name];
        });

        if ($result === null) {
            return response()->json(['message' => 'Produk tidak ditemukan.'], 404);
        }

        return response()->json([
            'success' => true,
            'new_stock' => $result['stock'],
            'message' => $mode === 'set'
                ? "Kapasitas {$result['name']} diatur ke {$result['stock']} pcs."
                : "Stok {$result['name']} bertambah {$qty} pcs menjadi {$result['stock']} pcs.",
        ]);
    }

    public function getInventoryLogs()
    {
        $logs = DB::table('inventory_logs')
            ->orderBy('id', 'desc')
            ->limit(100)
            ->get();

        return response()->json(['logs' => $logs]);
    }

    public function getOrders(Request $request): JsonResponse
    {
        $filters = $request->validate([
            'from' => ['nullable', 'date_format:Y-m-d'],
            'to' => ['nullable', 'date_format:Y-m-d', ...($request->filled('from') ? ['after_or_equal:from'] : [])],
            'before_id' => ['nullable', 'integer', 'min:1'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:2000'],
        ]);
        $query = DB::table('orders')->orderByDesc('id');
        if (isset($filters['from'])) {
            $from = CarbonImmutable::parse($filters['from'], 'Asia/Jakarta');
            $query->where('created_at', '>=', $from->utc());
        }
        if (isset($filters['to'])) {
            $to = CarbonImmutable::parse($filters['to'], 'Asia/Jakarta');
            $query->where('created_at', '<', $to->addDay()->utc());
        }
        if (isset($filters['before_id'])) {
            $query->where('id', '<', $filters['before_id']);
        }

        $limit = (int) ($filters['per_page'] ?? 2000);
        $orders = $query->limit($limit + 1)->get();
        $hasMore = $orders->count() > $limit;
        if ($hasMore) {
            $orders->pop();
        }

        return response()->json([
            'orders' => $orders,
            'next_before_id' => $hasMore ? (int) $orders->last()->id : null,
        ]);
    }

    private function ingredientMovements(array $product, string $size, int $qty): array
    {
        $movements = [];
        foreach ($product['recipe_summary'] as $ingredient) {
            $amount = $size === 'L' ? $ingredient['amount_l'] : $ingredient['amount_m'];
            if ($amount > 0) {
                $movements[] = [
                    'ingredient_id' => $ingredient['ingredient_id'],
                    'qty' => round($amount * $qty, 3),
                ];
            }
        }

        return $movements;
    }

    // Gunakan mutasi yang sama saat menjual dan membatalkan pesanan.
    private function applyOrderStock(array $items, string $code, string $actorName, bool $restore): void
    {
        $lines = collect($items);
        $pieces = $lines->pluck('stock_movements')->collapse()->groupBy('product_id');
        $materials = $lines->flatMap(function (array $item): array {
            $detail = isset($item['qty'], $item['name'], $item['size'])
                ? "{$item['qty']}x {$item['name']} ({$item['size']})" : null;

            return array_map(fn (array $movement): array => $movement + ['detail' => $detail], $item['ingredient_movements'] ?? []);
        })->groupBy('ingredient_id');
        $type = $restore ? 'in' : 'out';
        $log = [
            'type' => $type, 'reference' => $code, 'actor_name' => $actorName,
            'created_at' => now(), 'updated_at' => now(),
        ];

        $products = DB::table('products')->whereIn('id', $pieces->keys())->orderBy('id')->lockForUpdate()->get()->keyBy('id');
        foreach ($pieces as $id => $movements) {
            $product = $products->get($id);
            if (! $product) {
                throw ValidationException::withMessages(['items' => ["Stok menu #{$id} tidak ditemukan. Transaksi tidak diubah."]]);
            }
            $qty = (int) $movements->sum('qty');
            $stock = (int) $product->stock + ($restore ? $qty : -$qty);
            if ($stock < 0) {
                throw ValidationException::withMessages(['items' => ["Stok {$product->name} tidak cukup untuk gabungan pesanan ini."]]);
            }
            DB::table('products')->where('id', $id)->update([
                'stock' => $stock, 'max_stock' => max($stock, (int) $product->max_stock), 'updated_at' => now(),
            ]);
            DB::table('inventory_logs')->insert($log + [
                'product_id' => $id, 'product_name' => $product->name.' (pcs)',
                'qty' => $qty, 'stock_after' => $stock, 'note' => $restore ? 'Void penjualan stok pcs' : 'Penjualan per pcs',
            ]);
        }

        $ingredients = DB::table('ingredients_stock')->whereIn('id', $materials->keys())->orderBy('id')->lockForUpdate()->get()->keyBy('id');
        foreach ($materials as $id => $movements) {
            $ingredient = $ingredients->get($id);
            if (! $ingredient) {
                throw ValidationException::withMessages(['items' => ["Stok bahan #{$id} tidak ditemukan. Transaksi tidak diubah."]]);
            }
            $amount = round($movements->sum('qty'), 3);
            $available = round((float) $ingredient->current_stock, 3);
            $stock = round($available + ($restore ? $amount : -$amount), 3);
            if ($stock < 0) {
                throw ValidationException::withMessages([
                    'items' => ["Stok bahan {$ingredient->name} tidak cukup untuk gabungan pesanan ini (butuh {$amount} {$ingredient->unit}, tersisa {$available} {$ingredient->unit})."],
                ]);
            }
            DB::table('ingredients_stock')->where('id', $id)->update([
                'current_stock' => $stock, 'max_stock' => max($stock, (float) $ingredient->max_stock), 'updated_at' => now(),
            ]);
            $detail = $movements->pluck('detail')->filter()->implode(', ') ?: 'bahan';
            DB::table('inventory_logs')->insert($log + [
                'product_id' => $id, 'product_name' => "Bahan: {$ingredient->name} ({$ingredient->unit})",
                'qty' => $amount, 'stock_after' => $stock,
                'note' => mb_substr(($restore ? 'Void' : 'Pemakaian')." {$detail} • {$code}", 0, 255),
            ]);
        }
    }

    public function storeOrder(Request $request)
    {

        $data = $request->validate([
            'items' => ['required', 'array', 'min:1', 'max:100'],
            'items.*.id' => ['required', 'integer', 'min:1'],
            'items.*.qty' => ['required', 'integer', 'min:1', 'max:500'],
            'items.*.size' => ['nullable', 'string', 'in:M,L'],
            'items.*.sugar' => ['nullable', 'string', 'in:'.implode(',', self::ALLOWED_SUGAR)],
            'items.*.note' => ['nullable', 'string', 'max:200'],
            'promo_code' => ['nullable', 'string', 'max:50'],
            'customer_name' => ['nullable', 'string', 'max:100'],
            'order_type' => ['nullable', 'string', 'in:dine_in,takeaway'],
            'table_number' => ['nullable', 'string', 'max:30'],
            'payment_method' => ['required', 'string', 'in:cash,qris'],
            'expected_total' => ['sometimes', 'integer', 'min:0'],
            'cash_received' => ['nullable', 'integer', 'min:0', 'max:100000000'],
        ], [
            'cash_received.integer' => 'Masukkan nominal uang tunai dalam rupiah bulat.',
        ]);

        $user = $request->user();
        $cashierId = (int) ($user?->id ?? $request->input('cashier_id', 2));
        $cashierName = $this->cleanText($user?->name ?? $request->input('cashier_name', 'Kasir Versi Kopi'), 100);
        $customerName = $this->cleanText($data['customer_name'] ?? '', 100) ?: null;
        $orderType = $data['order_type'] ?? 'dine_in';
        $tableNumber = $this->cleanText($data['table_number'] ?? '', 30) ?: null;

        return DB::transaction(function () use ($data, $cashierId, $cashierName, $customerName, $orderType, $tableNumber) {
            $enrichedMap = $this->availableProducts(app(InventoryCalculator::class)->enrich(
                DB::table('products')->where('active', 1)->orderBy('id')->lockForUpdate()->get()
            ))->keyBy('id');

            $subtotal = 0;
            $sanitizedItems = [];

            foreach ($data['items'] as $reqItem) {
                $prodId = (int) $reqItem['id'];
                $qty = (int) $reqItem['qty'];
                $size = $reqItem['size'] ?? 'M';
                $sugar = array_key_exists('sugar', $reqItem) ? $reqItem['sugar'] : null;
                $note = $this->cleanText($reqItem['note'] ?? '', 200);

                $prod = $enrichedMap[$prodId] ?? null;

                if (! $prod) {
                    throw ValidationException::withMessages([
                        'items' => ["Produk dengan ID {$prodId} tidak ditemukan atau sudah tidak aktif."],
                    ]);
                }

                if ($prod['item_type'] === 'perporsi') {
                    $size = 'M';
                    $sugar = null;
                }

                // cek kunci stok
                if ($size === 'L' ? $prod['is_locked_l'] : $prod['is_locked_m']) {
                    throw ValidationException::withMessages([
                        'items' => ["Menu {$prod['name']} ukuran {$size} terkunci karena bahan tidak cukup untuk satu porsi."],
                    ]);
                }

                $usableStock = $size === 'L' ? (int) $prod['stock_l'] : (int) $prod['stock_m'];
                if ($qty > $usableStock) {
                    throw ValidationException::withMessages([
                        'items' => ["Stok {$prod['name']} tidak mencukupi (tersedia {$usableStock} porsi yang dapat dipesan)."],
                    ]);
                }

                $unitPrice = $size === 'L' ? (int) $prod['price_l'] : (int) $prod['price_m'];
                $subtotal += $unitPrice * $qty;

                $pieces = $prod['portion_items'];
                if ($prod['item_type'] !== 'paketan' && $prod['recipe_summary'] === []) {
                    $pieces = [['product_id' => $prodId, 'qty' => 1]];
                }
                $sanitizedItems[] = [
                    'id' => (int) $prod['id'],
                    'name' => $prod['name'],
                    'category' => $prod['category'],
                    'item_type' => $prod['item_type'],
                    'size' => $size,
                    'sugar' => $sugar,
                    'note' => $note,
                    'unit_price' => $unitPrice,
                    'qty' => $qty,
                    'stock_movements' => array_map(fn (array $piece): array => [
                        'product_id' => $piece['product_id'], 'qty' => $piece['qty'] * $qty,
                    ], $pieces),
                    'ingredient_movements' => $this->ingredientMovements($prod, $size, $qty),
                ];
            }

            $discount = 0;
            $appliedPromoCode = null;
            if (isset($data['promo_code']) && $data['promo_code'] !== '') {
                $code = strtoupper($this->cleanText($data['promo_code'], 50));
                $promo = DB::table('promos')
                    ->where('code', $code)
                    ->where('active', 1)
                    ->first();

                if (! $promo) {
                    throw ValidationException::withMessages([
                        'promo_code' => ["Kode promo \"{$code}\" tidak ditemukan atau sudah tidak aktif."],
                    ]);
                }

                if ($subtotal < (int) $promo->min_subtotal) {
                    $minFmt = number_format((int) $promo->min_subtotal, 0, ',', '.');
                    throw ValidationException::withMessages([
                        'promo_code' => ["Minimal belanja untuk promo {$promo->code} adalah Rp {$minFmt}."],
                    ]);
                }

                $appliedPromoCode = $promo->code;
                if ($promo->type === 'percent') {
                    $discount = (int) round(($subtotal * (int) $promo->value) / 100);
                    if ((int) $promo->max_discount > 0 && $discount > (int) $promo->max_discount) {
                        $discount = (int) $promo->max_discount;
                    }
                } else {
                    $discount = (int) $promo->value;
                }
                $discount = min($discount, $subtotal);
            }

            $settings = DB::table('settings')->pluck('value', 'key');
            $taxPercent = max(0, min(100, (float) ($settings['tax_percent'] ?? 0)));
            $servicePercent = max(0, min(100, (float) ($settings['service_percent'] ?? 0)));

            $taxableAmount = max(0, $subtotal - $discount);
            $tax = (int) round(($taxableAmount * $taxPercent) / 100);
            $service = (int) round(($taxableAmount * $servicePercent) / 100);
            $total = max(0, $taxableAmount + $tax + $service);

            if (isset($data['expected_total']) && (int) $data['expected_total'] !== $total) {
                throw ValidationException::withMessages(['expected_total' => 'Total tagihan berubah. Periksa kembali nominal pembayaran sebelum melanjutkan.']);
            }

            $paymentMethod = $data['payment_method'];
            $cashReceived = $paymentMethod === 'cash'
                ? (int) ($data['cash_received'] ?? 0)
                : $total;

            if ($paymentMethod === 'cash' && $cashReceived < $total) {
                throw ValidationException::withMessages([
                    'cash_received' => ['Nominal uang tunai yang diterima kurang dari total tagihan.'],
                ]);
            }

            $changeAmount = $paymentMethod === 'cash' ? max(0, $cashReceived - $total) : 0;

            $createdAt = now()->toImmutable();
            $prefix = 'KS-'.$createdAt->setTimezone('Asia/Jakarta')->format('Ymd').'-';
            $lastCode = DB::table('orders')->where('code', 'like', $prefix.'%')
                ->orderByRaw('LENGTH(code) DESC')->orderByDesc('code')->value('code');
            $sequence = (int) substr((string) $lastCode, strlen($prefix)) + 1;
            $orderCode = $prefix.str_pad((string) $sequence, 3, '0', STR_PAD_LEFT);
            $this->applyOrderStock($sanitizedItems, $orderCode, $cashierName, false);

            $orderId = DB::table('orders')->insertGetId([
                'code' => $orderCode,
                'cashier_id' => $cashierId,
                'cashier_name' => $cashierName,
                'customer_name' => $customerName,
                'order_type' => $orderType,
                'table_number' => $tableNumber,
                'items' => json_encode($sanitizedItems, JSON_UNESCAPED_UNICODE),
                'subtotal' => $subtotal,
                'discount' => $discount,
                'promo_code' => $appliedPromoCode,
                'tax' => $tax,
                'service' => $service,
                'total' => $total,
                'payment_method' => $paymentMethod,
                'cash_received' => $cashReceived,
                'change_amount' => $changeAmount,
                'status' => 'paid',
                'created_at' => $createdAt,
                'updated_at' => $createdAt,
            ]);

            return response()->json([
                'success' => true,
                'order_code' => $orderCode,
                'order_id' => $orderId,
                'created_at' => $createdAt->toDateTimeString(),
                'subtotal' => $subtotal,
                'discount' => $discount,
                'tax' => $tax,
                'service' => $service,
                'total' => $total,
                'cash_received' => $cashReceived,
                'change_amount' => $changeAmount,
                'items' => $sanitizedItems,
            ], 201);
        });
    }

    // hapus bahan baku
    public function deleteIngredient(int $id)
    {

        DB::transaction(function () use ($id): void {
            $ingredient = DB::table('ingredients_stock')->where('id', $id)->lockForUpdate()->first();
            abort_if(! $ingredient, 404, 'Bahan baku tidak ditemukan.');
            $name = mb_strtolower($this->cleanName($ingredient->name));
            $recipes = DB::table('recipes')->join('products', 'products.id', '=', 'recipes.product_id')
                ->where('products.item_type', 'satuan')->get(['products.name', 'products.category', 'recipes.ingredients']);
            foreach ($recipes as $recipe) {
                if ($this->isFoodCategory($recipe->category)) {
                    continue;
                }
                foreach (json_decode($recipe->ingredients, true) ?? [] as $row) {
                    if (mb_strtolower($this->cleanName($row['name'] ?? '')) === $name) {
                        throw ValidationException::withMessages(['ingredient_id' => "Bahan masih dipakai oleh resep {$recipe->name}. Ubah resep terlebih dahulu."]);
                    }
                }
            }
            DB::table('ingredients_stock')->where('id', $id)->delete();
        });

        return response()->json([
            'success' => true,
            'message' => 'Bahan baku dihapus dari gudang.',
        ]);
    }

    // batalkan transaksi dan kembalikan stok
    public function voidOrder(Request $request, int $id)
    {
        $actorName = $this->cleanText($request->user()?->name ?? 'Admin', 100);

        return DB::transaction(function () use ($id, $actorName) {
            $order = DB::table('orders')->where('id', $id)->lockForUpdate()->first();
            if (! $order) {
                return response()->json(['message' => 'Transaksi tidak ditemukan.'], 404);
            }
            if (($order->status ?? 'paid') === 'void') {
                return response()->json(['message' => 'Transaksi ini sudah dibatalkan sebelumnya.'], 422);
            }

            $items = json_decode($order->items ?? '[]', true);
            if (! is_array($items) || ! array_is_list($items) || $items === []) {
                throw ValidationException::withMessages(['items' => ['Rincian pesanan tidak dapat dibaca. Transaksi tidak diubah.']]);
            }

            $hasMovements = isset($items[0]['ingredient_movements']);
            foreach ($items as $item) {
                if (! is_array($item) || array_key_exists('ingredient_movements', $item) !== $hasMovements) {
                    $this->incompleteStockRecord();
                }
                $pieces = $item['stock_movements'] ?? ($hasMovements ? null : []);
                $materials = $item['ingredient_movements'] ?? [];
                if (! is_array($pieces) || ! is_array($materials) || ($hasMovements && ! $materials && ! $pieces)) {
                    $this->incompleteStockRecord();
                }
            }
            if (! $hasMovements) {
                $items = $this->legacyOrderMovements($items, $order->code);
            }
            $this->validateStockReturn($items);
            $this->applyOrderStock($items, $order->code, $actorName, true);

            DB::table('orders')->where('id', $id)->update([
                'status' => 'void',
                'updated_at' => now(),
            ]);

            return response()->json([
                'success' => true,
                'message' => "Transaksi {$order->code} dibatalkan dan stok bahan baku telah dikembalikan.",
            ]);
        });
    }

    private function incompleteStockRecord(): never
    {
        throw ValidationException::withMessages(['items' => ['Catatan stok pesanan tidak lengkap. Periksa riwayat stok sebelum membatalkan transaksi.']]);
    }

    private function validateStockReturn(array $items): void
    {
        $hasReturn = false;
        foreach ($items as $item) {
            foreach (['stock_movements' => 'product_id', 'ingredient_movements' => 'ingredient_id'] as $field => $key) {
                foreach ($item[$field] ?? [] as $movement) {
                    $qty = $movement['qty'] ?? null;
                    $id = filter_var($movement[$key] ?? null, FILTER_VALIDATE_INT);
                    $precision = $key === 'product_id' ? 0 : 3;
                    if (! $id || $id < 1 || ! is_numeric($qty) || (float) $qty <= 0
                        || round((float) $qty, $precision) !== (float) $qty) {
                        $this->incompleteStockRecord();
                    }
                    $hasReturn = true;
                }
            }
        }
        if (! $hasReturn) {
            $this->incompleteStockRecord();
        }
    }

    private function legacyOrderMovements(array $items, string $code): array
    {
        // Pesanan lama belum menyimpan bahan per baris. Dahulukan catatan stok saat penjualan.
        [$materials, $pieces] = DB::table('inventory_logs')->where('reference', $code)->where('type', 'out')
            ->get(['product_id', 'product_name', 'qty'])
            ->partition(fn (object $log): bool => str_starts_with($log->product_name, 'Bahan: '));
        $recordedPieces = collect($items)->pluck('stock_movements')->collapse();
        if ($recordedPieces->isEmpty() && $pieces->isNotEmpty()) {
            $items[0]['stock_movements'] = $pieces->map(fn (object $log): array => (array) $log)->all();
            $recordedPieces = $pieces;
        }
        if ($materials->isNotEmpty()) {
            $items[] = ['ingredient_movements' => $materials->map(fn (object $log): array => [
                'ingredient_id' => $log->product_id, 'qty' => $log->qty,
            ])->all()];

            return $items;
        }

        // Tanpa log bahan, gunakan resep yang tersisa hanya untuk komponen yang tidak dijual per pcs.
        $directIds = $recordedPieces->keyBy('product_id');
        $products = app(InventoryCalculator::class)->enrich(DB::table('products')->get())->keyBy('id');
        foreach ($items as $index => $item) {
            $product = $products->get($item['id'] ?? 0);
            if (! $product) {
                if (empty($item['stock_movements'])) {
                    $this->incompleteStockRecord();
                }

                continue;
            }
            $components = $product['item_type'] === 'paketan'
                ? $product['bundle_items'] : [['product_id' => $product['id'], 'qty' => 1]];
            $items[$index]['ingredient_movements'] = [];
            foreach ($components as $component) {
                $id = $component['product_id'] ?? 0;
                if ($directIds->has($id)) {
                    continue;
                }
                if (! $products->has($id) || (int) ($item['qty'] ?? 0) < 1) {
                    $this->incompleteStockRecord();
                }
                $qty = max(1, (int) ($component['qty'] ?? 1)) * (int) $item['qty'];
                $movements = $this->ingredientMovements($products[$id], $item['size'] ?? 'M', $qty);
                if (! $movements) {
                    $this->incompleteStockRecord();
                }
                array_push($items[$index]['ingredient_movements'], ...$movements);
            }
        }

        return $items;
    }
}
