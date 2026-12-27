<?php

namespace Tests\Unit;

use App\Notifications\PasswordResetCode;
use PHPUnit\Framework\TestCase;

class PasswordResetCodeTest extends TestCase
{
    public function test_email_preserves_leading_zeroes_and_explains_the_code_expiry(): void
    {
        $message = (new PasswordResetCode('001234'))->toMail(new \stdClass);

        $this->assertContains('001234', $message->introLines);
        $this->assertStringContainsString('10 menit', implode(' ', $message->introLines));
    }
}
