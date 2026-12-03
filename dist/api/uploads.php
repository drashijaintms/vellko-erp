<?php
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Admin-Token');
header('Content-Type: application/json; charset=utf-8');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

require_once __DIR__ . '/auth_guard.php';
requireAdminAuth();

$uploadDir = dirname(__DIR__) . '/uploads/';
if (!is_dir($uploadDir)) {
    echo json_encode([]);
    exit;
}

$files = scandir($uploadDir);
$images = [];

foreach ($files as $file) {
    if ($file === '.' || $file === '..') continue;
    $ext = strtolower(pathinfo($file, PATHINFO_EXTENSION));
    if (in_array($ext, ['jpg', 'jpeg', 'png', 'gif', 'webp'])) {
        $filePath = $uploadDir . $file;
        $images[] = [
            'filename' => $file,
            'url' => '/uploads/' . $file,
            'createdAt' => date('c', filemtime($filePath))
        ];
    }
}

usort($images, function($a, $b) {
    return strtotime($b['createdAt']) - strtotime($a['createdAt']);
});

echo json_encode($images);
