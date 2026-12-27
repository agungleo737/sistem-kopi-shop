<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

class OfficialCatalogSeeder extends Seeder
{
    public const STORE_SETTINGS = [
        'store_name' => 'Versi Kopi',
        'tagline' => '',
        'address' => 'Jl. Inpres XI No.34, RT.005/RW.008, Larangan Utara, Kec. Larangan, Kota Tangerang, Banten',
        'phone' => '089612993256',
        'receipt_footer' => 'Terima kasih telah berkunjung ke Versi Kopi.',
        'custom_note' => 'Buka setiap hari pukul 13.00 sampai 23.15 WIB.',
        'qris_merchant' => 'Versi Kopi',
    ];

    public function run(): void
    {
        if (DB::table('products')->exists() || DB::table('ingredients_stock')->exists()) {
            return;
        }

        DB::transaction(fn () => $this->seedFreshCatalog());
    }

    private function seedFreshCatalog(): void
    {
        $settings = self::STORE_SETTINGS + ['catalog_version' => 'versikopi-official-v2'];
        foreach ($settings as $key => $value) {
            DB::table('settings')->insertOrIgnore([
                'key' => $key, 'value' => $value, 'updated_at' => now(), 'created_at' => now(),
            ]);
        }

        $officialIngredients = [
            ['name' => 'Espresso House Blend', 'unit' => 'ml', 'current_stock' => 3000, 'max_stock' => 3000],
            ['name' => 'Susu Segar Pasteurisasi', 'unit' => 'ml', 'current_stock' => 9000, 'max_stock' => 9000],
            ['name' => 'Sirup Gula Aren Organik', 'unit' => 'ml', 'current_stock' => 2500, 'max_stock' => 2500],
            ['name' => 'Sirup Karamel & Butterscotch', 'unit' => 'ml', 'current_stock' => 2000, 'max_stock' => 2000],
            ['name' => 'Sirup Buah & Varian Rasa', 'unit' => 'ml', 'current_stock' => 2000, 'max_stock' => 2000],
            ['name' => 'Simple Syrup', 'unit' => 'ml', 'current_stock' => 2000, 'max_stock' => 2000],
            ['name' => 'Bubuk Pure Matcha Jepang', 'unit' => 'gr', 'current_stock' => 500, 'max_stock' => 500],
            ['name' => 'Seduhan Teh Hitam', 'unit' => 'ml', 'current_stock' => 6000, 'max_stock' => 6000],
            ['name' => 'Air Mineral', 'unit' => 'ml', 'current_stock' => 9000, 'max_stock' => 9000],
            ['name' => 'Es Batu Kristal', 'unit' => 'gr', 'current_stock' => 10000, 'max_stock' => 10000],
        ];

        foreach ($officialIngredients as $ing) {
            DB::table('ingredients_stock')->insert(array_merge($ing, [
                'created_at' => now(),
                'updated_at' => now(),
            ]));
        }

        // daftar menu satuan resmi dari daftar harga dan foto produk
        $satuanMenus = [
            // Signature & Coffee
            [
                'name' => 'Kopi Susu Versi (Aren Smooth)',
                'category' => 'Signature',
                'description' => 'Espresso, susu segar, dan gula aren.',
                'price_m' => 15000,
                'price_l' => 18000,
                'gradient' => '#D8B493,#A67C58',
                'image_url' => '/products/kopi-susu-versi.jpg',
                'prep_time' => '2 Menit',
                'ingredients' => [
                    ['name' => 'Espresso House Blend', 'amount_m' => '30', 'amount_l' => '45', 'unit' => 'ml'],
                    ['name' => 'Susu Segar Pasteurisasi', 'amount_m' => '120', 'amount_l' => '160', 'unit' => 'ml'],
                    ['name' => 'Sirup Gula Aren Organik', 'amount_m' => '25', 'amount_l' => '35', 'unit' => 'ml'],
                    ['name' => 'Es Batu Kristal', 'amount_m' => '90', 'amount_l' => '120', 'unit' => 'gr'],
                ],
                'steps' => "1. Tuang sirup gula aren di dasar cup.\n2. Masukkan es batu dan susu segar dingin.\n3. Tuang shot espresso di bagian atas.",
                'note' => 'Aduk agar gula aren tercampur rata.',
            ],
            [
                'name' => 'Kopi Susu Temu (Aren Temu)',
                'category' => 'Signature',
                'description' => 'Espresso dengan susu dan gula aren beraroma rempah.',
                'price_m' => 14000,
                'price_l' => 17000,
                'gradient' => '#C4A484,#8A684C',
                'image_url' => '/products/aren-temu.jpg',
                'prep_time' => '2 Menit',
                'ingredients' => [
                    ['name' => 'Espresso House Blend', 'amount_m' => '30', 'amount_l' => '45', 'unit' => 'ml'],
                    ['name' => 'Susu Segar Pasteurisasi', 'amount_m' => '120', 'amount_l' => '160', 'unit' => 'ml'],
                    ['name' => 'Sirup Gula Aren Organik', 'amount_m' => '25', 'amount_l' => '35', 'unit' => 'ml'],
                    ['name' => 'Es Batu Kristal', 'amount_m' => '90', 'amount_l' => '120', 'unit' => 'gr'],
                ],
                'steps' => "1. Siapkan sirup gula aren khas Temu di dasar cup.\n2. Tambahkan es batu dan susu segar.\n3. Tuang espresso segar.",
                'note' => 'Aroma gula aren dan rempah.',
            ],
            [
                'name' => 'Kopi Susu Java Latte',
                'category' => 'Coffee',
                'description' => 'Kopi susu dengan rasa espresso yang lebih kuat.',
                'price_m' => 12000,
                'price_l' => 15000,
                'gradient' => '#D2B49C,#98765C',
                'image_url' => '/products/java-latte.jpg',
                'prep_time' => '2 Menit',
                'ingredients' => [
                    ['name' => 'Espresso House Blend', 'amount_m' => '35', 'amount_l' => '50', 'unit' => 'ml'],
                    ['name' => 'Susu Segar Pasteurisasi', 'amount_m' => '120', 'amount_l' => '150', 'unit' => 'ml'],
                    ['name' => 'Simple Syrup', 'amount_m' => '15', 'amount_l' => '20', 'unit' => 'ml'],
                    ['name' => 'Es Batu Kristal', 'amount_m' => '90', 'amount_l' => '120', 'unit' => 'gr'],
                ],
                'steps' => "1. Campurkan espresso dengan simple syrup.\n2. Masukkan es batu dan susu segar hingga penuh.",
                'note' => 'Rasa kopi kuat dengan tekstur lembut.',
            ],
            [
                'name' => 'Kopi Susu Hazelnut',
                'category' => 'Coffee',
                'description' => 'Kopi susu dengan aroma hazelnut.',
                'price_m' => 16000,
                'price_l' => 19000,
                'gradient' => '#DFC39D,#A88558',
                'image_url' => '/products/kopi-hazelnut.jpg',
                'prep_time' => '2 Menit',
                'ingredients' => [
                    ['name' => 'Espresso House Blend', 'amount_m' => '30', 'amount_l' => '45', 'unit' => 'ml'],
                    ['name' => 'Susu Segar Pasteurisasi', 'amount_m' => '120', 'amount_l' => '160', 'unit' => 'ml'],
                    ['name' => 'Sirup Buah & Varian Rasa', 'amount_m' => '25', 'amount_l' => '35', 'unit' => 'ml'],
                    ['name' => 'Es Batu Kristal', 'amount_m' => '90', 'amount_l' => '120', 'unit' => 'gr'],
                ],
                'steps' => "1. Tuang sirup hazelnut ke dalam cup.\n2. Tambahkan es batu dan susu segar.\n3. Tuang shot espresso di atasnya.",
                'note' => 'Aroma hazelnut lebih terasa saat dingin.',
            ],
            [
                'name' => 'Kopi Susu Butterscotch',
                'category' => 'Coffee',
                'description' => 'Kopi susu dengan sirup butterscotch.',
                'price_m' => 16000,
                'price_l' => 19000,
                'gradient' => '#E4BE8E,#B8864B',
                'image_url' => '/products/kopi-butterscotch.jpg',
                'prep_time' => '2.5 Menit',
                'ingredients' => [
                    ['name' => 'Espresso House Blend', 'amount_m' => '30', 'amount_l' => '45', 'unit' => 'ml'],
                    ['name' => 'Susu Segar Pasteurisasi', 'amount_m' => '120', 'amount_l' => '160', 'unit' => 'ml'],
                    ['name' => 'Sirup Karamel & Butterscotch', 'amount_m' => '25', 'amount_l' => '35', 'unit' => 'ml'],
                    ['name' => 'Es Batu Kristal', 'amount_m' => '90', 'amount_l' => '120', 'unit' => 'gr'],
                ],
                'steps' => "1. Beri drizzle saus butterscotch di dinding cup.\n2. Tuang es batu dan susu segar.\n3. Tambahkan espresso di atasnya.",
                'note' => 'Rasa manis dengan aroma mentega.',
            ],
            [
                'name' => 'Kopi Caramel',
                'category' => 'Coffee',
                'description' => 'Espresso, susu segar, dan karamel.',
                'price_m' => 16000,
                'price_l' => 19000,
                'gradient' => '#D8B493,#A67C58',
                'image_url' => '/products/kopi-caramel.jpg',
                'prep_time' => '2.5 Menit',
                'ingredients' => [
                    ['name' => 'Espresso House Blend', 'amount_m' => '30', 'amount_l' => '45', 'unit' => 'ml'],
                    ['name' => 'Susu Segar Pasteurisasi', 'amount_m' => '120', 'amount_l' => '160', 'unit' => 'ml'],
                    ['name' => 'Sirup Karamel & Butterscotch', 'amount_m' => '25', 'amount_l' => '35', 'unit' => 'ml'],
                    ['name' => 'Es Batu Kristal', 'amount_m' => '90', 'amount_l' => '120', 'unit' => 'gr'],
                ],
                'steps' => "1. Tuang sirup karamel pada dasar dan dinding cup.\n2. Masukkan es batu dan susu segar.\n3. Tuang shot espresso.",
                'note' => 'Rasa karamel manis dengan espresso yang kuat.',
            ],
            [
                'name' => 'Versinya Salted Caramel',
                'category' => 'Signature',
                'description' => 'Kopi susu dengan karamel asin.',
                'price_m' => 16000,
                'price_l' => 19000,
                'gradient' => '#D2B49C,#98765C',
                'image_url' => '/products/salted-caramel.jpg',
                'prep_time' => '2.5 Menit',
                'ingredients' => [
                    ['name' => 'Espresso House Blend', 'amount_m' => '30', 'amount_l' => '45', 'unit' => 'ml'],
                    ['name' => 'Susu Segar Pasteurisasi', 'amount_m' => '120', 'amount_l' => '160', 'unit' => 'ml'],
                    ['name' => 'Sirup Karamel & Butterscotch', 'amount_m' => '25', 'amount_l' => '35', 'unit' => 'ml'],
                    ['name' => 'Es Batu Kristal', 'amount_m' => '90', 'amount_l' => '120', 'unit' => 'gr'],
                ],
                'steps' => "1. Campurkan salted caramel di dasar cup.\n2. Masukkan es batu, susu segar, dan espresso di bagian atas.",
                'note' => 'Rasa asin menyeimbangkan manisnya karamel.',
            ],
            [
                'name' => 'Americano',
                'category' => 'Coffee',
                'description' => 'Espresso dengan air mineral dan es.',
                'price_m' => 12000,
                'price_l' => 15000,
                'gradient' => '#B8967A,#7B5B43',
                'image_url' => '/products/americano.jpg',
                'prep_time' => '1.5 Menit',
                'ingredients' => [
                    ['name' => 'Espresso House Blend', 'amount_m' => '30', 'amount_l' => '60', 'unit' => 'ml'],
                    ['name' => 'Air Mineral', 'amount_m' => '150', 'amount_l' => '180', 'unit' => 'ml'],
                    ['name' => 'Es Batu Kristal', 'amount_m' => '80', 'amount_l' => '110', 'unit' => 'gr'],
                ],
                'steps' => "1. Tuang air mineral dingin dan es batu ke dalam cup.\n2. Ekstrak espresso segar di atasnya.",
                'note' => 'Rasa ringan dengan aroma kopi.',
            ],
            [
                'name' => 'Versi Ramu',
                'category' => 'Signature',
                'description' => 'Americano dengan rasa anggur hijau, apel, dan madu.',
                'price_m' => 15000,
                'price_l' => 18000,
                'gradient' => '#B7C6A5,#7A9068',
                'image_url' => '/products/versi-ramu.jpg',
                'prep_time' => '2 Menit',
                'ingredients' => [
                    ['name' => 'Espresso House Blend', 'amount_m' => '30', 'amount_l' => '45', 'unit' => 'ml'],
                    ['name' => 'Sirup Buah & Varian Rasa', 'amount_m' => '25', 'amount_l' => '35', 'unit' => 'ml'],
                    ['name' => 'Air Mineral', 'amount_m' => '120', 'amount_l' => '150', 'unit' => 'ml'],
                    ['name' => 'Es Batu Kristal', 'amount_m' => '90', 'amount_l' => '120', 'unit' => 'gr'],
                ],
                'steps' => "1. Tuang sirup anggur hijau & apel di dasar cup.\n2. Masukkan es batu dan air mineral.\n3. Tuang espresso secara perlahan agar terbentuk gradasi layer.",
                'note' => 'Aroma buah terasa pada Americano.',
            ],
            [
                'name' => 'Versi Rindu',
                'category' => 'Signature',
                'description' => 'Kopi susu dengan rasa gurih dan tekstur lembut.',
                'price_m' => 15000,
                'price_l' => 18000,
                'gradient' => '#DFC39D,#A88558',
                'image_url' => '/products/versi-rindu.jpg',
                'prep_time' => '2 Menit',
                'ingredients' => [
                    ['name' => 'Espresso House Blend', 'amount_m' => '30', 'amount_l' => '45', 'unit' => 'ml'],
                    ['name' => 'Susu Segar Pasteurisasi', 'amount_m' => '130', 'amount_l' => '170', 'unit' => 'ml'],
                    ['name' => 'Sirup Karamel & Butterscotch', 'amount_m' => '20', 'amount_l' => '30', 'unit' => 'ml'],
                    ['name' => 'Es Batu Kristal', 'amount_m' => '90', 'amount_l' => '120', 'unit' => 'gr'],
                ],
                'steps' => "1. Racik susu segar dengan sirup gurih creamy.\n2. Tambahkan es batu dan tuang shot espresso di atasnya.",
                'note' => 'Tekstur lebih kental dan gurih daripada kopi susu biasa.',
            ],
            [
                'name' => 'Matcha Coffee',
                'category' => 'Signature',
                'description' => 'Matcha dengan lapisan Americano.',
                'price_m' => 16000,
                'price_l' => 19000,
                'gradient' => '#B7C6A5,#7A9068',
                'image_url' => '/products/matcha-coffee.jpg',
                'prep_time' => '2.5 Menit',
                'ingredients' => [
                    ['name' => 'Espresso House Blend', 'amount_m' => '30', 'amount_l' => '45', 'unit' => 'ml'],
                    ['name' => 'Bubuk Pure Matcha Jepang', 'amount_m' => '5', 'amount_l' => '7', 'unit' => 'gr'],
                    ['name' => 'Susu Segar Pasteurisasi', 'amount_m' => '100', 'amount_l' => '130', 'unit' => 'ml'],
                    ['name' => 'Es Batu Kristal', 'amount_m' => '90', 'amount_l' => '120', 'unit' => 'gr'],
                ],
                'steps' => "1. Siapkan base espresso dan es batu di bagian bawah cup.\n2. Whisk matcha bersama susu segar lalu tuang perlahan di bagian atas.",
                'note' => 'Lapisan matcha di atas kopi.',
            ],

            // Non-Coffee
            [
                'name' => 'Green Tea Latte (Matcha Latte)',
                'category' => 'Non-Coffee',
                'description' => 'Matcha dengan susu segar.',
                'price_m' => 15000,
                'price_l' => 18000,
                'gradient' => '#B7C6A5,#7A9068',
                'image_url' => '/products/green-tea-latte.jpg',
                'prep_time' => '2.5 Menit',
                'ingredients' => [
                    ['name' => 'Bubuk Pure Matcha Jepang', 'amount_m' => '5', 'amount_l' => '7', 'unit' => 'gr'],
                    ['name' => 'Susu Segar Pasteurisasi', 'amount_m' => '130', 'amount_l' => '170', 'unit' => 'ml'],
                    ['name' => 'Simple Syrup', 'amount_m' => '15', 'amount_l' => '20', 'unit' => 'ml'],
                    ['name' => 'Es Batu Kristal', 'amount_m' => '90', 'amount_l' => '120', 'unit' => 'gr'],
                ],
                'steps' => "1. Larutkan bubuk matcha dengan air hangat menggunakan chasen.\n2. Tuang es batu, simple syrup, dan susu segar ke dalam cup.\n3. Tuang matcha di bagian atas.",
                'note' => 'Warna hijau dengan tekstur susu yang lembut.',
            ],
            [
                'name' => 'Lychee Tea',
                'category' => 'Non-Coffee',
                'description' => 'Teh dingin dengan rasa leci.',
                'price_m' => 15000,
                'price_l' => 18000,
                'gradient' => '#E2A3A3,#B46A74',
                'image_url' => '/products/ice-black-tea.jpg',
                'prep_time' => '1.5 Menit',
                'ingredients' => [
                    ['name' => 'Seduhan Teh Hitam', 'amount_m' => '150', 'amount_l' => '200', 'unit' => 'ml'],
                    ['name' => 'Sirup Buah & Varian Rasa', 'amount_m' => '25', 'amount_l' => '35', 'unit' => 'ml'],
                    ['name' => 'Es Batu Kristal', 'amount_m' => '90', 'amount_l' => '120', 'unit' => 'gr'],
                ],
                'steps' => "1. Campurkan teh hitam dingin dengan sirup leci.\n2. Masukkan es batu kristal dan aduk rata.",
                'note' => 'Rasa manis dan ringan.',
            ],
            [
                'name' => 'Lemon Tea',
                'category' => 'Non-Coffee',
                'description' => 'Teh dingin dengan rasa lemon.',
                'price_m' => 8000,
                'price_l' => 11000,
                'gradient' => '#E5C585,#B38E46',
                'image_url' => '/products/ice-black-tea.jpg',
                'prep_time' => '1.5 Menit',
                'ingredients' => [
                    ['name' => 'Seduhan Teh Hitam', 'amount_m' => '150', 'amount_l' => '200', 'unit' => 'ml'],
                    ['name' => 'Sirup Buah & Varian Rasa', 'amount_m' => '20', 'amount_l' => '30', 'unit' => 'ml'],
                    ['name' => 'Es Batu Kristal', 'amount_m' => '90', 'amount_l' => '120', 'unit' => 'gr'],
                ],
                'steps' => "1. Tuang teh hitam dan konsentrat lemon segar.\n2. Tambahkan es batu kristal hingga penuh.",
                'note' => 'Teh lemon dapat disajikan bersama paket hemat.',
            ],
            [
                'name' => 'Thai Tea',
                'category' => 'Non-Coffee',
                'description' => 'Teh Thailand dengan susu.',
                'price_m' => 15000,
                'price_l' => 18000,
                'gradient' => '#E4BE8E,#B8864B',
                'image_url' => '/products/aren-temu.jpg',
                'prep_time' => '2 Menit',
                'ingredients' => [
                    ['name' => 'Seduhan Teh Hitam', 'amount_m' => '120', 'amount_l' => '160', 'unit' => 'ml'],
                    ['name' => 'Susu Segar Pasteurisasi', 'amount_m' => '60', 'amount_l' => '80', 'unit' => 'ml'],
                    ['name' => 'Simple Syrup', 'amount_m' => '15', 'amount_l' => '20', 'unit' => 'ml'],
                    ['name' => 'Es Batu Kristal', 'amount_m' => '90', 'amount_l' => '120', 'unit' => 'gr'],
                ],
                'steps' => "1. Campurkan seduhan teh pekat dengan susu dan simple syrup.\n2. Tuang ke dalam cup berisi es batu.",
                'note' => 'Aroma rempah dan susu.',
            ],
            [
                'name' => 'Ice Black Tea',
                'category' => 'Non-Coffee',
                'description' => 'Teh hitam dengan es.',
                'price_m' => 5000,
                'price_l' => 8000,
                'gradient' => '#C89D94,#8D625A',
                'image_url' => '/products/ice-black-tea.jpg',
                'prep_time' => '1 Menit',
                'ingredients' => [
                    ['name' => 'Seduhan Teh Hitam', 'amount_m' => '180', 'amount_l' => '220', 'unit' => 'ml'],
                    ['name' => 'Simple Syrup', 'amount_m' => '15', 'amount_l' => '20', 'unit' => 'ml'],
                    ['name' => 'Es Batu Kristal', 'amount_m' => '90', 'amount_l' => '120', 'unit' => 'gr'],
                ],
                'steps' => "1. Siapkan es batu kristal di dalam cup.\n2. Tuang seduhan teh hitam segar dan simple syrup.",
                'note' => 'Teh hitam dingin.',
            ],

            // Snack (dijual per pcs tanpa resep)
            [
                'name' => 'Cireng Isi Ayam (5 pcs)',
                'category' => 'Snack',
                'item_type' => 'perporsi',
                'description' => 'Lima cireng isi ayam suwir dengan saus sambal.',
                'price_m' => 10000,
                'price_l' => 10000,
                'gradient' => '#E4BE8E,#B8864B',
                'image_url' => '/products/cireng-ayam.jpg',
            ],
            [
                'name' => 'Dimsum Keju (4 pcs)',
                'category' => 'Snack',
                'item_type' => 'perporsi',
                'description' => 'Empat dimsum isi keju dengan saus.',
                'price_m' => 13000,
                'price_l' => 13000,
                'gradient' => '#E5C585,#B38E46',
                'image_url' => '/products/dimsum-keju.jpg',
            ],
            [
                'name' => 'French Fries (Kentang Kecil)',
                'category' => 'Snack',
                'item_type' => 'perporsi',
                'description' => 'Kentang goreng potongan kecil.',
                'price_m' => 8000,
                'price_l' => 8000,
                'gradient' => '#E5C585,#B38E46',
                'image_url' => '/products/french-fries.jpg',
            ],
            [
                'name' => 'Kentang Potong Gede (Crinkle Cut)',
                'category' => 'Snack',
                'item_type' => 'perporsi',
                'description' => 'Kentang goreng potongan tebal bergelombang.',
                'price_m' => 10000,
                'price_l' => 10000,
                'gradient' => '#E4BE8E,#B8864B',
                'image_url' => '/products/kentang-crinkle.jpg',
            ],
            [
                'name' => 'Burger',
                'category' => 'Snack',
                'item_type' => 'perporsi',
                'description' => 'Burger dengan selada, timun, dan saus.',
                'price_m' => 10000,
                'price_l' => 10000,
                'gradient' => '#D8B493,#A67C58',
                'image_url' => '/products/burger.jpg',
            ],
        ];

        $productIdsByName = [];
        foreach ($satuanMenus as $m) {
            $itemType = $m['item_type'] ?? 'satuan';
            $prodId = DB::table('products')->insertGetId([
                'name' => $m['name'],
                'category' => $m['category'],
                'item_type' => $itemType,
                'description' => $m['description'],
                'bundle_items' => null,
                'price_m' => $m['price_m'],
                'price_l' => $itemType === 'perporsi' ? $m['price_m'] : $m['price_l'],
                'stock' => 60,
                'max_stock' => 60,
                'emoji' => '',
                'gradient' => $m['gradient'],
                'image_url' => $m['image_url'],
                'active' => 1,
                'created_at' => now(),
                'updated_at' => now(),
            ]);

            $productIdsByName[$m['name']] = $prodId;

            if ($itemType !== 'perporsi' && ! empty($m['ingredients'])) {
                DB::table('recipes')->insert([
                    'product_id' => $prodId,
                    'prep_time' => $m['prep_time'],
                    'ingredients' => json_encode($m['ingredients'], JSON_UNESCAPED_UNICODE),
                    'steps' => $m['steps'],
                    'barista_note' => $m['note'],
                    'created_at' => now(),
                    'updated_at' => now(),
                ]);
            }
        }

        // daftar menu paketan resmi dari daftar harga
        $burgerId = $productIdsByName['Burger'] ?? null;
        $friesId = $productIdsByName['French Fries (Kentang Kecil)'] ?? null;
        $blackTeaId = $productIdsByName['Ice Black Tea'] ?? null;
        $lemonTeaId = $productIdsByName['Lemon Tea'] ?? null;
        $javaLatteId = $productIdsByName['Kopi Susu Java Latte'] ?? null;
        $arenTemuId = $productIdsByName['Kopi Susu Temu (Aren Temu)'] ?? null;

        $paketanMenus = [
            [
                'name' => 'Paket Hemat Burger + French Fries',
                'description' => 'Burger dan kentang goreng dengan saus sambal dan keju.',
                'price_m' => 15000,
                'price_l' => 18000,
                'gradient' => '#D8B493,#A67C58',
                'image_url' => '/products/paket-burger-kentang.jpg',
                'items' => [
                    ['product_id' => $burgerId, 'name' => 'Burger', 'qty' => 1],
                    ['product_id' => $friesId, 'name' => 'French Fries (Kentang Kecil)', 'qty' => 1],
                ],
            ],
            [
                'name' => 'Paket Hemat Ice Black Tea',
                'description' => 'Burger, kentang goreng, dan es teh hitam.',
                'price_m' => 20000,
                'price_l' => 23000,
                'gradient' => '#C89D94,#8D625A',
                'image_url' => '/products/paket-hemat-tea.jpg',
                'items' => [
                    ['product_id' => $burgerId, 'name' => 'Burger', 'qty' => 1],
                    ['product_id' => $friesId, 'name' => 'French Fries (Kentang Kecil)', 'qty' => 1],
                    ['product_id' => $blackTeaId, 'name' => 'Ice Black Tea', 'qty' => 1],
                ],
            ],
            [
                'name' => 'Paket Hemat Lemon Tea',
                'description' => 'Burger, kentang goreng, dan teh lemon.',
                'price_m' => 23000,
                'price_l' => 26000,
                'gradient' => '#E5C585,#B38E46',
                'image_url' => '/products/paket-hemat-tea.jpg',
                'items' => [
                    ['product_id' => $burgerId, 'name' => 'Burger', 'qty' => 1],
                    ['product_id' => $friesId, 'name' => 'French Fries (Kentang Kecil)', 'qty' => 1],
                    ['product_id' => $lemonTeaId, 'name' => 'Lemon Tea', 'qty' => 1],
                ],
            ],
            [
                'name' => 'Paket Hemat Kopi Java',
                'description' => 'Burger, kentang goreng, dan Kopi Susu Java Latte.',
                'price_m' => 27000,
                'price_l' => 30000,
                'gradient' => '#C4A484,#8A684C',
                'image_url' => '/products/paket-hemat-kopi-java.jpg',
                'items' => [
                    ['product_id' => $burgerId, 'name' => 'Burger', 'qty' => 1],
                    ['product_id' => $friesId, 'name' => 'French Fries (Kentang Kecil)', 'qty' => 1],
                    ['product_id' => $javaLatteId, 'name' => 'Kopi Susu Java Latte', 'qty' => 1],
                ],
            ],
            [
                'name' => 'Bundling Kentang + Kopi Temu',
                'description' => 'Kentang goreng dan Kopi Susu Temu.',
                'price_m' => 22000,
                'price_l' => 25000,
                'gradient' => '#D2B49C,#98765C',
                'image_url' => '/products/paket-kentang-kopi-temu.jpg',
                'items' => [
                    ['product_id' => $friesId, 'name' => 'French Fries (Kentang Kecil)', 'qty' => 1],
                    ['product_id' => $arenTemuId, 'name' => 'Kopi Susu Temu (Aren Temu)', 'qty' => 1],
                ],
            ],
            [
                'name' => 'Versinya Teman Dirumah Berlima (Java Latte 5)',
                'description' => 'Lima gelas Kopi Susu Java Latte.',
                'price_m' => 60000,
                'price_l' => 72000,
                'gradient' => '#D8B493,#A67C58',
                'image_url' => '/products/java-latte-5cup.jpg',
                'items' => [
                    ['product_id' => $javaLatteId, 'name' => 'Kopi Susu Java Latte', 'qty' => 5],
                ],
            ],
        ];

        foreach ($paketanMenus as $b) {
            DB::table('products')->insert([
                'name' => $b['name'],
                'category' => 'Bundling',
                'item_type' => 'paketan',
                'description' => $b['description'],
                'bundle_items' => json_encode($b['items'], JSON_UNESCAPED_UNICODE),
                'price_m' => $b['price_m'],
                'price_l' => $b['price_l'],
                'stock' => 30,
                'max_stock' => 30,
                'emoji' => '',
                'gradient' => $b['gradient'],
                'image_url' => $b['image_url'],
                'active' => 1,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }
    }
}
