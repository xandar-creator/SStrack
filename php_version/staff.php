<?php
// php_version/staff.php
require_once __DIR__ . '/config.php';
require_admin(); // Admins only! Prevent staff logins from opening this view.

$user_id = get_current_user_id();
$message = '';
$err_message = '';

// Handle approvals & rejections
if ($_SERVER['REQUEST_METHOD'] === 'POST' && isset($_POST['action'])) {
    $action = $_POST['action']; // 'approve' or 'reject'
    $request_id = intval($_POST['request_id'] ?? 0);
    $notes = filter_var($_POST['notes'] ?? '', FILTER_SANITIZE_SPECIAL_CHARS);

    if ($request_id <= 0) {
        $err_message = "Valid approval request ID is required.";
    } else {
        // Fetch approval request
        $chk_stmt = $pdo->prepare("SELECT * FROM approvals WHERE id = ?");
        $chk_stmt->execute([$request_id]);
        $req = $chk_stmt->fetch();

        if (!$req || $req['status'] !== 'pending') {
            $err_message = "Specified request not found or already verified.";
        } else {
            $data = json_decode($req['data'], true);
            $type = $req['type'];
            $req_user_id = $req['requester_id'];

            try {
                $pdo->beginTransaction();

                if ($action === 'approve') {
                    // Execute action in database
                    if ($type === 'stock_intake') {
                        $stmt = $pdo->prepare("INSERT INTO stock_batches (product_id, quantity, purchase_price, expiry_date) VALUES (?, ?, ?, ?)");
                        $stmt->execute([$data['product_id'], $data['quantity'], $data['purchase_price'], $data['expiry_date']]);
                    } 
                    
                    elseif ($type === 'product_creation') {
                        $stmt = $pdo->prepare("INSERT INTO products (category_id, sku, name, description, min_stock_level, unit, selling_price) VALUES (?, ?, ?, ?, ?, ?, ?)");
                        $stmt->execute([
                            $data['category_id'], $data['sku'], $data['name'], $data['description'],
                            $data['min_stock_level'], $data['unit'], $data['selling_price']
                        ]);
                    } 
                    
                    elseif ($type === 'product_edit') {
                        $stmt = $pdo->prepare("UPDATE products SET name = ?, min_stock_level = ?, selling_price = ?, description = ? WHERE id = ?");
                        $stmt->execute([
                            $data['name'], $data['min_stock_level'], $data['selling_price'], $data['description'], $data['id']
                        ]);
                    } 
                    
                    elseif ($type === 'disposal') {
                        // Subtract stock
                        $upd_stmt = $pdo->prepare("UPDATE stock_batches SET quantity = quantity - ? WHERE id = ?");
                        $upd_stmt->execute([$data['quantity'], $data['batch_id']]);

                        // Add to disposal history
                        $disp_stmt = $pdo->prepare("INSERT INTO disposal_history (batch_id, product_id, quantity, reason) VALUES (?, ?, ?, ?)");
                        $disp_stmt->execute([$data['batch_id'], $data['product_id'], $data['quantity'], $data['reason']]);
                    }

                    // Update approval status
                    $upd_req = $pdo->prepare("UPDATE approvals SET status = 'approved', reviewer_id = ?, reviewed_at = DATETIME('now'), notes = ? WHERE id = ?");
                    $upd_req->execute([$user_id, $notes, $request_id]);

                    // Insert system notification for requester (User ID)
                    $noti_stmt = $pdo->prepare("INSERT INTO notifications (type, title, message, user_id) VALUES ('approval', ?, ?, ?)");
                    $msg_label = str_replace('_', ' ', $type);
                    $noti_stmt->execute(["Request Approved", "Your proposal for " . htmlspecialchars($msg_label) . " has been fully APPROVED: " . htmlspecialchars($notes), $req_user_id]);

                    // Audit activity
                    $audit_stmt = $pdo->prepare("INSERT INTO audit_logs (user_id, action, details) VALUES (?, 'APPROVED_ACTION', ?)");
                    $audit_stmt->execute([$user_id, "Approved {$type} request ID: {$request_id}"]);

                    $message = "Proposal successfully approved and committed to master database!";
                } 
                
                elseif ($action === 'reject') {
                    // Update approval status to rejected
                    $upd_req = $pdo->prepare("UPDATE approvals SET status = 'rejected', reviewer_id = ?, reviewed_at = DATETIME('now'), notes = ? WHERE id = ?");
                    $upd_req->execute([$user_id, $notes, $request_id]);

                    // Notify the requester
                    $noti_stmt = $pdo->prepare("INSERT INTO notifications (type, title, message, user_id) VALUES ('approval', ?, ?, ?)");
                    $msg_label = str_replace('_', ' ', $type);
                    $noti_stmt->execute(["Request Rejected", "Your proposal for " . htmlspecialchars($msg_label) . " has been REJECTED: " . htmlspecialchars($notes), $req_user_id]);

                    // Audit action
                    $audit_stmt = $pdo->prepare("INSERT INTO audit_logs (user_id, action, details) VALUES (?, 'REJECTED_ACTION', ?)");
                    $audit_stmt->execute([$user_id, "Rejected {$type} request ID: {$request_id}"]);

                    $message = "Staff proposal rejected; no data alterations were executed.";
                }

                $pdo->commit();
            } catch (Exception $e) {
                $pdo->rollBack();
                $err_message = "Review process failed: " . $e->getMessage();
            }
        }
    }
}

// Fetch pending approvals
$pending_stmt = $pdo->query("
    SELECT a.*, u.name as requester_name 
    FROM approvals a
    JOIN users u ON a.requester_id = u.id
    WHERE a.status = 'pending'
    ORDER BY a.created_at ASC
");
$pending_requests = $pending_stmt->fetchAll();

// Fetch review history
$history_stmt = $pdo->query("
    SELECT a.*, u.name as requester_name, r.name as reviewer_name
    FROM approvals a
    JOIN users u ON a.requester_id = u.id
    LEFT JOIN users r ON a.reviewer_id = r.id
    WHERE a.status != 'pending'
    ORDER BY a.reviewed_at DESC LIMIT 20
");
$reviewed_requests = $history_stmt->fetchAll();

include_once __DIR__ . '/header.php';
?>

<!-- Prompt indicators -->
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

<div class="space-y-8">
    <!-- Section: Pending Proposals -->
    <div class="bg-white border border-slate-100 rounded-2xl p-6 shadow-sm">
        <h2 class="text-lg font-bold text-slate-800 mb-2 flex items-center space-x-2">
            <svg class="w-5 h-5 text-indigo-505" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                <path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                <path stroke-linecap="round" stroke-linejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
            </svg>
            <span>Staff Inward & Edit Proposals Queue</span>
        </h2>
        <p class="text-xs text-slate-400 mb-6">Staff members are blocked from making permanent directory or batch adjustments directly. Admin review signature required.</p>

        <div class="overflow-x-auto">
            <table class="w-full border-collapse">
                <thead>
                    <tr class="border-b border-slate-150 text-left text-xs font-bold text-slate-400 uppercase tracking-wider">
                        <th class="py-3">Requester/Date</th>
                        <th class="py-3">Type</th>
                        <th class="py-3">Proposed Alteration Parameters</th>
                        <th class="py-3 text-right">Actions Panel</th>
                    </tr>
                </thead>
                <tbody class="divide-y divide-slate-100 text-sm">
                    <?php if (empty($pending_requests)): ?>
                        <tr>
                            <td colspan="4" class="py-8 text-center text-slate-400 text-xs font-medium">No pending proposals awaiting verification on desk!</td>
                        </tr>
                    <?php else: ?>
                        <?php foreach ($pending_requests as $req): 
                            $raw_payload = json_decode($req['data'], true);
                            $type_lbl = str_replace('_', ' ', $req['type']);
                        ?>
                            <tr class="hover:bg-slate-50/50 transition">
                                <td class="py-4">
                                    <span class="font-semibold text-slate-800 block"><?php echo htmlspecialchars($req['requester_name']); ?></span>
                                    <span class="text-[10px] font-mono text-slate-400 mt-0.5"><?php echo $req['created_at']; ?></span>
                                </td>
                                <td class="py-4">
                                    <span class="px-2.5 py-1 text-[10px] font-bold rounded-full uppercase tracking-wider <?php 
                                        echo $req['type'] === 'stock_intake' ? 'bg-emerald-50 text-emerald-700' : 
                                            ($req['type'] === 'product_creation' ? 'bg-indigo-50 text-indigo-700' : 'bg-orange-50 text-orange-700'); 
                                    ?>">
                                        <?php echo htmlspecialchars($type_lbl); ?>
                                    </span>
                                </td>
                                <td class="py-4 text-xs font-mono text-slate-650 max-w-sm">
                                    <div class="bg-slate-50/80 p-3 rounded-xl border border-slate-150 space-y-1">
                                        <?php foreach ($raw_payload as $key => $val): ?>
                                            <div class="flex justify-between">
                                                <span class="text-[10px] text-slate-400 uppercase"><?php echo htmlspecialchars($key); ?>:</span>
                                                <span class="font-semibold text-slate-700"><?php echo htmlspecialchars(is_array($val) ? json_encode($val) : $val); ?></span>
                                            </div>
                                        <?php endforeach; ?>
                                    </div>
                                </td>
                                <td class="py-4 text-right">
                                    <form action="staff.php" method="POST" class="inline-flex items-center space-x-2">
                                        <input type="hidden" name="request_id" value="<?php echo $req['id']; ?>">
                                        <input 
                                            type="text" 
                                            name="notes" 
                                            placeholder="Write comments/feedback..." 
                                            class="p-1 px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs outline-none focus:border-indigo-500 focus:bg-white w-48"
                                        >
                                        <button 
                                            type="submit" 
                                            name="action" 
                                            value="approve"
                                            class="py-1 px-3 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs rounded-lg transition"
                                        >
                                            Approve
                                        </button>
                                        <button 
                                            type="submit" 
                                            name="action" 
                                            value="reject"
                                            class="py-1 px-3 bg-red-600 hover:bg-red-700 text-white font-semibold text-xs rounded-lg transition"
                                        >
                                            Reject
                                        </button>
                                    </form>
                                </td>
                            </tr>
                        <?php endforeach; ?>
                    <?php endif; ?>
                </tbody>
            </table>
        </div>
    </div>

    <!-- Section: Reviewed Proposals History -->
    <div class="bg-white border border-slate-100 rounded-2xl p-6 shadow-sm">
        <h2 class="text-lg font-bold text-slate-800 mb-2">Reviewed Proposals History (Audit Track)</h2>
        <p class="text-xs text-slate-400 mb-6">Historic summary tracing previous admin responses.</p>

        <div class="overflow-x-auto">
            <table class="w-full border-collapse">
                <thead>
                    <tr class="border-b border-slate-150 text-left text-xs font-bold text-slate-400 uppercase tracking-wider">
                        <th class="py-3">Proposer</th>
                        <th class="py-3">Type</th>
                        <th class="py-3">Approved By</th>
                        <th class="py-3">Date</th>
                        <th class="py-3">Comments/Notes</th>
                        <th class="py-3 text-right">Verdict</th>
                    </tr>
                </thead>
                <tbody class="divide-y divide-slate-100 text-sm">
                    <?php if (empty($reviewed_requests)): ?>
                        <tr>
                            <td colspan="6" class="py-6 text-center text-slate-400 text-xs">No entries reviewed yet.</td>
                        </tr>
                    <?php else: ?>
                        <?php foreach ($reviewed_requests as $item): ?>
                            <tr class="hover:bg-slate-50/50 transition">
                                <td class="py-3.5 font-semibold text-slate-800"><?php echo htmlspecialchars($item['requester_name']); ?></td>
                                <td class="py-3.5 capitalize text-slate-500 font-medium"><?php echo htmlspecialchars(str_replace('_', ' ', $item['type'])); ?></td>
                                <td class="py-3.5 font-mono text-xs text-slate-500"><?php echo htmlspecialchars($item['reviewer_name'] ?? 'System Process'); ?></td>
                                <td class="py-3.5 font-mono text-xs text-slate-400"><?php echo $item['reviewed_at']; ?></td>
                                <td class="py-3.5 text-xs text-slate-600 italic"><?php echo htmlspecialchars($item['notes'] ?: 'No details noted'); ?></td>
                                <td class="py-3.5 text-right font-bold">
                                    <span class="<?php echo $item['status'] === 'approved' ? 'text-emerald-600 bg-emerald-50' : 'text-red-600 bg-red-50'; ?> px-2.5 py-1 text-[10px] rounded-full uppercase tracking-wider font-semibold">
                                        <?php echo htmlspecialchars($item['status']); ?>
                                    </span>
                                </td>
                            </tr>
                        <?php endforeach; ?>
                    <?php endif; ?>
                </tbody>
            </table>
        </div>
    </div>
</div>

<?php include_once __DIR__ . '/footer.php'; ?>
