<?php
// php_version/header.php
require_once __DIR__ . '/config.php';
require_login();

$user_role = get_current_user_role();
$user_name = get_current_user_name();
$user_id = get_current_user_id();

// Fetch notification count
$count_stmt = $pdo->prepare("SELECT COUNT(*) FROM notifications WHERE (user_id IS NULL OR user_id = ?) AND is_read = 0");
$count_stmt->execute([$user_id]);
$unread_count = $count_stmt->fetchColumn();

// Fetch settings
$set_stmt = $pdo->query("SELECT * FROM notification_settings WHERE id = 1");
$settings = $set_stmt->fetch();
$enable_sound = $settings['enable_sound'] ?? 1;

// Prepare active indicators for active menu items
$current_page = basename($_SERVER['PHP_SELF']);
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>StockMaster Pro - Warehouse & Inventory Dashboard</title>
    <!-- Tailwind CSS CDN -->
    <script src="https://cdn.tailwindcss.com"></script>
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap" rel="stylesheet">
    <style>
        body { font-family: 'Inter', sans-serif; }
        .font-mono { font-family: 'JetBrains Mono', monospace; }
    </style>
</head>
<body class="bg-slate-50 text-slate-900 min-h-screen flex flex-col md:flex-row">
    <!-- Sidebar Navigation -->
    <aside class="w-full md:w-64 bg-slate-900 text-white shrink-0 flex flex-col min-h-screen">
        <!-- Logo Header -->
        <div class="p-6 border-b border-slate-800 flex items-center justify-between">
            <div class="flex items-center space-x-3">
                <div class="w-8 h-8 rounded-lg bg-indigo-500 flex items-center justify-center font-bold text-lg text-white">S</div>
                <span class="font-bold tracking-tight text-lg">StockMaster Pro</span>
            </div>
            <span class="md:hidden text-xs bg-indigo-500/10 text-indigo-400 px-2 py-0.5 rounded font-mono uppercase"><?php echo htmlspecialchars($user_role); ?></span>
        </div>

        <!-- Logged in User Indicator -->
        <div class="p-4 border-b border-slate-800/80 bg-slate-950/20 text-xs flex items-center space-x-3">
            <div class="w-8 h-8 rounded-full bg-slate-750 flex items-center justify-center font-semibold text-indigo-400 border border-slate-700">
                <?php echo strtoupper(substr($user_name, 0, 1)); ?>
            </div>
            <div>
                <p class="font-semibold text-slate-200"><?php echo htmlspecialchars($user_name); ?></p>
                <p class="text-slate-500 capitalize font-mono text-[10px]"><?php echo htmlspecialchars($user_role); ?> Account</p>
            </div>
        </div>

        <!-- Nav Links -->
        <nav class="flex-1 p-4 space-y-1.5 overflow-y-auto">
            <a href="dashboard.php" class="flex items-center space-x-3 px-4 py-2.5 rounded-xl text-sm font-medium transition <?php echo $current_page === 'dashboard.php' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:bg-slate-800 hover:text-white'; ?>">
                <svg class="w-5 h-5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M4 6a2 2 0 012-2h2a2 2 0 012 2v4a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v4a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v4a2 2 0 01-2 2H6a2 2 0 01-2-2v-4zM14 16a2 2 0 012-2h2a2 2 0 012 2v4a2 2 0 01-2 2h-2a2 2 0 01-2-2v-4z" />
                </svg>
                <span>Dashboard</span>
            </a>

            <a href="stock.php" class="flex items-center space-x-3 px-4 py-2.5 rounded-xl text-sm font-medium transition <?php echo $current_page === 'stock.php' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:bg-slate-800 hover:text-white'; ?>">
                <svg class="w-5 h-5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
                </svg>
                <span>Stock Control</span>
            </a>

            <a href="sales.php" class="flex items-center space-x-3 px-4 py-2.5 rounded-xl text-sm font-medium transition <?php echo $current_page === 'sales.php' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:bg-slate-800 hover:text-white'; ?>">
                <svg class="w-5 h-5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                </svg>
                <span>Sales Logs</span>
            </a>

            <a href="alerts.php" class="flex items-center space-x-3 px-4 py-2.5 rounded-xl text-sm font-medium transition <?php echo $current_page === 'alerts.php' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:bg-slate-800 hover:text-white'; ?>">
                <div class="relative shrink-0">
                    <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                        <path stroke-linecap="round" stroke-linejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                    </svg>
                    <?php if ($unread_count > 0): ?>
                        <span class="absolute top-0 right-0 block h-2 w-2 rounded-full bg-red-500 ring-2 ring-slate-900"></span>
                    <?php endif; ?>
                </div>
                <span>Expiry Alerts</span>
            </a>

            <!-- Admin Only: Staff Controls & Approvals -->
            <?php if ($user_role === 'admin'): ?>
                <div class="pt-4 pb-2 text-[10px] font-bold text-slate-600 uppercase tracking-widest px-4">Administration</div>
                <a href="staff.php" class="flex items-center space-x-3 px-4 py-2.5 rounded-xl text-sm font-medium transition <?php echo $current_page === 'staff.php' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:bg-slate-800 hover:text-white'; ?>">
                    <svg class="w-5 h-5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                        <path stroke-linecap="round" stroke-linejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                    </svg>
                    <span>Staff Control</span>
                </a>
            <?php endif; ?>
        </nav>

        <!-- Exit/Logout Section -->
        <div class="p-4 border-t border-slate-800">
            <a href="logout.php" class="flex items-center space-x-3 px-4 py-2.5 rounded-xl text-sm font-medium text-slate-400 hover:text-red-400 hover:bg-slate-800/50 transition">
                <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                </svg>
                <span>Sign Out</span>
            </a>
        </div>
    </aside>

    <!-- Main Content Panel -->
    <main class="flex-1 flex flex-col min-w-0 bg-slate-50 relative">
        <!-- Top Responsive Banner -->
        <header class="bg-white border-b border-slate-150 p-6 flex justify-between items-center shrink-0">
            <div>
                <h1 class="text-xl font-bold text-slate-900 tracking-tight">
                    <?php 
                        switch ($current_page) {
                            case 'dashboard.php': echo 'Dashboard Overview'; break;
                            case 'stock.php': echo 'Inventory & Stock Batches'; break;
                            case 'sales.php': echo 'Sales Transactions Logs'; break;
                            case 'alerts.php': echo 'Expiry & Quality Alerts'; break;
                            case 'staff.php': echo 'Staff Approvals Management'; break;
                            default: echo 'StockMaster Pro';
                        }
                    ?>
                </h1>
                <p class="text-xs text-slate-450 mt-1"><?php echo date('l, F j, Y'); ?></p>
            </div>

            <!-- Header Notifications & Alerts Dropdown Toggle -->
            <div class="flex items-center space-x-4">
                <div class="relative inline-block text-left" id="notification_container">
                    <button id="noti_bell" class="relative p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-650 transition cursor-pointer">
                        <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                            <path stroke-linecap="round" stroke-linejoin="round" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                        </svg>
                        <?php if ($unread_count > 0): ?>
                            <span id="unread_dot" class="absolute -top-1 -right-1 h-5 w-5 rounded-full bg-red-500 text-[10px] text-white flex items-center justify-center font-bold font-mono ring-2 ring-white">
                                <?php echo $unread_count; ?>
                            </span>
                        <?php endif; ?>
                    </button>
                    <!-- Floating Alert Panel -->
                    <div id="noti_panel" class="hidden absolute right-0 mt-3 w-80 bg-white rounded-2xl shadow-xl border border-slate-100 py-2 z-50">
                        <div class="px-4 py-2 border-b border-slate-100 flex justify-between items-center">
                            <span class="text-sm font-bold text-slate-800">Unread System Alerts</span>
                            <button id="clear_all_notis" class="text-[10px] font-bold text-indigo-500 hover:underline">Mark read</button>
                        </div>
                        <div class="max-h-60 overflow-y-auto" id="alert_list">
                            <!-- Populated with PHP / AJAX requests below -->
                        </div>
                    </div>
                </div>
            </div>
        </header>

        <!-- Dynamic notification chime system -->
        <audio id="notichime" class="hidden" preload="auto">
            <source src="https://assets.mixkit.co/active_storage/sfx/2869/2869-preview.mp3" type="audio/mpeg">
        </audio>

        <script>
            // Unread alert sound system variables from PHP state
            const playSoundEnabled = <?php echo $enable_sound; ?>;
            let currentUnreadCount = <?php echo $unread_count; ?>;

            function checkUnreadNotifications() {
                fetch('api_notifications.php')
                    .then(response => response.json())
                    .then(data => {
                        const count = data.filter(n => parseInt(n.is_read) === 0).length;
                        if (count > currentUnreadCount) {
                            // New unread notification added!
                            if (playSoundEnabled) {
                                const chime = document.getElementById('notichime');
                                if (chime) {
                                    chime.currentTime = 0;
                                    chime.play().catch(e => console.log('Chime wait for click gesture'));
                                }
                            }
                        }
                        currentUnreadCount = count;
                        
                        // Update UI dot
                        const dot = document.getElementById('unread_dot');
                        if (count > 0) {
                            if (dot) {
                                dot.innerText = count;
                                dot.classList.remove('hidden');
                            } else {
                                // Reload header part or draw dot
                                location.reload();
                            }
                        } else if (dot) {
                            dot.classList.add('hidden');
                        }

                        // Update alert dropdown html
                        const list = document.getElementById('alert_list');
                        if (list) {
                            if (data.length === 0) {
                                list.innerHTML = `<p class="p-4 text-center text-xs text-slate-400">All alerts cleared</p>`;
                            } else {
                                list.innerHTML = data.map(n => `
                                    <div class="px-4 py-3 border-b border-slate-50 hover:bg-slate-50 transition flex space-x-3 items-start \${parseInt(n.is_read) === 0 ? 'bg-indigo-50/20' : ''}">
                                        <div class="w-2 h-2 rounded-full mt-2 \${n.type === 'low_stock' ? 'bg-orange-500' : 'bg-red-500'}"></div>
                                        <div class="flex-1">
                                            <p class="text-xs font-bold text-slate-800">\${n.title}</p>
                                            <p class="text-[11px] text-slate-500 mt-0.5">\${n.message}</p>
                                            <span class="text-[9px] font-mono text-slate-400 block mt-1">\${n.created_at}</span>
                                        </div>
                                    </div>
                                `).join('');
                            }
                        }
                    });
            }

            // Interval polling every 12 seconds to mock live WS connectivity
            setInterval(checkUnreadNotifications, 12000);

            // Toggle Alert Dropdown Drawer
            document.getElementById('noti_bell').addEventListener('click', function(e) {
                e.stopPropagation();
                document.getElementById('noti_panel').classList.toggle('hidden');
                checkUnreadNotifications();
            });

            document.getElementById('clear_all_notis').addEventListener('click', function(e) {
                e.stopPropagation();
                fetch('api_notifications.php?action=readall', { method: 'POST' })
                    .then(() => {
                        checkUnreadNotifications();
                        document.getElementById('noti_panel').classList.add('hidden');
                    });
            });

            document.addEventListener('click', function() {
                document.getElementById('noti_panel').classList.add('hidden');
            });
        </script>

        <!-- Body Scroll Wrapper -->
        <div class="p-6 md:p-8 flex-1 overflow-y-auto">
