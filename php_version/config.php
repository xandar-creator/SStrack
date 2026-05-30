<?php
// php_version/config.php
session_start();

// Database file path - SQLite is perfect for zero-configuration testing in VSCode!
$db_file = __DIR__ . '/warehouse.db';

try {
    $pdo = new PDO("sqlite:" . $db_file);
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    $pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
} catch (PDOException $e) {
    die("Database connection failed: " . $e->getMessage());
}

// Security Helper Functions
function require_login() {
    if (!isset($_SESSION['user_id'])) {
        header("Location: login.php");
        exit();
    }
}

function require_admin() {
    require_login();
    if ($_SESSION['user_role'] !== 'admin') {
        header("Location: dashboard.php?error=Unauthorized+access");
        exit();
    }
}

function get_current_user_id() {
    return $_SESSION['user_id'] ?? null;
}

function get_current_user_name() {
    return $_SESSION['user_name'] ?? 'Guest';
}

function get_current_user_role() {
    return $_SESSION['user_role'] ?? 'staff';
}
?>
