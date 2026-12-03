<?php
/**
 * Server-Side Admin Authentication & Token Verification Helper
 */
require_once __DIR__ . '/auth_config.php';

function getAdminSigningSecret(): string {
    $envSecret = getenv('VELLKO_AUTH_SECRET');
    if (!empty($envSecret) && strlen($envSecret) >= 32) {
        return $envSecret;
    }

    $candidates = [
        dirname(__DIR__) . '/data/.auth_secret',
        sys_get_temp_dir() . '/vellko_erp_auth_secret.key'
    ];

    foreach ($candidates as $path) {
        if (file_exists($path)) {
            $stored = trim((string)@file_get_contents($path));
            if (strlen($stored) >= 32) {
                return $stored;
            }
        }
    }

    try {
        $generated = bin2hex(random_bytes(32));
    } catch (Exception $e) {
        $generated = hash('sha256', uniqid((string)mt_rand(), true) . __FILE__);
    }

    foreach ($candidates as $path) {
        $dir = dirname($path);
        if (!is_dir($dir)) {
            @mkdir($dir, 0755, true);
        }
        if (@file_put_contents($path, $generated, LOCK_EX) !== false) {
            @chmod($path, 0600);
            return $generated;
        }
    }

    return hash('sha256', __DIR__ . VELLKO_AUTH_PASSWORD_HASH);
}

function verifyAdminPassword(string $password): bool {
    $stored = VELLKO_AUTH_PASSWORD_HASH;
    if (strpos($stored, 'pbkdf2$') === 0) {
        $parts = explode('$', $stored);
        if (count($parts) !== 4) {
            return false;
        }
        $iterations = (int)$parts[1];
        $salt = $parts[2];
        $expectedHash = $parts[3];
        $computed = bin2hex(hash_pbkdf2('sha256', $password, $salt, $iterations, 32, true));
        return hash_equals($expectedHash, $computed);
    }
    return password_verify($password, $stored);
}

function base64UrlEncode(string $data): string {
    return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
}

function base64UrlDecode(string $data) {
    $remainder = strlen($data) % 4;
    if ($remainder) {
        $data .= str_repeat('=', 4 - $remainder);
    }
    return base64_decode(strtr($data, '-_', '+/'), true);
}

function createAdminToken(string $email): string {
    $payload = json_encode([
        'email' => $email,
        'iat' => time(),
        'exp' => time() + VELLKO_TOKEN_TTL
    ]);
    $encodedPayload = base64UrlEncode($payload);
    $sig = hash_hmac('sha256', $encodedPayload, getAdminSigningSecret(), true);
    return $encodedPayload . '.' . base64UrlEncode($sig);
}

function getRequestAuthToken(): ?string {
    $authHeader = $_SERVER['HTTP_AUTHORIZATION']
        ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION']
        ?? '';

    if (empty($authHeader) && function_exists('apache_request_headers')) {
        $headers = apache_request_headers();
        if (is_array($headers)) {
            foreach ($headers as $k => $v) {
                if (strtolower((string)$k) === 'authorization') {
                    $authHeader = $v;
                    break;
                }
            }
        }
    }

    if (!empty($authHeader) && preg_match('/^Bearer\s+(.+)$/i', trim($authHeader), $m)) {
        return trim($m[1]);
    }

    if (!empty($_SERVER['HTTP_X_ADMIN_TOKEN'])) {
        return trim($_SERVER['HTTP_X_ADMIN_TOKEN']);
    }

    return null;
}

function verifyAdminToken(?string $token): ?array {
    if (empty($token) || strpos($token, '.') === false) {
        return null;
    }

    $parts = explode('.', $token, 2);
    if (count($parts) !== 2) {
        return null;
    }

    [$encodedPayload, $encodedSig] = $parts;
    $expectedSig = base64UrlEncode(hash_hmac('sha256', $encodedPayload, getAdminSigningSecret(), true));
    if (!hash_equals($expectedSig, $encodedSig)) {
        return null;
    }

    $rawPayload = base64UrlDecode($encodedPayload);
    if ($rawPayload === false) {
        return null;
    }

    $payload = json_decode($rawPayload, true);
    if (!is_array($payload) || empty($payload['email']) || empty($payload['exp'])) {
        return null;
    }

    if ((int)$payload['exp'] < time()) {
        return null;
    }

    if (strtolower((string)$payload['email']) !== strtolower(VELLKO_AUTH_EMAIL)) {
        return null;
    }

    return $payload;
}

function isAdminAuthenticated(): bool {
    return verifyAdminToken(getRequestAuthToken()) !== null;
}

function requireAdminAuth(): array {
    $payload = verifyAdminToken(getRequestAuthToken());
    if ($payload === null) {
        http_response_code(401);
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode(['error' => 'Unauthorized. Valid admin authentication is required.']);
        exit;
    }
    return $payload;
}
