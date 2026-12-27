<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Mail\Events\MessageSending;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Symfony\Component\Mailer\Exception\TransportException;
use Tests\TestCase;

class PosWorkflowAdministrationTest extends TestCase
{
    use RefreshDatabase;

    public function test_admin_can_create_update_list_and_remove_a_staff_account(): void
    {
        $admin = User::factory()->create(['role' => 'admin']);
        Sanctum::actingAs($admin);
        $cashier = ['name' => 'Dita', 'email' => 'dita@example.test', 'role' => 'kasir'];
        $id = $this->postJson('/api/users', $cashier + ['password' => 'sample-employee-123'])
            ->assertCreated()->assertJson(['user' => $cashier])->json('user.id');

        $updated = ['name' => 'Dita Putri', 'email' => 'dita.putri@example.test', 'role' => 'kasir'];
        $this->putJson("/api/users/{$id}", $updated)->assertOk()->assertJson(['user' => ['id' => $id] + $updated]);
        $this->getJson('/api/users')->assertOk()->assertJsonCount(2, 'users')
            ->assertJsonFragment(['id' => $id] + $updated);

        $this->deleteJson("/api/users/{$id}")->assertOk()->assertJsonPath('success', true);
        $this->getJson('/api/users')->assertOk()->assertJsonCount(1, 'users')->assertJsonPath('users.0.id', $admin->id);
    }

    public function test_cashier_receives_a_password_reset_email(): void
    {
        config(['mail.default' => 'array']);
        $cashier = User::factory()->create(['role' => 'kasir', 'email' => 'kasir@example.test']);

        $this->postJson('/api/forgot-password', ['email' => $cashier->email])
            ->assertOk()->assertJsonPath('success', true)->assertJsonMissingPath('dev_code');

        $messages = Mail::mailer('array')->getSymfonyTransport()->messages();
        $this->assertSame(1, $messages->count());
        $email = $messages->first()->getOriginalMessage();
        $this->assertCount(1, $email->getTo());
        $this->assertSame($cashier->email, $email->getTo()[0]->getAddress());
        $this->assertSame('Kode pemulihan akun Versi Kopi', $email->getSubject());
        $this->assertSame(1, preg_match('/^\s*[0-9]{6}\s*$/m', $email->getTextBody()));
        $this->assertDatabaseHas('password_reset_tokens', ['email' => $cashier->email]);
    }

    public function test_mail_outage_returns_503_and_discards_the_unsent_reset_request(): void
    {
        config(['mail.default' => 'array']);
        $cashier = User::factory()->create(['role' => 'kasir']);
        Event::listen(MessageSending::class, static function (): never {
            throw new TransportException('Simulasi gangguan pengiriman email');
        });

        $this->postJson('/api/forgot-password', ['email' => $cashier->email])
            ->assertServiceUnavailable()
            ->assertExactJson(['message' => 'Layanan email belum tersedia. Coba lagi nanti atau hubungi admin.']);

        $this->assertDatabaseMissing('password_reset_tokens', ['email' => $cashier->email]);
    }

    public function test_mailer_with_a_log_fallback_returns_503_before_dispatch(): void
    {
        config(['mail.default' => 'failover', 'mail.mailers.failover.mailers' => ['array', 'log']]);
        $cashier = User::factory()->create(['role' => 'kasir']);
        Notification::fake();

        $this->postJson('/api/forgot-password', ['email' => $cashier->email])->assertServiceUnavailable();

        Notification::assertNothingSent();
        $this->assertDatabaseMissing('password_reset_tokens', ['email' => $cashier->email]);
    }

    public function test_store_identity_and_receipt_settings_reach_the_cashier(): void
    {
        Sanctum::actingAs(User::factory()->create(['role' => 'admin']));
        $logo = UploadedFile::fake()->image('kedai.png', 64, 64);
        $identity = ['store_name' => 'Kedai Jati', 'tagline' => 'Seduh setiap pagi'];
        $receipt = [
            'address' => 'Jalan Jati 8', 'receipt_footer' => 'Sampai besok!',
            'qris_merchant' => 'Kedai Jati Demo', 'custom_note' => 'Ambil di meja barista',
        ];
        $this->post('/api/settings', $identity + $receipt + ['_method' => 'PUT', 'logo' => $logo], ['Accept' => 'application/json'])
            ->assertOk()->assertJson(['settings' => $identity + $receipt]);

        $this->getJson('/api/branding')->assertOk()->assertJson($identity);
        $this->get('/api/branding/logo')->assertOk()->assertContent($logo->get());
        Sanctum::actingAs(User::factory()->create(['role' => 'kasir']));
        $this->getJson('/api/settings')->assertOk()->assertJson($identity + $receipt);
    }
}
