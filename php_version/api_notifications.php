<?php
// php_version/api_notifications.php
require_once __DIR__ . '/config.php';

if (!isset($_SESSION['user_id'])) {
    header('HTTP/1.1 401 Unauthorized');
    echo json_encode(['error' => 'not logged in']);
    exit();
}

$user_id = $_SESSION['user_id'];

header('Content-Type: application/json');

if ($_SERVER['REQUEST_METHOD'] === 'POST' && isset($_GET['action']) && $_GET['action'] === 'readall') {
    $stmt = $pdo->prepare("UPDATE notifications SET is_read = 1 WHERE user_id IS NULL OR user_id = ?");
    $stmt->execute([$user_id]);
    echo json_encode(['success' => true]);
    exit();
}

// Default action: fetch latest notifications
$stmt = $pdo->prepare("SELECT * FROM notifications WHERE (user_id IS NULL OR user_id = ?) ORDER BY created_at DESC LIMIT 15");
$stmt->execute([$user_id]);
$notis = $stmt->fetchAll();

echo json_encode($notis);
?>
