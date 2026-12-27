<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\TestCase;

class WebRoutesTest extends TestCase
{
    public function test_root_identifies_the_store_api(): void
    {
        $this->get('/')->assertOk()->assertSee('Versi Kopi');
    }

    public function test_health_page_is_available(): void
    {
        $this->get('/up')->assertOk();
    }

    public function test_web_client_can_initialize_sanctum(): void
    {
        $this->get('/sanctum/csrf-cookie')->assertNoContent();
    }

    public function test_laravel_can_receive_and_stream_a_temporary_receipt(): void
    {
        config(['filesystems.disks.local.root' => storage_path('framework/testing/receipts')]);
        Storage::forgetDisk('local');
        $disk = Storage::disk('local');
        $name = Str::uuid().'.txt';
        $expiration = now()->addMinute();
        $upload = $disk->temporaryUploadUrl($name, $expiration);
        $receipt = 'Kopi susu x 1';

        try {
            $this->call('PUT', $upload['url'], content: $receipt)->assertNoContent();
            $this->get($disk->temporaryUrl($name, $expiration))->assertOk()->assertStreamedContent($receipt);
        } finally {
            $disk->delete($name);
        }
    }
}
