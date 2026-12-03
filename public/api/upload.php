<?php
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Admin-Token');
header('Content-Type: application/json; charset=utf-8');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['message' => 'Method Not Allowed']);
    exit;
}

require_once __DIR__ . '/auth_guard.php';
requireAdminAuth();

// Locate upload directory
$uploadDir = dirname(__DIR__) . '/uploads/';
if (!is_dir($uploadDir)) {
    mkdir($uploadDir, 0755, true);
}

// Check for file upload
if (!isset($_FILES['image']) || $_FILES['image']['error'] !== UPLOAD_ERR_OK) {
    $fileKey = null;
    foreach ($_FILES as $k => $v) {
        if (isset($v['error']) && $v['error'] === UPLOAD_ERR_OK) {
            $fileKey = $k;
            break;
        }
    }
    if (!$fileKey) {
        http_response_code(400);
        echo json_encode(['message' => 'No image file provided or upload error.']);
        exit;
    }
    $file = $_FILES[$fileKey];
} else {
    $file = $_FILES['image'];
}

// Enforce 10 MB max upload size
$maxBytes = 10 * 1024 * 1024;
if (empty($file['tmp_name']) || !is_uploaded_file($file['tmp_name']) || $file['size'] <= 0 || $file['size'] > $maxBytes) {
    http_response_code(400);
    echo json_encode(['message' => 'Invalid file size. Maximum allowed size is 10MB.']);
    exit;
}

// Strict MIME -> Extension mapping (no PHP, HTML, JS, SVG, or script files allowed)
$allowedMimeMap = [
    'image/jpeg' => 'jpg',
    'image/pjpeg' => 'jpg',
    'image/png' => 'png',
    'image/webp' => 'webp',
    'image/gif' => 'gif'
];

$detectedMime = '';
if (function_exists('finfo_open')) {
    $finfo = finfo_open(FILEINFO_MIME_TYPE);
    if ($finfo) {
        $detectedMime = (string)finfo_file($finfo, $file['tmp_name']);
        finfo_close($finfo);
    }
} elseif (function_exists('mime_content_type')) {
    $detectedMime = (string)mime_content_type($file['tmp_name']);
}

if (!isset($allowedMimeMap[$detectedMime])) {
    http_response_code(400);
    echo json_encode(['message' => 'Unsupported file type. Only JPG, PNG, WEBP, and GIF images are allowed.']);
    exit;
}

// Verify genuine raster image headers
$imageInfo = @getimagesize($file['tmp_name']);
if ($imageInfo === false || empty($imageInfo['mime']) || !isset($allowedMimeMap[$imageInfo['mime']])) {
    http_response_code(400);
    echo json_encode(['message' => 'Uploaded file failed image integrity verification.']);
    exit;
}

// Reject polyglot payloads containing PHP tags
$rawHead = (string)@file_get_contents($file['tmp_name'], false, null, 0, 8192);
if (preg_match('/<\?(php|=)/i', $rawHead)) {
    http_response_code(400);
    echo json_encode(['message' => 'Invalid image payload rejected.']);
    exit;
}

// Always derive final extension from verified image MIME type, never from client filename
$extension = $allowedMimeMap[$imageInfo['mime']];
$originalName = pathinfo((string)$file['name'], PATHINFO_FILENAME);

// Sanitize filename into clean slug
$cleanBase = strtolower(trim($originalName));
$cleanBase = preg_replace('/[^a-z0-9]+/i', '-', $cleanBase);
$cleanBase = trim($cleanBase, '-');
if (empty($cleanBase)) {
    $cleanBase = 'image-' . time();
}

// Avoid filename collisions
$finalName = "{$cleanBase}.{$extension}";
$counter = 1;
while (file_exists($uploadDir . $finalName)) {
    $finalName = "{$cleanBase}-{$counter}.{$extension}";
    $counter++;
}

$destination = $uploadDir . $finalName;
if (move_uploaded_file($file['tmp_name'], $destination)) {
    @chmod($destination, 0644);
    $distUploadDir = dirname(__DIR__) . '/dist/uploads/';
    if (is_dir(dirname(__DIR__) . '/dist')) {
        if (!is_dir($distUploadDir)) {
            @mkdir($distUploadDir, 0755, true);
        }
        @copy($destination, $distUploadDir . $finalName);
    }

    $url = '/uploads/' . $finalName;
    http_response_code(200);
    echo json_encode([
        'url' => $url,
        'location' => $url,
        'filename' => $finalName,
        'originalName' => basename((string)$file['name']),
        'size' => filesize($destination)
    ]);
} else {
    http_response_code(500);
    echo json_encode(['message' => 'Failed to save uploaded image to disk.']);
}
