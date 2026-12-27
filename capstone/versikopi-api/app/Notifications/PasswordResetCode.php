<?php

namespace App\Notifications;

use Illuminate\Mail\Transport\ArrayTransport;
use Illuminate\Mail\Transport\LogTransport;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;
use Illuminate\Support\Facades\Mail;
use SensitiveParameter;
use Symfony\Component\Mailer\Transport\RoundRobinTransport;
use Throwable;

class PasswordResetCode extends Notification
{
    public function __construct(#[SensitiveParameter] private readonly string $code) {}

    public static function canDeliver(string $mailer): bool
    {
        try {
            $transport = Mail::mailer($mailer)->getSymfonyTransport();
        } catch (Throwable) {
            return false;
        }

        // Laravel's default failover mailer includes a log transport.
        if ($transport instanceof RoundRobinTransport) {
            $mailers = config("mail.mailers.{$mailer}.mailers", []);

            return $mailers !== [] && collect($mailers)->every(fn (string $name): bool => self::canDeliver($name));
        }

        if ($transport instanceof ArrayTransport) {
            return app()->runningUnitTests();
        }

        return ! $transport instanceof LogTransport;
    }

    /** @return list<string> */
    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        return (new MailMessage)
            ->subject('Kode pemulihan akun Versi Kopi')
            ->greeting('Halo,')
            ->line('Gunakan kode berikut untuk mengatur ulang kata sandi Versi Kopi.')
            ->line($this->code)
            ->line('Kode ini berlaku selama 10 menit. Jangan bagikan kode ini kepada siapa pun.')
            ->line('Jika Anda tidak meminta perubahan kata sandi, abaikan email ini.')
            ->salutation('Tim Versi Kopi');
    }
}
