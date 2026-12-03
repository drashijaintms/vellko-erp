<?php
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Admin-Token');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

require_once __DIR__ . '/auth_guard.php';

$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'GET') {
    $payload = verifyAdminToken(getRequestAuthToken());
    if ($payload === null) {
        http_response_code(401);
        echo json_encode(['authenticated' => false, 'message' => 'Invalid or expired session']);
        exit;
    }
    echo json_encode([
        'authenticated' => true,
        'email' => $payload['email'],
        'exp' => $payload['exp']
    ]);
    exit;
}

if ($method === 'POST') {
    $raw = file_get_contents('php://input');
    $body = json_decode($raw, true);
    if (!is_array($body)) {
        http_response_code(400);
        echo json_encode(['error' => 'Invalid JSON request body']);
        exit;
    }

    $email = strtolower(trim((string)($body['email'] ?? '')));
    $password = (string)($body['password'] ?? '');

    if ($email === '' || $password === '') {
        http_response_code(400);
        echo json_encode(['error' => 'Email and password are required']);
        exit;
    }

    if (!hash_equals(strtolower(VELLKO_AUTH_EMAIL), $email) || !verifyAdminPassword($password)) {
        // Brief constant delay to mitigate brute-force guessing
        usleep(300000);
        http_response_code(401);
        echo json_encode(['error' => 'Invalid email or password']);
        exit;
    }

    $token = createAdminToken(VELLKO_AUTH_EMAIL);
    echo json_encode([
        'authenticated' => true,
        'token' => $token,
        'email' => VELLKO_AUTH_EMAIL,
        'expiresIn' => VELLKO_TOKEN_TTL
    ]);
    exit;
}

http_response_code(405);
echo json_encode(['error' => 'Method Not Allowed']);
