<?php
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Admin-Token');
header('Content-Type: application/json; charset=utf-8');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

require_once __DIR__ . '/auth_guard.php';

$dbHost = 'localhost';
$dbPort = '3306';
$dbName = 'qqoophoh_vellko_erp';
$dbUser = 'qqoophoh_vellko_erp';
$dbPass = 'qqoophoh_vellko_erp';

function getContactPDO() {
    global $dbHost, $dbPort, $dbName, $dbUser, $dbPass;
    static $pdo = null;
    if ($pdo !== null) return $pdo;

    $dsnList = [
        "mysql:host={$dbHost};dbname={$dbName};charset=utf8mb4",
        "mysql:host=127.0.0.1;port={$dbPort};dbname={$dbName};charset=utf8mb4",
        "mysql:unix_socket=/var/lib/mysql/mysql.sock;dbname={$dbName};charset=utf8mb4",
        "mysql:unix_socket=/tmp/mysql.sock;dbname={$dbName};charset=utf8mb4",
        "mysql:unix_socket=/var/run/mysqld/mysqld.sock;dbname={$dbName};charset=utf8mb4"
    ];

    $options = [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ];

    foreach ($dsnList as $dsn) {
        try {
            $pdo = new PDO($dsn, $dbUser, $dbPass, $options);
            if ($pdo) break;
        } catch (Exception $e) {
            $pdo = null;
        }
    }

    if ($pdo) {
        try {
            $pdo->exec("CREATE TABLE IF NOT EXISTS inquiries (
                id BIGINT AUTO_INCREMENT PRIMARY KEY,
                fullName VARCHAR(255) NULL,
                email VARCHAR(255) NULL,
                phone VARCHAR(100) NULL,
                companyName VARCHAR(255) NULL,
                companySize VARCHAR(100) NULL,
                jobTitle VARCHAR(255) NULL,
                sourcePage VARCHAR(255) NULL,
                requirements LONGTEXT NULL,
                ipaddress VARCHAR(100) NULL,
                createdAt VARCHAR(50) NULL
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;");

            $cols = $pdo->query("SHOW COLUMNS FROM inquiries")->fetchAll(PDO::FETCH_COLUMN, 0);
            if (!in_array('ipaddress', array_map('strtolower', $cols))) {
                $pdo->exec("ALTER TABLE inquiries ADD COLUMN ipaddress VARCHAR(100) NULL AFTER requirements");
            }
        } catch (Exception $e) {}
    }

    return $pdo;
}

function getFallbackClientIp(): string {
    $candidates = [
        $_SERVER['HTTP_CF_CONNECTING_IP'] ?? '',
        $_SERVER['HTTP_X_REAL_IP'] ?? '',
        $_SERVER['HTTP_X_FORWARDED_FOR'] ?? '',
        $_SERVER['HTTP_CLIENT_IP'] ?? '',
        $_SERVER['REMOTE_ADDR'] ?? ''
    ];
    foreach ($candidates as $raw) {
        if (empty($raw)) continue;
        foreach (explode(',', (string)$raw) as $part) {
            $ip = trim($part);
            if (filter_var($ip, FILTER_VALIDATE_IP)) {
                return $ip;
            }
        }
    }
    return '';
}

$method = $_SERVER['REQUEST_METHOD'];
$path = isset($_GET['path']) ? trim($_GET['path'], '/') : '';

if ($method === 'GET') {
    requireAdminAuth();
    $pdo = getContactPDO();
    if ($pdo) {
        try {
            $stmt = $pdo->query("SELECT * FROM inquiries ORDER BY id DESC");
            $rows = $stmt->fetchAll();
            echo json_encode($rows);
            exit;
        } catch (Exception $e) {}
    }
    echo json_encode([]);
    exit;
}

if ($method === 'POST') {
    $raw = file_get_contents('php://input');
    $body = json_decode($raw, true) ?: [];
    $pdo = getContactPDO();

    $rawIp = trim((string)($body['ipaddress'] ?? $body['ipAddress'] ?? $body['ip'] ?? ''));
    $resolvedIp = filter_var($rawIp, FILTER_VALIDATE_IP) ? $rawIp : getFallbackClientIp();

    $inquiry = [
        'fullName' => $body['fullName'] ?? $body['name'] ?? '',
        'email' => $body['email'] ?? '',
        'phone' => $body['phone'] ?? '',
        'companyName' => $body['companyName'] ?? '',
        'companySize' => $body['companySize'] ?? '',
        'jobTitle' => $body['jobTitle'] ?? '',
        'sourcePage' => $body['sourcePage'] ?? '/contact',
        'requirements' => $body['requirements'] ?? $body['message'] ?? '',
        'ipaddress' => $resolvedIp,
        'createdAt' => date('c')
    ];

    if ($pdo) {
        try {
            $stmt = $pdo->prepare("INSERT INTO inquiries (fullName, email, phone, companyName, companySize, jobTitle, sourcePage, requirements, ipaddress, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
            $stmt->execute([
                $inquiry['fullName'],
                $inquiry['email'],
                $inquiry['phone'],
                $inquiry['companyName'],
                $inquiry['companySize'],
                $inquiry['jobTitle'],
                $inquiry['sourcePage'],
                $inquiry['requirements'],
                $inquiry['ipaddress'],
                $inquiry['createdAt']
            ]);
            $inquiry['id'] = (int)$pdo->lastInsertId();
        } catch (Exception $e) {}
    }

    echo json_encode(['message' => 'Inquiry received successfully', 'data' => $inquiry]);
    exit;
}

if ($method === 'DELETE') {
    requireAdminAuth();
    $id = $path ?: ($_GET['id'] ?? '');
    $pdo = getContactPDO();
    if ($pdo && !empty($id)) {
        try {
            $stmt = $pdo->prepare("DELETE FROM inquiries WHERE id = ?");
            $stmt->execute([$id]);
        } catch (Exception $e) {}
    }
    echo json_encode(['message' => 'Inquiry deleted', 'id' => $id]);
    exit;
}
