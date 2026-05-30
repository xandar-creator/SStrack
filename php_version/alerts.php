<?php
// php_version/alerts.php
require_once __DIR__ . '/config.php';
require_login();

$user_id = get_current_user_id();
$user_role = get_current_user_role();
$message = '';
$err_message = '';

// Handle configurations update
if ($_SERVER['REQUEST_METHOD'] === 'POST' && isset($_POST['action'])) {
    $action = $_POST['action'];

    if ($action === 'update_settings') {
        $threshold = intval($_POST['low_stock_threshold'] ?? 10);
        $days = intval($_POST['expiry_threshold_days'] ?? 7);
        $sound = !empty($_POST['enable_sound']) ? 1 : 0;

        try {
            $stmt = $pdo->prepare("UPDATE notification_settings SET low_stock_threshold = ?, expiry_threshold_days = ?, enable_sound = ? WHERE id = 1");
            $stmt->execute([$threshold, $days, $sound]);
            $message = "Notification configurations updated successfully!";
            
            // Reload configuration values
            $set_stmt = $pdo->query("SELECT * FROM notification_settings WHERE id = 1");
            $settings = $set_stmt->fetch();
        } catch (PDOException $e) {
            $err_message = "Failed to update settings: " . $e->getMessage();
        }
    }

    elseif ($action === 'dispose_batch') {
        $batch_id = intval($_POST['batch_id'] ?? 0);
        $qty = intval($_POST['quantity'] ?? 0);
        $reason = filter_var($_POST['reason'] ?? 'Expired batch removal', FILTER_SANITIZE_SPECIAL_CHARS);

        if ($batch_id <= 0 || $qty <= 0) {
            $err_message = "Valid batch ID and disposal quantity are required.";
        } else {
            // Check batch existence
            $chk_stmt = $pdo->prepare("SELECT sb.*, p.name as product_name, p.id as product_id FROM stock_batches sb JOIN products p ON sb.product_id = p.id WHERE sb.id = ?");
            $chk_stmt->execute([$batch_id]);
            $batch = $chk_stmt->fetch();

            if (!$batch || $batch['quantity'] < $qty) {
                $err_message = "Specified batch not found or insufficient quantity to dispose.";
            } else {
                if ($user_role === 'admin') {
                    try {
                        $pdo->beginTransaction();

                        // Update quantity
                        $upd_stmt = $pdo->prepare("UPDATE stock_batches SET quantity = quantity - ? WHERE id = ?");
                        $upd_stmt->execute([$qty, $batch_id]);

                        // Add to disposal log
                        $disp_stmt = $pdo->prepare("INSERT INTO disposal_history (batch_id, product_id, quantity, reason) VALUES (?, ?, ?, ?)");
                        $disp_stmt->execute([$batch_id, $batch['product_id'], $qty, $reason]);

                        // Log audit log
                        $log_stmt = $pdo->prepare("INSERT INTO audit_logs (user_id, action, details) VALUES (?, 'BATCH_DISPOSAL', ?)");
                        $log_stmt->execute([$user_id, "Disposed $qty items of {$batch['product_name']} immediately by admin"]);

                        $pdo->commit();
                        $message = "Expired items successfully discarded and stock adjusted!";
                    } catch (Exception $e) {
                        $pdo->rollBack();
                        $err_message = "Disposal process failed: " . $e->getMessage();
                    }
                } else {
                    // Staff proposal
                    $payload = [
                        'batch_id' => $batch_id,
                        'product_id' => $batch['product_id'],
                        'quantity' => $qty,
                        'reason' => $reason,
                        'product_name' => $batch['product_name']
                    ];
                    $stmt = $pdo->prepare("INSERT INTO approvals (type, data, requester_id, status) VALUES ('disposal', ?, ?, 'pending')");
                    $stmt->execute([json_encode($payload), $user_id]);

                    $message = "Disposal proposal logged for administrator clearance. Staff are forbidden from adjusting stock without approval.";
                }
            }
        }
    }
}

// Fetch active config settings
$settings = $pdo->query("SELECT * FROM notification_settings WHERE id = 1")->fetch();
$low_threshold = $settings['low_stock_threshold'] ?? 10;
$expiry_horizon = $settings['expiry_threshold_days'] ?? 7;

// Expired Batches Query
$expired_stmt = $pdo->query("
    SELECT sb.*, p.name as product_name, p.sku as product_sku, p.unit
    FROM stock_batches sb
    JOIN products p ON sb.product_id = p.id
    WHERE sb.expiry_date < date('now') AND sb.quantity > 0
    ORDER BY sb.expiry_date ASC
");
$expired_batches = $expired_stmt->fetchAll();

// Expiring Soon Batches Query (within threshold settings range)
$exp_soon_stmt = $pdo->prepare("
    SELECT sb.*, p.name as product_name, p.sku as product_sku, p.unit,
           (julianday(sb.expiry_date) - julianday('now')) as days_remaining
    FROM stock_batches sb
    JOIN products p ON sb.product_id = p.id
    WHERE sb.expiry_date >= date('now') 
      AND sb.expiry_date <= date('now', '+' || ? || ' days')
      AND sb.quantity > 0
    ORDER BY sb.expiry_date ASC
");
$exp_soon_stmt->execute([$expiry_horizon]);
$expiring_soon = $exp_soon_stmt->fetchAll();

include_once __DIR__ . '/header.php';
?>

<!-- Alert displays -->
<?php if (!empty($message)): ?>
    <div class="mb-6 p-4 bg-emerald-50 text-emerald-800 rounded-2xl border border-emerald-100 flex items-center space-x-3">
        <svg class="w-5 h-5 text-emerald-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
            <path stroke-linecap="round" stroke-linejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
        <span class="text-sm font-medium"><?php echo $message; ?></span>
    </div>
<?php endif; ?>

<?php if (!empty($err_message)): ?>
    <div class="mb-6 p-4 bg-red-50 text-red-800 rounded-2xl border border-red-100 flex items-center space-x-3">
        <svg class="w-5 h-5 text-red-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
            <path stroke-linecap="round" stroke-linejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
        </svg>
        <span class="text-sm font-medium"><?php echo $err_message; ?></span>
    </div>
<?php endif; ?>

<div class="grid grid-cols-1 lg:grid-cols-3 gap-8">
    <!-- Expired Warning list & Expiring soon lists -->
    <div class="lg:col-span-2 space-y-8">
        <!-- Expired Items Panel -->
        <div class="bg-white border text-red-950 border-red-100 rounded-2xl p-6 shadow-sm">
            <h2 class="text-lg font-bold text-red-900 mb-2 flex items-center space-x-2">
                <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
                <span>Expired Stock Batches (DANGER ZONE!)</span>
            </h2>
            <p class="text-xs text-red-500/80 mb-6 font-medium">These products have passed verification periods, must be disposed of immediately, and are strictly blocked from being sold in the POS module.</p>

            <div class="overflow-x-auto">
                <table class="w-full border-collapse">
                    <thead>
                        <tr class="border-b border-red-100 text-left text-xs font-bold text-red-400 uppercase tracking-wider">
                            <th class="py-3">Details</th>
                            <th class="py-3">SKU</th>
                            <th class="py-3">Exp. Date</th>
                            <th class="py-3">Available</th>
                            <th class="py-3 text-right">Clearance</th>
                        </tr>
                    </thead>
                    <tbody class="divide-y divide-red-50 text-sm">
                        <?php if (empty($expired_batches)): ?>
                            <tr>
                                <td colspan="5" class="py-6 text-center text-xs text-slate-400 font-medium">No expired stock batches detected on shelves. Good job!</td>
                            </tr>
                        <?php else: ?>
                            <?php foreach ($expired_batches as $batch): ?>
                                <tr class="hover:bg-red-50/20 transition">
                                    <td class="py-3.5 font-bold text-slate-800"><?php echo htmlspecialchars($batch['product_name']); ?></td>
                                    <td class="py-3.5 font-mono text-xs text-slate-500"><?php echo htmlspecialchars($batch['product_sku']); ?></td>
                                    <td class="py-3.5 font-mono text-xs text-red-650 font-bold"><?php echo htmlspecialchars($batch['expiry_date']); ?></td>
                                    <td class="py-3.5 font-mono text-xs font-semibold text-slate-700"><?php echo intval($batch['quantity']); ?> <?php echo htmlspecialchars($batch['unit']); ?></td>
                                    <td class="py-3.5 text-right">
                                        <button 
                                            onclick="openDisposalModal(<?php echo htmlspecialchars(json_encode($batch)); ?>)"
                                            class="py-1 px-3 bg-red-600 hover:bg-red-700 text-white font-semibold text-xs rounded-lg transition"
                                        >
                                            Discard Stock
                                        </button>
                                    </td>
                                </tr>
                            <?php endforeach; ?>
                        <?php endif; ?>
                    </tbody>
                </table>
            </div>
        </div>

        <!-- Expiring Soon Panel -->
        <div class="bg-white border border-slate-100 rounded-2xl p-6 shadow-sm">
            <h2 class="text-lg font-bold text-slate-800 mb-2 flex items-center space-x-2">
                <svg class="w-5 h-5 text-orange-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <span>Expiring Soon Warning List</span>
            </h2>
            <p class="text-xs text-slate-400 mb-6">These stock batches are approaching termination parameters and expire within the configured horizon limit.</p>

            <div class="overflow-x-auto">
                <table class="w-full border-collapse">
                    <thead>
                        <tr class="border-b border-slate-150 text-left text-xs font-bold text-slate-400 uppercase tracking-wider">
                            <th class="py-3">Details</th>
                            <th class="py-3">SKU</th>
                            <th class="py-3">Exp. Date</th>
                            <th class="py-3">Days Left</th>
                            <th class="py-3">Available</th>
                        </tr>
                    </thead>
                    <tbody class="divide-y divide-slate-100 text-sm">
                        <?php if (empty($expiring_soon)): ?>
                            <tr>
                                <td colspan="5" class="py-6 text-center text-xs text-slate-400">No stock batches expiring soon in shelves.</td>
                            </tr>
                        <?php else: ?>
                            <?php foreach ($expiring_soon as $batch): ?>
                                <tr class="hover:bg-slate-50/50 transition">
                                    <td class="py-3.5 font-bold text-slate-800"><?php echo htmlspecialchars($batch['product_name']); ?></td>
                                    <td class="py-3.5 font-mono text-xs text-slate-500"><?php echo htmlspecialchars($batch['product_sku']); ?></td>
                                    <td class="py-3.5 font-mono text-xs text-slate-600 font-semibold"><?php echo htmlspecialchars($batch['expiry_date']); ?></td>
                                    <td class="py-3.5">
                                        <span class="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-orange-50 text-orange-700 font-mono">
                                            <?php echo max(0, ceil($batch['days_remaining'])); ?> days
                                        </span>
                                    </td>
                                    <td class="py-3.5 font-mono text-xs font-semibold text-slate-700"><?php echo intval($batch['quantity']); ?> <?php echo htmlspecialchars($batch['unit']); ?></td>
                                </tr>
                            <?php endforeach; ?>
                        <?php endif; ?>
                    </tbody>
                </table>
            </div>
        </div>
    </div>

    <!-- Right Column: Threshold Config Settings Form -->
    <div class="bg-white border border-slate-100 rounded-2xl p-6 shadow-sm h-fit">
        <h2 class="text-lg font-bold text-slate-800 mb-4 flex items-center space-x-2">
            <svg class="w-5 h-5 text-indigo-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                <path stroke-linecap="round" stroke-linejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                <path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
            <span>Alert Configurations</span>
        </h2>
        
        <form action="alerts.php" method="POST" class="space-y-6">
            <input type="hidden" name="action" value="update_settings">

            <div>
                <label class="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">Low Stock Limit Warning</label>
                <input 
                    type="number" 
                    name="low_stock_threshold" 
                    required 
                    min="1" 
                    value="<?php echo $low_threshold; ?>"
                    class="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:border-indigo-500 focus:bg-white transition font-mono"
                >
            </div>

            <div>
                <label class="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">Expiry Horizon Warning Threshold (Days)</label>
                <input 
                    type="number" 
                    name="expiry_threshold_days" 
                    required 
                    min="1" 
                    value="<?php echo $expiry_horizon; ?>"
                    class="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:border-indigo-500 focus:bg-white transition font-mono"
                >
            </div>

            <div class="flex items-center justify-between py-2 border-t border-slate-50 pt-4">
                <div>
                     <span class="text-sm font-semibold text-slate-705">Play Audio Chimes</span>
                     <p class="text-[10px] text-slate-400 font-medium">Plays chime for new alerts on backend updates</p>
                </div>
                <input 
                    type="checkbox" 
                    name="enable_sound" 
                    value="1" 
                    <?php echo $settings['enable_sound'] ? 'checked' : ''; ?>
                    class="w-4 h-4 text-indigo-600 rounded cursor-pointer"
                >
            </div>

            <button 
                type="submit" 
                class="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm rounded-xl transition shadow-sm"
            >
                Save Configurations
            </button>
        </form>
    </div>
</div>

<!-- Modal: BATCH DISPOSAL -->
<div id="modal_dispose_batch" class="hidden fixed inset-0 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 z-50">
    <div class="bg-white rounded-2xl shadow-xl w-full max-w-md border border-slate-100 p-6 relative">
        <h3 id="dispose_title" class="text-lg font-bold text-slate-900 mb-1">Discard / Scrap Expired Inventory</h3>
        <p class="text-xs text-slate-400 mb-6">
            <?php echo $user_role === 'admin' ? 'Action is permanent and instantly updates local balances.' : 'Action logs an authorization request requiring admin review.'; ?>
        </p>

        <form action="alerts.php" method="POST" class="space-y-4">
            <input type="hidden" name="action" value="dispose_batch">
            <input type="hidden" name="batch_id" id="dispose_batch_id">

            <div>
                <label class="block text-xs font-semibold text-slate-500 uppercase mb-1">Selected Product</label>
                <input type="text" id="dispose_product_name" readonly class="w-full p-2.5 bg-slate-100 border border-slate-200 text-slate-500 rounded-xl text-sm cursor-not-allowed font-medium">
            </div>

            <div class="grid grid-cols-2 gap-4">
                <div>
                    <label class="block text-xs font-semibold text-slate-500 uppercase mb-1">Batch Expiry Date</label>
                    <input type="text" id="dispose_exp_date" readonly class="w-full p-2.5 bg-slate-100 border border-slate-200 text-slate-550 rounded-xl text-sm cursor-not-allowed font-mono">
                </div>
                <div>
                    <label class="block text-xs font-semibold text-slate-500 uppercase mb-1">Dispose Quantity</label>
                    <input type="number" name="quantity" id="dispose_quantity" required min="1" class="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:border-indigo-500 focus:bg-white text-rose-600 font-mono font-bold">
                </div>
            </div>

            <div>
                <label class="block text-xs font-semibold text-slate-500 uppercase mb-1">Scrap Reason</label>
                <select name="reason" required class="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none">
                    <option value="Expired Product">Expired (Past validation timeline)</option>
                    <option value="Damaged In Transit">Damaged / Torn packaging</option>
                    <option value="Quality Inspection Failure">Quality inspection mismatch</option>
                    <option value="Recall Directive">Official manufacturer recall</option>
                </select>
            </div>

            <div class="pt-4 border-t border-slate-100 flex justify-end space-x-3">
                <button type="button" onclick="toggleModal('modal_dispose_batch')" class="py-2 px-4 border border-slate-200 text-slate-500 hover:bg-slate-50 rounded-xl text-xs font-semibold transition">Cancel</button>
                <button type="submit" class="py-2 px-5 bg-red-650 hover:bg-red-700 text-white rounded-xl text-xs font-semibold transition">Execute Scrap</button>
            </div>
        </form>
    </div>
</div>

<script>
    function toggleModal(id) {
        document.getElementById(id).classList.toggle('hidden');
    }

    function openDisposalModal(batch) {
        document.getElementById('dispose_batch_id').value = batch.id;
        document.getElementById('dispose_product_name').value = batch.product_name + " (SKU: " + batch.product_sku + ")";
        document.getElementById('dispose_exp_date').value = batch.expiry_date;
        document.getElementById('dispose_quantity').value = batch.quantity;
        document.getElementById('dispose_quantity').max = batch.quantity;

        toggleModal('modal_dispose_batch');
    }
</script>

<?php include_once __DIR__ . '/footer.php'; ?>
