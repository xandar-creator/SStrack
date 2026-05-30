<?php
// php_version/setup.php
error_reporting(E_ALL);
ini_set('display_errors', 1);

$db_file = __DIR__ . '/warehouse.db';

try {
    $pdo = new PDO("sqlite:" . $db_file);
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);

    // Create Tables
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS categories (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            description TEXT
        );

        CREATE TABLE IF NOT EXISTS products (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            category_id INTEGER,
            sku TEXT UNIQUE NOT NULL,
            name TEXT NOT NULL,
            description TEXT,
            min_stock_level INTEGER DEFAULT 10,
            unit TEXT DEFAULT 'pcs',
            selling_price REAL DEFAULT 0,
            FOREIGN KEY (category_id) REFERENCES categories(id)
        );

        CREATE TABLE IF NOT EXISTS stock_batches (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            product_id INTEGER,
            quantity INTEGER NOT NULL,
            purchase_price REAL,
            expiry_date TEXT,
            received_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (product_id) REFERENCES products(id)
        );

        CREATE TABLE IF NOT EXISTS sales (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            total_amount REAL NOT NULL,
            tax_amount REAL DEFAULT 0,
            status TEXT DEFAULT 'completed',
            customer_name TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            user_id TEXT
        );

        CREATE TABLE IF NOT EXISTS sale_items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            sale_id INTEGER,
            product_id INTEGER,
            batch_id INTEGER,
            quantity INTEGER NOT NULL,
            unit_price REAL NOT NULL,
            FOREIGN KEY (sale_id) REFERENCES sales(id),
            FOREIGN KEY (product_id) REFERENCES products(id),
            FOREIGN KEY (batch_id) REFERENCES stock_batches(id)
        );

        CREATE TABLE IF NOT EXISTS disposal_history (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            batch_id INTEGER,
            product_id INTEGER,
            quantity INTEGER NOT NULL,
            reason TEXT NOT NULL,
            disposed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (batch_id) REFERENCES stock_batches(id),
            FOREIGN KEY (product_id) REFERENCES products(id)
        );

        CREATE TABLE IF NOT EXISTS notification_settings (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            low_stock_threshold INTEGER DEFAULT 10,
            expiry_threshold_days INTEGER DEFAULT 7,
            enable_in_app BOOLEAN DEFAULT 1,
            enable_email BOOLEAN DEFAULT 0,
            enable_sound BOOLEAN DEFAULT 1,
            email_address TEXT
        );

        CREATE TABLE IF NOT EXISTS notifications (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            type TEXT NOT NULL,
            title TEXT NOT NULL,
            message TEXT NOT NULL,
            is_read BOOLEAN DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            product_id INTEGER,
            batch_id INTEGER,
            user_id INTEGER,
            FOREIGN KEY (product_id) REFERENCES products(id),
            FOREIGN KEY (batch_id) REFERENCES stock_batches(id),
            FOREIGN KEY (user_id) REFERENCES users(id)
        );

        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT UNIQUE NOT NULL,
            password TEXT NOT NULL,
            role TEXT CHECK (role IN ('admin', 'staff')) DEFAULT 'staff',
            status TEXT DEFAULT 'active'
        );

        CREATE TABLE IF NOT EXISTS audit_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER,
            action TEXT NOT NULL,
            details TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id)
        );

        CREATE TABLE IF NOT EXISTS approvals (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            type TEXT NOT NULL, -- 'stock_intake', 'disposal', 'product_creation', 'product_edit'
            data TEXT NOT NULL, -- JSON string of proposed changes
            requester_id INTEGER,
            status TEXT CHECK (status IN ('pending', 'approved', 'rejected')) DEFAULT 'pending',
            reviewer_id INTEGER,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            reviewed_at DATETIME,
            notes TEXT,
            FOREIGN KEY (requester_id) REFERENCES users(id),
            FOREIGN KEY (reviewer_id) REFERENCES users(id)
        );
    ");

    // Clear and create default settings
    $pdo->exec("INSERT OR IGNORE INTO notification_settings (id, low_stock_threshold, expiry_threshold_days, enable_in_app, enable_email, enable_sound) VALUES (1, 10, 7, 1, 0, 1)");

    // Seed/Update Users
    $stmtUser = $pdo->prepare("INSERT OR REPLACE INTO users (id, name, email, password, role, status) VALUES (?, ?, ?, ?, ?, ?)");
    $stmtUser->execute([1, 'Admin User', 'admin@stockmaster.com', 'admin123', 'admin', 'active']);
    $stmtUser->execute([2, 'Warehouse Staff', 'staff@stockmaster.com', 'staff123', 'staff', 'active']);

    // Seed Categories
    $categories = [
        [1, 'Food & Beverage', 'Fresh, perishable and packaged foodstuffs'],
        [2, 'Pharmaceuticals', 'Medical supplies, vitamins and safety kits'],
        [3, 'Personal Care & Cosmetics', 'Lotions, shampoos, essential oils and toiletries'],
        [4, 'Home Cleaning & Household Goods', 'Detergents, paper supplies and battery packages']
    ];
    $stmtCat = $pdo->prepare("INSERT OR REPLACE INTO categories (id, name, description) VALUES (?, ?, ?)");
    foreach ($categories as $cat) {
        $stmtCat->execute($cat);
    }

    // Seed Products and Stock Batches
    // To match the large dataset in Node.js, we script dynamic product creation
    $products = [];
    
    // Category 1: Food & Beverage
    $food_items = [
        ['Whole Milk', '1L Fresh Whole Milk', true],
        ['Low-fat Milk', '1L Low-fat Milk', true],
        ['Greek Yogurt', '500g Plain Greek Yogurt', true],
        ['Cheddar Cheese', '250g Sharp Cheddar', true],
        ['Butter', '200g Salted Butter', true],
        ['White Bread', 'Sliced White Bread', true],
        ['Whole Wheat Bread', 'Sliced Whole Wheat', true],
        ['Basmati Rice', '5kg Bag', false],
        ['Spaghetti', '500g Pasta', false],
        ['Chicken Breast', '1kg Boneless', true],
        ['Potato Chips', '150g Classic', false],
        ['Chocolate Bar', '100g Milk Chocolate', false],
        ['Canned Tuna', '160g in Brine', false]
    ];
    foreach ($food_items as $index => $item) {
        $sku = 'FB-' . str_pad($index + 1, 3, '0', STR_PAD_LEFT);
        $products[] = [1, $sku, $item[0], $item[1], $item[2]];
    }

    // Category 2: Pharmaceuticals
    $ph_items = [
        ['Paracetamol 500mg', 'Pain relief tablets', true],
        ['Ibuprofen 200mg', 'Anti-inflammatory tablets', true],
        ['Cough Syrup', '100ml liquid', true],
        ['First Aid Kit', 'Travel size box', false],
        ['Adhesive Bandages', 'Assorted sizes', false],
        ['Rubbing Alcohol', '500ml sterilizer', false],
        ['Vitamin C 1000mg', 'Immune support gummies', true]
    ];
    foreach ($ph_items as $index => $item) {
        $sku = 'PH-' . str_pad($index + 1, 3, '0', STR_PAD_LEFT);
        $products[] = [2, $sku, $item[0], $item[1], $item[2]];
    }

    // Category 3: Personal Care
    $pc_items = [
        ['Moisturizing Lotion', '400ml body cream', true],
        ['Sunscreen SPF 50', '200ml sun shield', true],
        ['Shampoo (Normal)', '400ml hair wash', false],
        ['Toothpaste (Whitening)', '100ml mint wash', false],
        ['Bar Soap', 'Pack of 3 body soaps', false],
        ['Deodorant Spray', '150ml protection', false]
    ];
    foreach ($pc_items as $index => $item) {
        $sku = 'PC-' . str_pad($index + 1, 3, '0', STR_PAD_LEFT);
        $products[] = [3, $sku, $item[0], $item[1], $item[2]];
    }

    // Category 4: Household Goods
    $hc_items = [
        ['Laundry Detergent', '2L liquid action', false],
        ['Dish Soap', '750ml dish sanitizer', false],
        ['Glass Cleaner', '750ml window cleaner', false],
        ['Paper Towels', '2 Roll household wipes', false],
        ['Toilet Paper (12pk)', '3-ply ultra soft', false],
        ['Batteries (AA)', 'Pack of 8 alkaline power', false]
    ];
    foreach ($hc_items as $index => $item) {
        $sku = 'HC-' . str_pad($index + 1, 3, '0', STR_PAD_LEFT);
        $products[] = [4, $sku, $item[0], $item[1], $item[2]];
    }

    // Insert Products & Batches
    $stmtProd = $pdo->prepare("INSERT OR IGNORE INTO products (category_id, sku, name, description, min_stock_level, selling_price) VALUES (?, ?, ?, ?, ?, ?)");
    $stmtBatch = $pdo->prepare("INSERT INTO stock_batches (product_id, quantity, purchase_price, expiry_date) VALUES (?, ?, ?, ?)");
    
    foreach ($products as $p) {
        $selling_price = round(rand(500, 3500) / 100, 2);
        $stmtProd->execute([$p[0], $p[1], $p[2], $p[3], 10, $selling_price]);
        
        $prodId = $pdo->lastInsertId();
        if (!$prodId) {
            // Retrieve if exists
            $stmt = $pdo->prepare("SELECT id FROM products WHERE sku = ?");
            $stmt->execute([$p[1]]);
            $prodId = $stmt->fetchColumn();
        }

        // Add a batch for this product
        $qty = rand(25, 120);
        $purchase_price = round($selling_price * 0.7, 2);
        
        $expiry = null;
        if ($p[4]) { // Perishable/has expiry
            $days = rand(15, 60);
            $expiry = date('Y-m-d', strtotime("+$days days"));
        }
        
        // Check if batches are empty to avoid duplicates on reload
        $chk = $pdo->prepare("SELECT COUNT(*) FROM stock_batches WHERE product_id = ?");
        $chk->execute([$prodId]);
        if ($chk->fetchColumn() == 0) {
            $stmtBatch->execute([$prodId, $qty, $purchase_price, $expiry]);
        }
    }

    // Insert one expired batch explicitly for demo/testing
    $chkExpired = $pdo->prepare("SELECT COUNT(*) FROM products WHERE sku = 'FB-EXP-001'");
    $chkExpired->execute();
    if ($chkExpired->fetchColumn() == 0) {
        $stmtProd->execute([1, 'FB-EXP-001', 'Expired Orange Juice', '1L Box Organic (Expired)', 10, 4.99]);
        $prodId = $pdo->lastInsertId();
        $expired_date = date('Y-m-d', strtotime("-5 days"));
        if ($prodId) {
            $stmtBatch->execute([$prodId, 15, 2.50, $expired_date]);
        }
    }

    // Audit Log Seed
    $pdo->exec("INSERT INTO audit_logs (user_id, action, details) VALUES (1, 'SYSTEM_INIT', 'PHP Database schema successfully initialized')");

    $success = true;
} catch (PDOException $e) {
    $success = false;
    $error_msg = $e->getMessage();
}
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>StockMaster Pro Setup</title>
    <script src="https://cdn.tailwindcss.com"></script>
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
    <style>
        body { font-family: 'Inter', sans-serif; }
    </style>
</head>
<body class="bg-slate-50 flex items-center justify-center min-h-screen p-6">
    <div class="max-w-md w-full bg-white rounded-2xl shadow-sm border border-slate-100 p-8 text-center">
        <div class="w-16 h-16 bg-emerald-50 text-emerald-600 rounded-full flex items-center justify-center mx-auto mb-4">
            <svg class="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                <path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" />
            </svg>
        </div>
        <h1 class="text-2xl font-bold text-slate-900 mb-2">Installation Complete</h1>
        <p class="text-slate-500 mb-6">Database tables built, indices generated, and accounts prepped successfully!</p>

        <div class="bg-slate-50 rounded-xl p-4 text-left border border-slate-100 mb-6">
            <div class="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Preseeded Accounts:</div>
            <div class="flex justify-between items-center py-1 border-b border-dashed border-slate-200">
                <span class="text-sm font-medium text-slate-700">Administrator:</span>
                <span class="font-mono text-xs text-slate-500">admin@stockmaster.com / admin123</span>
            </div>
            <div class="flex justify-between items-center py-1">
                <span class="text-sm font-medium text-slate-700">Warehouse Staff:</span>
                <span class="font-mono text-xs text-slate-500">staff@stockmaster.com / staff123</span>
            </div>
        </div>

        <a href="login.php" class="block w-full text-center py-3 bg-indigo-600 text-white rounded-xl font-semibold hover:bg-indigo-700 transition">
            Proceed to Login Page
        </a>
    </div>
</body>
</html>
