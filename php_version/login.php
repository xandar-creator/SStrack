<?php
// php_version/login.php
require_once __DIR__ . '/config.php';

// If already logged in, redirect
if (isset($_SESSION['user_id'])) {
    header("Location: dashboard.php");
    exit();
}

$error = '';

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $email = filter_var($_POST['email'] ?? '', FILTER_SANITIZE_EMAIL);
    $password = $_POST['password'] ?? '';

    if (!empty($email) && !empty($password)) {
        $stmt = $pdo->prepare("SELECT * FROM users WHERE email = ? AND status = 'active' LIMIT 1");
        $stmt->execute([$email]);
        $user = $stmt->fetch();

        if ($user && $password === $user['password']) { // Direct text comparison per preseeded DB values
            $_SESSION['user_id'] = $user['id'];
            $_SESSION['user_name'] = $user['name'];
            $_SESSION['user_role'] = $user['role'];

            // Log login
            $stmtLog = $pdo->prepare("INSERT INTO audit_logs (user_id, action, details) VALUES (?, 'USER_LOGIN', 'User logged in via PHP interface')");
            $stmtLog->execute([$user['id']]);

            header("Location: dashboard.php");
            exit();
        } else {
            $error = 'Invalid email or password.';
        }
    } else {
        $error = 'Please fill in all fields.';
    }
}
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>StockMaster Pro - Sign In</title>
    <script src="https://cdn.tailwindcss.com"></script>
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
    <style>
        body { font-family: 'Inter', sans-serif; }
    </style>
</head>
<body class="bg-slate-50 flex items-center justify-center min-h-screen p-4">
    <div class="max-w-md w-full">
        <!-- Brand Title Info -->
        <div class="text-center mb-8">
            <h1 class="text-3xl font-bold text-slate-900 tracking-tight">StockMaster Pro</h1>
            <p class="text-slate-500 mt-2">Warehouse & Sales Management Gateway</p>
        </div>

        <!-- Card Container -->
        <div class="bg-white rounded-2xl shadow-sm border border-slate-100 p-8">
            <h2 class="text-xl font-bold text-slate-800 mb-6">Sign in to your account</h2>

            <?php if (!empty($error)): ?>
                <div class="bg-red-50 text-red-600 text-sm p-3 rounded-xl mb-6 border border-red-100 font-medium">
                    <?php echo htmlspecialchars($error); ?>
                </div>
            <?php endif; ?>

            <form action="login.php" method="POST" class="space-y-5">
                <div>
                    <label class="block text-sm font-semibold text-slate-700 mb-2">Email Address</label>
                    <input 
                        type="email" 
                        name="email" 
                        required 
                        placeholder="e.g. admin@stockmaster.com" 
                        class="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:border-indigo-500 focus:bg-white transition"
                    >
                </div>

                <div>
                    <label class="block text-sm font-semibold text-slate-700 mb-2">Password</label>
                    <input 
                        type="password" 
                        name="password" 
                        required 
                        placeholder="••••••••" 
                        class="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:border-indigo-500 focus:bg-white transition"
                    >
                </div>

                <button 
                    type="submit" 
                    class="w-full py-3 bg-indigo-600 text-white rounded-xl font-semibold hover:bg-indigo-700 transition shadow-sm"
                >
                    Sign In
                </button>
            </form>
        </div>

        <!-- Help Pre-seeded Credentials Overlay For easy demonstration -->
        <div class="mt-6 bg-slate-100 border border-slate-200 rounded-xl p-4 text-xs text-slate-650">
            <div class="font-bold text-slate-800 mb-1">Quick Demo Credentials:</div>
            <div class="grid grid-cols-2 gap-2 mt-2">
                <div>
                    <span class="font-medium text-slate-500 block">ADMIN ROLE:</span>
                    <span class="font-mono text-slate-600">admin@stockmaster.com</span>
                    <span class="block text-slate-400 font-mono mt-0.5">pass: admin123</span>
                </div>
                <div>
                    <span class="font-medium text-slate-500 block">STAFF ROLE:</span>
                    <span class="font-mono text-slate-600">staff@stockmaster.com</span>
                    <span class="block text-slate-400 font-mono mt-0.5">pass: staff123</span>
                </div>
            </div>
        </div>
    </div>
</body>
</html>
