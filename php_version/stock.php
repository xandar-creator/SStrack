<?php
// php_version/stock.php
require_once __DIR__ . '/config.php';
require_login();

$user_id = get_current_user_id();
$user_role = get_current_user_role();
$message = '';
$err_message = '';

// 1. Handle add/modify requests
if ($_SERVER['REQUEST_METHOD'] === 'POST' && isset($_POST['action'])) {
    $action = $_POST['action'];

    if ($action === 'add_product') {
        $name = filter_var($_POST['name'] ?? '', FILTER_SANITIZE_SPECIAL_CHARS);
        $sku = filter_var($_POST['sku'] ?? '', FILTER_SANITIZE_SPECIAL_CHARS);
        $cat_id = intval($_POST['category_id'] ?? 0);
        $min_stock = intval($_POST['min_stock'] ?? 10);
        $selling_price = floatval($_POST['selling_price'] ?? 0);
        $unit = filter_var($_POST['unit'] ?? 'pcs', FILTER_SANITIZE_SPECIAL_CHARS);
        $desc = filter_var($_POST['description'] ?? '', FILTER_SANITIZE_SPECIAL_CHARS);

        if (empty($name) || empty($sku) || $cat_id <= 0) {
            $err_message = "All product fields are required.";
        } else {
            if ($user_role === 'admin') {
                try {
                    $stmt = $pdo->prepare("INSERT INTO products (category_id, sku, name, description, min_stock_level, unit, selling_price) VALUES (?, ?, ?, ?, ?, ?, ?)");
                    $stmt->execute([$cat_id, $sku, $name, $desc, $min_stock, $unit, $selling_price]);
                    
                    $log = $pdo->prepare("INSERT INTO audit_logs (user_id, action, details) VALUES (?, 'PRODUCT_CREATED', ?)");
                    $log->execute([$user_id, "Product: $name (SKU: $sku) registered directly by admin"]);

                    $message = "Product registered successfully!";
                } catch (PDOException $e) {
                    $err_message = "SKU already exists or database error: " . $e->getMessage();
                }
            } else {
                // Staff: submit approval request
                $payload = [
                    'category_id' => $cat_id,
                    'sku' => $sku,
                    'name' => $name,
                    'description' => $desc,
                    'min_stock_level' => $min_stock,
                    'unit' => $unit,
                    'selling_price' => $selling_price
                ];
                $stmt = $pdo->prepare("INSERT INTO approvals (type, data, requester_id, status) VALUES ('product_creation', ?, ?, 'pending')");
                $stmt->execute([json_encode($payload), $user_id]);
                
                $message = "Your product registration request has been submitted for administrator review!";
            }
        }
    }

    elseif ($action === 'edit_product') {
        $prod_id = intval($_POST['product_id'] ?? 0);
        $name = filter_var($_POST['name'] ?? '', FILTER_SANITIZE_SPECIAL_CHARS);
        $min_stock = intval($_POST['min_stock'] ?? 10);
        $selling_price = floatval($_POST['selling_price'] ?? 0);
        $desc = filter_var($_POST['description'] ?? '', FILTER_SANITIZE_SPECIAL_CHARS);

        if ($prod_id <= 0 || empty($name)) {
            $err_message = "Valid fields are required.";
        } else {
            if ($user_role === 'admin') {
                // Admins edit directly
                $stmt = $pdo->prepare("UPDATE products SET name = ?, min_stock_level = ?, selling_price = ?, description = ? WHERE id = ?");
                $stmt->execute([$name, $min_stock, $selling_price, $desc, $prod_id]);

                $log = $pdo->prepare("INSERT INTO audit_logs (user_id, action, details) VALUES (?, 'PRODUCT_UPDATED', ?)");
                $log->execute([$user_id, "Product ID: $prod_id updated by admin"]);

                $message = "Product successfully updated!";
            } else {
                // Staff: Propose / request modification properties
                $payload = [
                    'id' => $prod_id,
                    'name' => $name,
                    'min_stock_level' => $min_stock,
                    'selling_price' => $selling_price,
                    'description' => $desc
                ];
                $stmt = $pdo->prepare("INSERT INTO approvals (type, data, requester_id, status) VALUES ('product_edit', ?, ?, 'pending')");
                $stmt->execute([json_encode($payload), $user_id]);

                $message = "Request to update product has been submitted for Admin approval. Staff cannot overwrite products directly.";
            }
        }
    }

    elseif ($action === 'stock_intake') {
        $prod_id = intval($_POST['product_id'] ?? 0);
        $qty = intval($_POST['quantity'] ?? 0);
        $buy_price = floatval($_POST['purchase_price'] ?? 0);
        $expiry = filter_var($_POST['expiry_date'] ?? '', FILTER_SANITIZE_SPECIAL_CHARS);

        if ($prod_id <= 0 || $qty <= 0) {
            $err_message = "Correct product and quantity are strictly required.";
        } else {
            $expiry_val = !empty($expiry) ? $expiry : null;

            if ($user_role === 'admin') {
                $stmt = $pdo->prepare("INSERT INTO stock_batches (product_id, quantity, purchase_price, expiry_date) VALUES (?, ?, ?, ?)");
                $stmt->execute([$prod_id, $qty, $buy_price, $expiry_val]);

                $log = $pdo->prepare("INSERT INTO audit_logs (user_id, action, details) VALUES (?, 'STOCK_INTAKE', ?)");
                $log->execute([$user_id, "Batch loaded: Product ID $prod_id, Qty: $qty directly by admin"]);

                $message = "Stock batch registered successfully!";
            } else {
                // Staff: propose stock batch intake
                $payload = [
                    'product_id' => $prod_id,
                    'quantity' => $qty,
                    'purchase_price' => $buy_price,
                    'expiry_date' => $expiry_val
                ];
                $stmt = $pdo->prepare("INSERT INTO approvals (type, data, requester_id, status) VALUES ('stock_intake', ?, ?, 'pending')");
                $stmt->execute([json_encode($payload), $user_id]);

                $message = "Your stock intake entry proposal has been logged and sent to Administrators for speed review.";
            }
        }
    }
}

// Stats / directory fetch lists
$prods_query = $pdo->query("
    SELECT p.*, c.name as category_name, 
           SUM(CASE WHEN sb.expiry_date >= date('now') OR sb.expiry_date IS NULL THEN sb.quantity ELSE 0 END) as total_quantity
    FROM products p
    LEFT JOIN categories c ON p.category_id = c.id
    LEFT JOIN stock_batches sb ON p.id = sb.product_id
    GROUP BY p.id
    ORDER BY p.name ASC
");
$all_products = $prods_query->fetchAll();

$cats_query = $pdo->query("SELECT * FROM categories ORDER BY name ASC");
$categories = $cats_query->fetchAll();

include_once __DIR__ . '/header.php';
?>

<!-- Prompt notifications banners -->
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

<!-- Quick Action Triggers Buttons Grid -->
<div class="flex flex-wrap gap-4 mb-8">
    <button onclick="toggleModal('modal_add_product')" class="py-2.5 px-5 bg-indigo-600 text-white hover:bg-indigo-700 rounded-xl text-sm font-semibold shadow-sm transition flex items-center space-x-2">
        <span>+ Register New Product</span>
    </button>
    <button onclick="toggleModal('modal_stock_intake')" class="py-2.5 px-5 bg-emerald-600 text-white hover:bg-emerald-700 rounded-xl text-sm font-semibold shadow-sm transition flex items-center space-x-2">
        <span>+ Log New Stock Batch</span>
    </button>
</div>

<!-- Stock Directory Table Card -->
<div class="bg-white rounded-2xl border border-slate-100 shadow-sm p-6">
    <div class="flex justify-between items-center mb-6">
        <h2 class="text-lg font-bold text-slate-800">Master Stock Registrar</h2>
        <span class="text-xs bg-slate-50 border border-slate-150 py-1.5 px-3 rounded-xl font-mono text-slate-500">Total Items: <?php echo count($all_products); ?></span>
    </div>

    <div class="overflow-x-auto">
        <table class="w-full border-collapse">
            <thead>
                <tr class="border-b border-slate-150 text-left">
                    <th class="py-3 text-xs font-bold text-slate-400 uppercase tracking-wider">SKU</th>
                    <th class="py-3 text-xs font-bold text-slate-400 uppercase tracking-wider">Product Name</th>
                    <th class="py-3 text-xs font-bold text-slate-400 uppercase tracking-wider">Category</th>
                    <th class="py-3 text-xs font-bold text-slate-400 uppercase tracking-wider">Pricing</th>
                    <th class="py-3 text-xs font-bold text-slate-400 uppercase tracking-wider">Qty in Stock</th>
                    <th class="py-3 text-xs font-bold text-slate-400 uppercase tracking-wider">Level Alert</th>
                    <th class="py-3 text-xs font-bold text-slate-400 uppercase tracking-wider text-right">Actions</th>
                </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 text-sm">
                <?php foreach ($all_products as $prod): ?>
                    <tr class="hover:bg-slate-50/55 transition">
                        <td class="py-3.5 font-mono text-xs text-slate-500 font-semibold"><?php echo htmlspecialchars($prod['sku']); ?></td>
                        <td class="py-3.5 font-semibold text-slate-900">
                            <div><?php echo htmlspecialchars($prod['name']); ?></div>
                            <span class="text-[10px] text-slate-400 font-normal block max-w-xs truncate"><?php echo htmlspecialchars($prod['description'] ?? 'No extra tags'); ?></span>
                        </td>
                        <td class="py-3.5 text-slate-500 font-medium"><?php echo htmlspecialchars($prod['category_name'] ?? 'Uncategorized'); ?></td>
                        <td class="py-3.5 font-mono text-slate-600">$<?php echo number_format($prod['selling_price'], 2); ?></td>
                        <td class="py-3.5 font-semibold font-mono <?php echo $prod['total_quantity'] <= $prod['min_stock_level'] ? 'text-rose-500' : 'text-slate-700'; ?>">
                            <?php echo intval($prod['total_quantity']); ?>
                            <span class="text-xs font-normal text-slate-400">/ <?php echo htmlspecialchars($prod['unit']); ?></span>
                        </td>
                        <td class="py-3.5">
                            <?php if ($prod['total_quantity'] <= 0): ?>
                                <span class="bg-red-50 text-red-700 text-[10px] font-bold px-2 py-0.5 rounded-full uppercase">Out Of Stock</span>
                            <?php elseif ($prod['total_quantity'] <= $prod['min_stock_level']): ?>
                                <span class="bg-orange-50 text-orange-700 text-[10px] font-bold px-2 py-0.5 rounded-full uppercase">Low Stock</span>
                            <?php else: ?>
                                <span class="bg-indigo-50 text-indigo-700 text-[10px] font-bold px-2 py-0.5 rounded-full uppercase">Sufficient</span>
                            <?php endif; ?>
                        </td>
                        <td class="py-3.5 text-right">
                            <button 
                                onclick="openEditModal(<?php echo htmlspecialchars(json_encode($prod)); ?>)" 
                                class="p-1 px-3 border border-slate-200 hover:border-indigo-500 text-xs text-slate-500 hover:text-indigo-600 rounded-lg transition font-medium"
                            >
                                <?php echo ($user_role === 'admin' ? 'Edit Details' : 'Request Edit'); ?>
                            </button>
                        </td>
                    </tr>
                <?php endforeach; ?>
            </tbody>
        </table>
    </div>
</div>

<!-- Modal: ADD PRODUCT -->
<div id="modal_add_product" class="hidden fixed inset-0 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 z-50">
    <div class="bg-white rounded-2xl shadow-xl w-full max-w-lg border border-slate-100 p-6 relative">
        <h3 class="text-lg font-bold text-slate-900 mb-1">Register New Product</h3>
        <p class="text-xs text-slate-400 mb-6">
            <?php echo $user_role === 'admin' ? 'Registering immediately adds product to catalogue.' : 'Requires structural admin review signature before addition.'; ?>
        </p>

        <form action="stock.php" method="POST" class="space-y-4">
            <input type="hidden" name="action" value="add_product">
            <div class="grid grid-cols-2 gap-4">
                <div>
                    <label class="block text-xs font-semibold text-slate-500 uppercase mb-1">Product SKU (Unique)</label>
                    <input type="text" name="sku" required placeholder="e.g. HC-991" class="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:border-indigo-500 focus:bg-white">
                </div>
                <div>
                    <label class="block text-xs font-semibold text-slate-500 uppercase mb-1">Product Name</label>
                    <input type="text" name="name" required placeholder="Juice box" class="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:border-indigo-500 focus:bg-white">
                </div>
            </div>

            <div class="grid grid-cols-2 gap-4">
                <div>
                    <label class="block text-xs font-semibold text-slate-500 uppercase mb-1">Category</label>
                    <select name="category_id" required class="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:border-indigo-500 focus:bg-white">
                        <?php foreach ($categories as $cat): ?>
                            <option value="<?php echo $cat['id']; ?>"><?php echo htmlspecialchars($cat['name']); ?></option>
                        <?php endforeach; ?>
                    </select>
                </div>
                <div>
                    <label class="block text-xs font-semibold text-slate-500 uppercase mb-1">UOM Unit</label>
                    <input type="text" name="unit" value="pcs" required class="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:border-indigo-500 focus:bg-white">
                </div>
            </div>

            <div class="grid grid-cols-2 gap-4">
                <div>
                    <label class="block text-xs font-semibold text-slate-500 uppercase mb-1">Selling Price ($)</label>
                    <input type="number" step="0.01" name="selling_price" required placeholder="12.50" class="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:border-indigo-500 focus:bg-white">
                </div>
                <div>
                    <label class="block text-xs font-semibold text-slate-500 uppercase mb-1">Low Stock Level Warning</label>
                    <input type="number" name="min_stock" value="10" required class="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:border-indigo-500 focus:bg-white">
                </div>
            </div>

            <div>
                <label class="block text-xs font-semibold text-slate-500 uppercase mb-1">Description</label>
                <textarea name="description" placeholder="A brief description of this item..." class="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl text-sm h-20 outline-none focus:border-indigo-500 focus:bg-white"></textarea>
            </div>

            <div class="pt-4 border-t border-slate-100 flex justify-end space-x-3">
                <button type="button" onclick="toggleModal('modal_add_product')" class="py-2 px-4 border border-slate-200 text-slate-500 hover:bg-slate-50 rounded-xl text-xs font-semibold transition">Cancel</button>
                <button type="submit" class="py-2 px-5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold transition">Submit Request</button>
            </div>
        </form>
    </div>
</div>

<!-- Modal: STOCK INTAKE -->
<div id="modal_stock_intake" class="hidden fixed inset-0 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 z-50">
    <div class="bg-white rounded-2xl shadow-xl w-full max-w-md border border-slate-100 p-6 relative">
        <h3 class="text-lg font-bold text-slate-900 mb-1">Log New Stock Batch</h3>
        <p class="text-xs text-slate-400 mb-6">
            <?php echo $user_role === 'admin' ? 'Inward batches loads immediately to shelves.' : 'Inward quantities require administrator verification review.'; ?>
        </p>

        <form action="stock.php" method="POST" class="space-y-4">
            <input type="hidden" name="action" value="stock_intake">
            <div>
                <label class="block text-xs font-semibold text-slate-500 uppercase mb-1">Select Product SKU</label>
                <select name="product_id" required class="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:border-indigo-500 focus:bg-white">
                    <?php foreach ($all_products as $prod): ?>
                        <option value="<?php echo $prod['id']; ?>"><?php echo htmlspecialchars($prod['name']); ?> (SKU: <?php echo htmlspecialchars($prod['sku']); ?>)</option>
                    <?php endforeach; ?>
                </select>
            </div>

            <div class="grid grid-cols-2 gap-4">
                <div>
                    <label class="block text-xs font-semibold text-slate-500 uppercase mb-1">Quantity</label>
                    <input type="number" name="quantity" required min="1" placeholder="e.g. 50" class="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:border-indigo-500 focus:bg-white">
                </div>
                <div>
                    <label class="block text-xs font-semibold text-slate-500 uppercase mb-1">Purchase Cost ($)</label>
                    <input type="number" step="0.01" name="purchase_price" required placeholder="e.g. 7.20" class="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:border-indigo-500 focus:bg-white">
                </div>
            </div>

            <div>
                <label class="block text-xs font-semibold text-slate-500 uppercase mb-1">Expiry Date <span class="text-[10px] text-slate-450 normal-case">(Leave blank if non-perishable)</span></label>
                <input type="date" name="expiry_date" class="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:border-indigo-500 focus:bg-white">
            </div>

            <div class="pt-4 border-t border-slate-100 flex justify-end space-x-3">
                <button type="button" onclick="toggleModal('modal_stock_intake')" class="py-2 px-4 border border-slate-200 text-slate-500 hover:bg-slate-50 rounded-xl text-xs font-semibold transition">Cancel</button>
                <button type="submit" class="py-2 px-5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold transition">Submit Proposal</button>
            </div>
        </form>
    </div>
</div>

<!-- Modal: EDIT PRODUCT (Reusable) -->
<div id="modal_edit_product" class="hidden fixed inset-0 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 z-50">
    <div class="bg-white rounded-2xl shadow-xl w-full max-w-md border border-slate-100 p-6 relative">
        <h3 id="edit_modal_title" class="text-lg font-bold text-slate-900 mb-1">Modify Product</h3>
        <p class="text-xs text-slate-400 mb-5">
            <?php echo $user_role === 'admin' ? 'Updates will immediately sync across live databases.' : 'Staff request proposal will undergo full admin approval.'; ?>
        </p>

        <form action="stock.php" method="POST" class="space-y-4">
            <input type="hidden" name="action" value="edit_product">
            <input type="hidden" name="product_id" id="edit_product_id">
            
            <div>
                <label class="block text-xs font-semibold text-slate-500 uppercase mb-1">Product SKU (Read Only)</label>
                <input type="text" id="edit_sku" readonly class="w-full p-2 bg-slate-100 text-slate-500 border border-slate-200 rounded-xl text-sm cursor-not-allowed">
            </div>

            <div>
                <label class="block text-xs font-semibold text-slate-500 uppercase mb-1">Product Name</label>
                <input type="text" name="name" id="edit_name" required class="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:border-indigo-500 focus:bg-white">
            </div>

            <div class="grid grid-cols-2 gap-4">
                <div>
                    <label class="block text-xs font-semibold text-slate-500 uppercase mb-1">Selling Price ($)</label>
                    <input type="number" step="0.01" name="selling_price" id="edit_price" required class="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:border-indigo-500 focus:bg-white">
                </div>
                <div>
                    <label class="block text-xs font-semibold text-slate-500 uppercase mb-1">Min Level</label>
                    <input type="number" name="min_stock" id="edit_min" required class="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:border-indigo-500 focus:bg-white">
                </div>
            </div>

            <div>
                <label class="block text-xs font-semibold text-slate-500 uppercase mb-1">Description</label>
                <textarea name="description" id="edit_desc" class="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl text-sm h-20 outline-none focus:border-indigo-500 focus:bg-white"></textarea>
            </div>

            <div class="pt-4 border-t border-slate-100 flex justify-end space-x-3">
                <button type="button" onclick="toggleModal('modal_edit_product')" class="py-2 px-4 border border-slate-200 text-slate-500 hover:bg-slate-50 rounded-xl text-xs font-semibold transition">Cancel</button>
                <button type="submit" class="py-2 px-5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold transition"><?php echo $user_role === 'admin' ? 'Apply Now' : 'Send Proposal'; ?></button>
            </div>
        </form>
    </div>
</div>

<script>
    function toggleModal(id) {
        document.getElementById(id).classList.toggle('hidden');
    }

    function openEditModal(prod) {
        document.getElementById('edit_product_id').value = prod.id;
        document.getElementById('edit_sku').value = prod.sku;
        document.getElementById('edit_name').value = prod.name;
        document.getElementById('edit_price').value = prod.selling_price;
        document.getElementById('edit_min').value = prod.min_stock_level;
        document.getElementById('edit_desc').value = prod.description || '';

        toggleModal('modal_edit_product');
    }
</script>

<?php include_once __DIR__ . '/footer.php'; ?>
