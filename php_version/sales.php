<?php
// php_version/sales.php
require_once __DIR__ . '/config.php';
require_login();

// Query completed sales
$stmt = $pdo->query("
    SELECT s.*, u.name as staff_name 
    FROM sales s
    LEFT JOIN users u ON s.user_id = u.id
    ORDER BY s.created_at DESC
");
$sales_logs = $stmt->fetchAll();

include_once __DIR__ . '/header.php';
?>

<div class="bg-white rounded-2xl border border-slate-100 shadow-sm p-6">
    <div class="flex flex-col sm:flex-row justify-between sm:items-center gap-4 mb-6">
        <div>
            <h2 class="text-lg font-bold text-slate-800">Sales Transactions Register</h2>
            <p class="text-xs text-slate-400 mt-0.5">Physical ledger mapping checkout logs in real time</p>
        </div>
        <div class="flex items-center space-x-2">
            <span class="text-xs font-semibold py-1.5 px-3 bg-indigo-50 text-indigo-700 rounded-xl">Totals Logs: <?php echo count($sales_logs); ?></span>
        </div>
    </div>

    <div class="overflow-x-auto">
        <table class="w-full border-collapse">
            <thead>
                <tr class="border-b border-slate-150 text-left">
                    <th class="py-3 text-xs font-bold text-slate-400 uppercase tracking-wider">Sale ID</th>
                    <th class="py-3 text-xs font-bold text-slate-400 uppercase tracking-wider">Timestamp</th>
                    <th class="py-3 text-xs font-bold text-slate-400 uppercase tracking-wider">Billing Customer</th>
                    <th class="py-3 text-xs font-bold text-slate-400 uppercase tracking-wider">Checkout Staff</th>
                    <th class="py-3 text-xs font-bold text-slate-400 uppercase tracking-wider text-right">Invoice Subtotal</th>
                    <th class="py-3 text-xs font-bold text-slate-400 uppercase tracking-wider text-center">Status</th>
                    <th class="py-3 text-xs font-bold text-slate-400 uppercase tracking-wider text-right">Items Breakdown</th>
                </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 text-sm">
                <?php if (empty($sales_logs)): ?>
                    <tr>
                        <td colspan="7" class="py-8 text-center text-slate-400 text-xs">No transactions recorded in the system yet.</td>
                    </tr>
                <?php else: ?>
                    <?php foreach ($sales_logs as $sale): 
                        // Fetch items for specific invoice breakdown
                        $stmt_items = $pdo->prepare("
                            SELECT si.*, p.name as product_name, p.sku as product_sku 
                            FROM sale_items si
                            LEFT JOIN products p ON si.product_id = p.id
                            WHERE si.sale_id = ?
                        ");
                        $stmt_items->execute([$sale['id']]);
                        $sale_items = $stmt_items->fetchAll();
                    ?>
                        <tr class="hover:bg-slate-50/50 transition">
                            <td class="py-4 font-mono text-xs text-indigo-500 font-bold">#US-<?php echo str_pad($sale['id'], 5, '0', STR_PAD_LEFT); ?></td>
                            <td class="py-4 font-mono text-xs text-slate-500"><?php echo htmlspecialchars($sale['created_at']); ?></td>
                            <td class="py-4 font-medium text-slate-700"><?php echo htmlspecialchars($sale['customer_name'] ?? 'Walk-In Customer'); ?></td>
                            <td class="py-4 font-mono text-xs text-slate-500"><?php echo htmlspecialchars($sale['staff_name'] ?? 'Self Checkout'); ?></td>
                            <td class="py-4 font-mono text-right font-bold text-indigo-650">$<?php echo number_format($sale['total_amount'], 2); ?></td>
                            <td class="py-4 text-center">
                                <span class="bg-emerald-50 text-emerald-700 text-[10px] font-bold px-2 py-0.5 rounded-full uppercase">
                                    <?php echo htmlspecialchars($sale['status'] ?? 'completed'); ?>
                                </span>
                            </td>
                            <td class="py-4 text-right">
                                <div class="inline-block text-left relative group">
                                    <button class="text-xs text-indigo-600 hover:underline font-semibold cursor-pointer">
                                        Inspect Checklist (<?php echo count($sale_items); ?>)
                                    </button>
                                    
                                    <!-- Tooltip hover box showing individual items -->
                                    <div class="hidden group-hover:block absolute right-0 mt-1 w-64 bg-slate-900 text-white text-xs rounded-xl p-3 shadow-lg z-50 text-left border border-slate-800">
                                        <p class="font-bold border-b border-slate-800 pb-1 mb-2 text-indigo-400">Invoice Items Details</p>
                                        <div class="space-y-1">
                                            <?php foreach ($sale_items as $item): ?>
                                                <div class="flex justify-between">
                                                    <span class="truncate max-w-[150px]" title="<?php echo htmlspecialchars($item['product_name']); ?>"><?php echo htmlspecialchars($item['product_name']); ?></span>
                                                    <span class="font-mono text-slate-400">x<?php echo $item['quantity']; ?> @ $<?php echo number_format($item['unit_price'], 2); ?></span>
                                                </div>
                                            <?php endforeach; ?>
                                        </div>
                                    </div>
                                </div>
                            </td>
                        </tr>
                    <?php endforeach; ?>
                <?php endif; ?>
            </tbody>
        </table>
    </div>
</div>

<?php include_once __DIR__ . '/footer.php'; ?>
