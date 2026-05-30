<?php
// php_version/dashboard.php
require_once __DIR__ . '/config.php';
require_login();

$user_id = get_current_user_id();
$user_role = get_current_user_role();
$message = '';
$err_message = '';

// Handle sale/order submission
if ($_SERVER['REQUEST_METHOD'] === 'POST' && isset($_POST['action']) && $_POST['action'] === 'process_sale') {
    $customer_name = filter_var($_POST['customer_name'] ?? 'Walk-in Customer', FILTER_SANITIZE_SPECIAL_CHARS);
    $product_id = intval($_POST['product_id'] ?? 0);
    $quantity = intval($_POST['quantity'] ?? 0);

    if ($product_id <= 0 || $quantity <= 0) {
        $err_message = "Please select a valid product and input a correct quantity.";
    } else {
        // Query product details and available stock (excluding EXPIRED batches!)
        $stmt_check = $pdo->prepare("
            SELECT p.*, 
                   SUM(CASE WHEN sb.expiry_date >= date('now') OR sb.expiry_date IS NULL THEN sb.quantity ELSE 0 END) as total_quantity
            FROM products p
            LEFT JOIN stock_batches sb ON p.id = sb.product_id
            WHERE p.id = ? 
            GROUP BY p.id
        ");
        $stmt_check->execute([$product_id]);
        $product = $stmt_check->fetch();

        if (!$product) {
            $err_message = "Selected product not found.";
        } elseif ($product['total_quantity'] < $quantity) {
            $err_message = "Insufficient non-expired stock! Available: " . intval($product['total_quantity']) . " " . htmlspecialchars($product['unit'] ?? 'pcs');
        } else {
            // Success: Deduct from oldest stock batches (First-In, First-Out / FIFO)
            try {
                $pdo->beginTransaction();

                // Calculate sale total
                $unit_price = floatval($product['selling_price']);
                $total_amount = $unit_price * $quantity;

                // Insert into sales table
                $stmt_sale = $pdo->prepare("INSERT INTO sales (total_amount, tax_amount, status, customer_name, user_id) VALUES (?, ?, 'completed', ?, ?)");
                $stmt_sale->execute([$total_amount, 0.00, $customer_name, $user_id]);
                $sale_id = $pdo->lastInsertId();

                // Fetch oldest non-expired batches for FIFO extraction
                $stmt_batches = $pdo->prepare("
                    SELECT id, quantity 
                    FROM stock_batches 
                    WHERE product_id = ? AND quantity > 0
                    AND (expiry_date >= date('now') OR expiry_date IS NULL)
                    ORDER BY received_at ASC
                ");
                $stmt_batches->execute([$product_id]);
                $batches = $stmt_batches->fetchAll();

                $remainingToDeduct = $quantity;
                $stmt_sale_item = $pdo->prepare("INSERT INTO sale_items (sale_id, product_id, batch_id, quantity, unit_price) VALUES (?, ?, ?, ?, ?)");
                $stmt_update_batch = $pdo->prepare("UPDATE stock_batches SET quantity = quantity - ? WHERE id = ?");

                foreach ($batches as $batch) {
                    if ($remainingToDeduct <= 0) break;

                    $deduct = min($batch['quantity'], $remainingToDeduct);
                    
                    // Add sale line item
                    $stmt_sale_item->execute([$sale_id, $product_id, $batch['id'], $deduct, $unit_price]);
                    
                    // Subtract from the physical batch
                    $stmt_update_batch->execute([$deduct, $batch['id']]);
                    
                    $remainingToDeduct -= $deduct;
                }

                $pdo->commit();
                $message = "Sale successfully finalized! Invoice ID: #" . $sale_id;

                // Log audit action
                $log_stmt = $pdo->prepare("INSERT INTO audit_logs (user_id, action, details) VALUES (?, 'SALE_COMPLETED', ?)");
                $log_stmt->execute([$user_id, "Sold $quantity of SKU: {$product['sku']} for $" . number_format($total_amount, 2)]);

            } catch (Exception $e) {
                $pdo->rollBack();
                $err_message = "Transaction failed: " . $e->getMessage();
            }
        }
    }
}

// Stats Queries
// 1. Total stock items (non-expired)
$avg_st = $pdo->query("SELECT SUM(quantity) FROM stock_batches WHERE expiry_date >= date('now') OR expiry_date IS NULL")->fetchColumn() ?: 0;
// 2. Categories
$cat_cnt = $pdo->query("SELECT COUNT(*) FROM categories")->fetchColumn() ?: 0;
// 3. Sales revenue today
$revenue = $pdo->query("SELECT SUM(total_amount) FROM sales WHERE date(created_at) = date('now')")->fetchColumn() ?: 0.00;
// 4. Low stock levels alert count
$low_stock_limit = 15; // standard warning threshold for this display
$low_stock_stmt = $pdo->prepare("
    SELECT COUNT(*) FROM (
        SELECT p.id
        FROM products p
        LEFT JOIN stock_batches sb ON p.id = sb.product_id
        GROUP BY p.id
        HAVING SUM(CASE WHEN sb.expiry_date >= date('now') OR sb.expiry_date IS NULL THEN sb.quantity ELSE 0 END) <= p.min_stock_level
    )
");
$low_stock_stmt->execute();
$low_stock_items_count = $low_stock_stmt->fetchColumn() ?: 0;

// Expiry warning list (expired items)
$expired_cnt = $pdo->query("SELECT SUM(quantity) FROM stock_batches WHERE expiry_date < date('now')")->fetchColumn() ?: 0;

// Fetch active products for order dropdown
$prods_list_stmt = $pdo->query("
    SELECT p.id, p.name, p.sku, p.selling_price, p.unit,
           SUM(CASE WHEN sb.expiry_date >= date('now') OR sb.expiry_date IS NULL THEN sb.quantity ELSE 0 END) as total_quantity
    FROM products p
    LEFT JOIN stock_batches sb ON p.id = sb.product_id
    GROUP BY p.id
    ORDER BY p.name ASC
");
$active_products = $prods_list_stmt->fetchAll();

include_once __DIR__ . '/header.php';
?>

<!-- Info Toast alerts -->
<?php if (!empty($message)): ?>
    <div class="mb-6 p-4 bg-emerald-50 text-emerald-800 rounded-2xl border border-emerald-100 flex items-center space-x-3 animation-fade">
        <svg class="w-5 h-5 text-emerald-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
            <path stroke-linecap="round" stroke-linejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
        <span class="text-sm font-medium"><?php echo htmlspecialchars($message); ?></span>
    </div>
<?php endif; ?>

<?php if (!empty($err_message)): ?>
    <div class="mb-6 p-4 bg-red-50 text-red-800 rounded-2xl border border-red-100 flex items-center space-x-3 animation-fade">
        <svg class="w-5 h-5 text-red-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
            <path stroke-linecap="round" stroke-linejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
        </svg>
        <span class="text-sm font-medium"><?php echo htmlspecialchars($err_message); ?></span>
    </div>
<?php endif; ?>

<!-- Overview Cards Container (Bento Box style) -->
<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
    <div class="bg-white rounded-2xl p-6 border border-slate-100 shadow-sm flex items-center justify-between">
        <div>
            <p class="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">Total Stock (Regular)</p>
            <h3 class="text-2xl font-bold font-mono text-slate-900"><?php echo number_format($avg_st); ?> <span class="text-xs font-normal text-slate-500">units</span></h3>
        </div>
        <div class="w-12 h-12 rounded-xl bg-indigo-50 text-indigo-500 flex items-center justify-center font-bold">ST</div>
    </div>

    <div class="bg-white rounded-2xl p-6 border border-slate-100 shadow-sm flex items-center justify-between">
        <div>
            <p class="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">Categories Loaded</p>
            <h3 class="text-2xl font-bold font-mono text-slate-900"><?php echo $cat_cnt; ?> <span class="text-xs font-normal text-slate-500">groups</span></h3>
        </div>
        <div class="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-500 flex items-center justify-center font-bold">CG</div>
    </div>

    <div class="bg-white rounded-2xl p-6 border border-slate-100 shadow-sm flex items-center justify-between">
        <div>
            <p class="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">Total Revenue (Today)</p>
            <h3 class="text-2xl font-bold font-mono text-slate-900">$<?php echo number_format($revenue, 2); ?></h3>
        </div>
        <div class="w-12 h-12 rounded-xl bg-orange-50 text-orange-500 flex items-center justify-center font-bold">RV</div>
    </div>

    <div class="bg-white rounded-2xl p-6 border border-slate-100 shadow-sm flex items-center justify-between">
        <div>
            <p class="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">Low Stock Alerts</p>
            <h3 class="text-2xl font-bold font-mono text-slate-900 <?php echo $low_stock_items_count > 0 ? 'text-rose-500' : ''; ?>"><?php echo $low_stock_items_count; ?> <span class="text-xs font-normal text-slate-550">items</span></h3>
        </div>
        <div class="w-12 h-12 rounded-xl bg-rose-50 text-rose-500 flex items-center justify-center font-bold">LW</div>
    </div>
</div>

<div class="grid grid-cols-1 lg:grid-cols-3 gap-8">
    <!-- POS / Point-of-Sale Order Processing Card -->
    <div class="bg-white border border-slate-100 rounded-2xl p-6 lg:col-span-1 shadow-sm h-fit">
        <h2 class="text-lg font-bold text-slate-800 mb-4 flex items-center space-x-2">
            <svg class="w-5 h-5 text-indigo-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                <path stroke-linecap="round" stroke-linejoin="round" d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" />
            </svg>
            <span>Take Quick Order</span>
        </h2>
        
        <form action="dashboard.php" method="POST" class="space-y-4">
            <input type="hidden" name="action" value="process_sale">

            <div>
                <label class="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">Customer Profile</label>
                <input 
                    type="text" 
                    name="customer_name" 
                    placeholder="Walk-in Customer" 
                    class="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:border-indigo-500 focus:bg-white transition"
                >
            </div>

            <div>
                <label class="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">Select non-expired Item</label>
                <select 
                    id="order_product" 
                    name="product_id" 
                    required 
                    class="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:border-indigo-500 focus:bg-white transition"
                    onchange="updateOrderMaxQty()"
                >
                    <option value="">-- Choose Product --</option>
                    <?php foreach ($active_products as $p): ?>
                        <option 
                            value="<?php echo $p['id']; ?>" 
                            data-max="<?php echo intval($p['total_quantity']); ?>"
                            data-price="<?php echo floatval($p['selling_price']); ?>"
                            data-unit="<?php echo htmlspecialchars($p['unit'] ?? 'pcs'); ?>"
                        >
                            <?php echo htmlspecialchars($p['name']); ?> (SKU: <?php echo htmlspecialchars($p['sku']); ?>) - Avail: <?php echo intval($p['total_quantity']); ?>
                        </option>
                    <?php endphp; ?>
                </select>
            </div>

            <div class="grid grid-cols-2 gap-4">
                <div>
                    <label class="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">Quantity <span id="unit_tag" class="text-slate-400"></span></label>
                    <input 
                        type="number" 
                        name="quantity" 
                        id="order_qty" 
                        required 
                        min="1" 
                        placeholder="1" 
                        class="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:border-indigo-500 focus:bg-white transition"
                        oninput="calculateRunningTotal()"
                    >
                </div>
                <div>
                    <label class="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">Est. Unit Price</label>
                    <input 
                        type="text" 
                        id="order_price" 
                        readonly 
                        class="w-full p-2.5 bg-slate-100 border border-slate-200 rounded-xl text-sm text-slate-500 font-mono outline-none cursor-not-allowed"
                        value="$0.00"
                    >
                </div>
            </div>

            <div class="pt-4 border-t border-slate-100 flex items-center justify-between">
                <div>
                    <span class="text-xs text-slate-400 font-semibold uppercase">Grand Total:</span>
                    <span id="running_total" class="block text-xl font-bold font-mono text-indigo-600">$0.00</span>
                </div>
                <button 
                    type="submit" 
                    class="py-2 px-5 bg-indigo-600 text-white rounded-xl font-semibold hover:bg-indigo-700 transition shadow-sm text-sm"
                >
                    Complete Checkout
                </button>
            </div>
        </form>
    </div>

    <!-- Active High stock inventory view panel -->
    <div class="bg-white border border-slate-100 rounded-2xl p-6 lg:col-span-2 shadow-sm">
        <h2 class="text-lg font-bold text-slate-800 mb-4 flex items-center justify-between">
            <span class="flex items-center space-x-2">
                <svg class="w-5 h-5 text-indigo-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
                </svg>
                <span>Live Stock Levels (Non-Expired Items Only)</span>
            </span>
            <span class="text-xs font-mono py-1 px-3 bg-slate-100 text-slate-500 rounded-full font-medium">Auto-Refreshing</span>
        </h2>

        <div class="overflow-x-auto">
            <table class="w-full border-collapse">
                <thead>
                    <tr class="border-b border-slate-150 text-left">
                        <th class="py-3 text-xs font-bold text-slate-400 uppercase tracking-wider">Item Details</th>
                        <th class="py-3 text-xs font-bold text-slate-400 uppercase tracking-wider">SKU</th>
                        <th class="py-3 text-xs font-bold text-slate-400 uppercase tracking-wider">Price/Unit</th>
                        <th class="py-3 text-xs font-bold text-slate-400 uppercase tracking-wider">Current Stock</th>
                        <th class="py-3 text-xs font-bold text-slate-400 uppercase tracking-wider">Threshold Status</th>
                    </tr>
                </thead>
                <tbody class="divide-y divide-slate-100 text-sm">
                    <?php 
                    $limit_prods = array_slice($active_products, 0, 8); // Select top 8 for screen spacing
                    foreach ($limit_prods as $p): 
                        $status_label = 'Normal';
                        $status_cls = 'bg-emerald-50 text-emerald-700';
                        if ($p['total_quantity'] <= 0) {
                            $status_label = 'Out of Stock';
                            $status_cls = 'bg-rose-50 text-rose-700';
                        } elseif ($p['total_quantity'] <= $p['min_stock_level']) {
                            $status_label = 'Low Stock';
                            $status_cls = 'bg-orange-50 text-orange-700';
                        }
                    ?>
                        <tr class="hover:bg-slate-50/50 transition">
                            <td class="py-3 font-semibold text-slate-900"><?php echo htmlspecialchars($p['name']); ?></td>
                            <td class="py-3 font-mono text-xs text-slate-500"><?php echo htmlspecialchars($p['sku']); ?></td>
                            <td class="py-3 font-mono text-xs text-slate-600">$<?php echo number_format($p['selling_price'], 2); ?></td>
                            <td class="py-3 font-mono font-semibold"><?php echo intval($p['total_quantity']); ?> / <span class="text-[10px] text-slate-400"><?php echo htmlspecialchars($p['unit'] ?? 'pcs'); ?></span></td>
                            <td class="py-3">
                                <span class="px-2.5 py-1 rounded-full text-xs font-semibold <?php echo $status_cls; ?>">
                                    <?php echo $status_label; ?>
                                </span>
                            </td>
                        </tr>
                    <?php endforeach; ?>
                </tbody>
            </table>
        </div>
        <div class="mt-4 pt-4 border-t border-slate-100 text-right">
            <a href="stock.php" class="text-xs font-semibold text-indigo-500 hover:underline">View comprehensive stock ledger &rarr;</a>
        </div>
    </div>
</div>

<script>
    function updateOrderMaxQty() {
        const select = document.getElementById('order_product');
        const selectedOption = select.options[select.selectedIndex];
        const qty_input = document.getElementById('order_qty');
        const price_input = document.getElementById('order_price');
        const unit_tag = document.getElementById('unit_tag');

        if (!selectedOption || select.value === '') {
            qty_input.max = "";
            price_input.value = "$0.00";
            unit_tag.innerText = "";
            return;
        }

        const max = selectedOption.getAttribute('data-max');
        const price = selectedOption.getAttribute('data-price');
        const unit = selectedOption.getAttribute('data-unit');

        qty_input.max = max;
        qty_input.placeholder = "Max " + max;
        price_input.value = "$" + parseFloat(price).toFixed(2);
        unit_tag.innerText = "(" + unit + ")";
        calculateRunningTotal();
    }

    function calculateRunningTotal() {
        const select = document.getElementById('order_product');
        const selectedOption = select.options[select.selectedIndex];
        const qty_val = parseInt(document.getElementById('order_qty').value) || 0;
        const total_lbl = document.getElementById('running_total');

        if (!selectedOption || select.value === '') {
            total_lbl.innerText = "$0.00";
            return;
        }

        const price = parseFloat(selectedOption.getAttribute('data-price'));
        const total = price * qty_val;
        total_lbl.innerText = "$" + total.toFixed(2);
    }
</script>

<?php include_once __DIR__ . '/footer.php'; ?>
