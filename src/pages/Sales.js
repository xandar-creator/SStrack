import React from 'react';
import { Search, Printer, CheckCircle, Clock, MoreVertical, Download, ChevronDown, ChevronUp, AlertCircle, AlertTriangle, Loader2, X, Plus, ShoppingCart, DollarSign, Package, User, Filter, Calendar, ChevronLeft, ChevronRight, Trash2, Camera, Scan } from 'lucide-react';
import { cn } from '../lib/utils';
import { format } from 'date-fns';

import { apiFetch } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import BarcodeScanner from '../components/BarcodeScanner';

export default function Sales() {
  const { user } = useAuth();
  const [sales, setSales] = React.useState([]);
  const [loading, setLoading] = React.useState(true);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [expandedSales, setExpandedSales] = React.useState(new Set());
  const [searchQuery, setSearchQuery] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState('all');
  const [dateRange, setDateRange] = React.useState({ from: '', to: '' });
  const [amountRange, setAmountRange] = React.useState({ min: '', max: '' });
  const [isFilterBarOpen, setIsFilterBarOpen] = React.useState(false);
  const [isNewSaleModalOpen, setIsNewSaleModalOpen] = React.useState(false);
  const [isSubmitConfirmOpen, setIsSubmitConfirmOpen] = React.useState(false);
  const [products, setProducts] = React.useState([]);
  const [newSaleItems, setNewSaleItems] = React.useState([]);
  const [customerName, setCustomerName] = React.useState('');
  const [confirmModal, setConfirmModal] = React.useState({
    isOpen: false,
    saleId: null,
    status: ''
  });

  // States for order confirmation/verification via SKU/barcode scanning
  const [isVerifyModalOpen, setIsVerifyModalOpen] = React.useState(false);
  const [verifyItems, setVerifyItems] = React.useState([]);
  const [manualBarcode, setManualBarcode] = React.useState('');
  const [isVerificationScannerOpen, setIsVerificationScannerOpen] = React.useState(false);
  const [verificationError, setVerificationError] = React.useState('');
  const [verificationTargetSaleId, setVerificationTargetSaleId] = React.useState(null);

  const [currentPage, setCurrentPage] = React.useState(1);
  const itemsPerPage = 50;

  const fetchSales = () => {
    setLoading(true);
    apiFetch('/api/sales')
      .then(res => {
        if (!res.ok) throw new Error('Failed to fetch sales');
        return res.json();
      })
      .then(data => {
        if (Array.isArray(data)) {
          setSales(data);
        } else {
          console.error('[Sales] Expected array but got:', data);
        }
        setLoading(false);
      })
      .catch(err => {
        console.error(err);
        setLoading(false);
      });
  };

  const fetchProducts = () => {
    apiFetch('/api/inventory')
      .then(res => {
        if (!res.ok) throw new Error('Failed to fetch inventory');
        return res.json();
      })
      .then(data => {
        if (Array.isArray(data)) {
          setProducts(data);
        }
      })
      .catch(err => console.error(err));
  };

  React.useEffect(() => {
    fetchSales();
    fetchProducts();
  }, []);

  const toggleExpand = (id) => {
    const newExpanded = new Set(expandedSales);
    if (newExpanded.has(id)) {
      newExpanded.delete(id);
    } else {
      newExpanded.add(id);
    }
    setExpandedSales(newExpanded);
  };

  const handleUpdateStatusClick = (id, status) => {
    if (status === 'completed') {
      // Find the sale from current loaded sales list
      const sale = sales.find(s => s.id === id);
      if (sale && sale.items && sale.items.length > 0) {
        // Prepare items for verification using correct sku codes
        const itemsToVerify = sale.items.map(item => {
          const product = products.find(p => p.id === item.product_id);
          return {
            product_id: item.product_id,
            product_name: item.product_name || 'Unknown Product',
            sku: product ? product.sku || '' : '',
            quantity: item.quantity,
            confirmed: 0,
            unit_price: item.unit_price
          };
        });

        setVerifyItems(itemsToVerify);
        setVerificationTargetSaleId(id);
        setIsVerifyModalOpen(true);
      } else {
        setConfirmModal({ isOpen: true, saleId: id, status });
      }
    } else {
      setConfirmModal({ isOpen: true, saleId: id, status });
    }
  };

  const confirmUpdateStatus = async () => {
    if (!confirmModal.saleId) return;
    
    setIsSubmitting(true);
    await apiFetch('/api/sales/status', {
      method: 'POST',
      body: JSON.stringify({ id: confirmModal.saleId, status: confirmModal.status }),
    });
    setConfirmModal({ isOpen: false, saleId: null, status: '' });
    setIsSubmitting(false);
    fetchSales();
  };

  const handleNewSaleSubmit = (e) => {
    e.preventDefault();
    if (newSaleItems.length === 0) return;
    
    // Check if everything is populated
    const itemsToVerify = newSaleItems.map(item => {
      const product = products.find(p => p.id === item.product_id);
      return {
        product_id: item.product_id,
        product_name: item.product_name || 'Unknown Product',
        sku: product ? product.sku || '' : '',
        quantity: item.quantity,
        confirmed: 0,
        unit_price: item.unit_price
      };
    });

    setVerifyItems(itemsToVerify);
    setVerificationTargetSaleId(null);
    setIsVerifyModalOpen(true);
  };

  const handleVerifyScan = (decodedText) => {
    const textClean = decodedText.trim();
    let matched = false;
    
    setVerifyItems(prevItems => {
      const updated = prevItems.map(item => {
        if (item.sku.toLowerCase() === textClean.toLowerCase() && item.confirmed < item.quantity) {
          matched = true;
          return { ...item, confirmed: item.confirmed + 1 };
        }
        return item;
      });

      if (!matched) {
        setVerificationError(`No match or already fully confirmed for SKU: "${textClean}"`);
        setTimeout(() => setVerificationError(''), 4500);
      } else {
        setVerificationError('');
      }

      return updated;
    });
    
    setIsVerificationScannerOpen(false);
  };

  const handleManualVerifySubmit = (e) => {
    e.preventDefault();
    if (!manualBarcode.trim()) return;
    handleVerifyScan(manualBarcode.trim());
    setManualBarcode('');
  };

  const submitVerifiedSale = async () => {
    const allVerified = verifyItems.every(item => item.confirmed === item.quantity);
    if (!allVerified) {
      alert("Each product's barcode must be scanned/verified to complete the order!");
      return;
    }

    setIsSubmitting(true);
    try {
      if (verificationTargetSaleId) {
        // Complete an existing pending order
        const response = await apiFetch('/api/sales/status', {
          method: 'POST',
          body: JSON.stringify({ id: verificationTargetSaleId, status: 'completed' }),
        });
        if (response.ok) {
          setIsVerifyModalOpen(false);
          setVerificationTargetSaleId(null);
          fetchSales();
        } else {
          const error = await response.json();
          alert(error.error || 'Failed to update order status');
        }
      } else {
        // Complete recording a brand new order
        const response = await apiFetch('/api/sales', {
          method: 'POST',
          body: JSON.stringify({
            customer_name: customerName,
            items: verifyItems.map(item => ({
              product_id: item.product_id,
              quantity: item.quantity,
              unit_price: item.unit_price
            }))
          }),
        });

        if (response.ok) {
          setIsVerifyModalOpen(false);
          setIsNewSaleModalOpen(false);
          setNewSaleItems([]);
          setCustomerName('');
          fetchSales();
        } else {
          const error = await response.json();
          alert(error.error || 'Failed to complete sale');
        }
      }
    } catch (error) {
      console.error('Failed to complete sale:', error);
      alert('Error completing sale');
    } finally {
      setIsSubmitting(false);
    }
  };

  const addItemToSale = (productId) => {
    const product = products.find(p => p.id === productId);
    if (!product) return;

    const expiredQty = product.expired_quantity || 0;
    const totalQty = product.total_quantity || 0;

    if (expiredQty > 0 && totalQty <= 0) {
      alert(`CRITICAL WARNING: The product "${product.name}" has expired! All stock in the inventory is from expired batches (Expired quantity: ${expiredQty}). It CANNOT be sold to customers.`);
      return;
    } else if (expiredQty > 0) {
      alert(`ATTENTION: The product "${product.name}" has some expired stock batches in inventory (${expiredQty} units expired). Only non-expired stock (${totalQty} units) can be sold. Please select/fulfill only non-expired packs.`);
    }

    const existingItem = newSaleItems.find(item => item.product_id === productId);
    if (existingItem) {
      setNewSaleItems(newSaleItems.map(item => 
        item.product_id === productId ? { ...item, quantity: item.quantity + 1 } : item
      ));
    } else {
      setNewSaleItems([...newSaleItems, {
        product_id: product.id,
        product_name: product.name,
        quantity: 1,
        unit_price: product.selling_price || 0,
        max_quantity: product.total_quantity
      }]);
    }
  };

  const updateItemQuantity = (productId, quantity) => {
    const item = newSaleItems.find(i => i.product_id === productId);
    if (!item) return;
    
    const newQty = Math.max(1, Math.min(quantity, item.max_quantity));
    setNewSaleItems(newSaleItems.map(i => 
      i.product_id === productId ? { ...i, quantity: newQty } : i
    ));
  };

  const updateItemPrice = (productId, price) => {
    setNewSaleItems(newSaleItems.map(i => 
      i.product_id === productId ? { ...i, unit_price: Math.max(0, price) } : i
    ));
  };

  const removeItemFromSale = (productId) => {
    setNewSaleItems(newSaleItems.filter(item => item.product_id !== productId));
  };

  const filteredSales = React.useMemo(() => {
    return sales.filter(sale => {
      const matchesSearch = 
        sale.customer_name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        `#SAL-${sale.id}`.toLowerCase().includes(searchQuery.toLowerCase());
      
      if (!matchesSearch) return false;

      const matchesStatus = statusFilter === 'all' || sale.status === statusFilter;
      if (!matchesStatus) return false;

      // Date Range
      if (dateRange.from) {
        const fromDate = new Date(dateRange.from);
        if (new Date(sale.created_at) < fromDate) return false;
      }
      if (dateRange.to) {
        const toDate = new Date(dateRange.to);
        toDate.setHours(23, 59, 59, 999);
        if (new Date(sale.created_at) > toDate) return false;
      }

      // Amount Range
      if (amountRange.min && sale.total_amount < parseFloat(amountRange.min)) return false;
      if (amountRange.max && sale.total_amount > parseFloat(amountRange.max)) return false;
      
      return true;
    });
  }, [sales, searchQuery, statusFilter, dateRange, amountRange]);

  const totalPages = Math.ceil(filteredSales.length / itemsPerPage);

  const paginatedSales = React.useMemo(() => {
    const startIndex = (currentPage - 1) * itemsPerPage;
    return filteredSales.slice(startIndex, startIndex + itemsPerPage);
  }, [filteredSales, currentPage]);

  React.useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, statusFilter, dateRange, amountRange]);

  const stats = {
    totalRevenue: sales.reduce((sum, s) => sum + s.total_amount, 0),
    totalSales: sales.length,
    pendingSales: sales.filter(s => s.status === 'pending').length,
    completedSales: sales.filter(s => s.status === 'completed').length
  };

  const printInvoice = (sale) => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;

    const itemsHtml = sale.items?.map((item) => `
      <tr>
        <td>${item.product_name}</td>
        <td>${item.quantity}</td>
        <td>₦${item.unit_price.toFixed(2)}</td>
        <td>₦${(item.quantity * item.unit_price).toFixed(2)}</td>
      </tr>
    `).join('') || '<tr><td colspan="4">No items recorded</td></tr>';

    printWindow.document.write(`
      <html>
        <head>
          <title>Invoice #${sale.id}</title>
          <style>
            body { font-family: sans-serif; padding: 40px; color: #333; }
            .header { display: flex; justify-content: space-between; border-bottom: 2px solid #eee; padding-bottom: 20px; }
            .details { margin: 40px 0; }
            .table { width: 100%; border-collapse: collapse; }
            .table th, .table td { padding: 12px; border-bottom: 1px solid #eee; text-align: left; }
            .total { text-align: right; margin-top: 40px; font-size: 1.2em; font-weight: bold; }
          </style>
        </head>
        <body>
          <div class="header">
            <div>
              <h1>INVOICE</h1>
              <p>StockMaster Pro Warehouse</p>
            </div>
            <div style="text-align: right">
              <p>Invoice #: ${sale.id}</p>
              <p>Date: ${format(new Date(sale.created_at), 'MMM dd, yyyy')}</p>
            </div>
          </div>
          <div class="details">
            <p><strong>Customer:</strong> ${sale.customer_name || 'N/A'}</p>
            <p><strong>Status:</strong> ${sale.status.toUpperCase()}</p>
          </div>
          <table class="table">
            <thead>
              <tr>
                <th>Product</th>
                <th>Qty</th>
                <th>Unit Price</th>
                <th>Total</th>
              </tr>
            </thead>
            <tbody>
              ${itemsHtml}
            </tbody>
          </table>
          <div class="total">
            Total Amount: ₦${sale.total_amount.toFixed(2)}
          </div>
          <script>window.print();</script>
        </body>
      </html>
    `);
    printWindow.document.close();
  };

  const exportToCSV = () => {
    if (sales.length === 0) return;
    
    const headers = ['Sale ID', 'Customer', 'Amount', 'Date', 'Status', 'Items'];
    const rows = filteredSales.map(sale => {
      const items = sale.items?.map((i) => `${i.product_name} (x${i.quantity})`).join('; ');
      return [
        `#SAL-${sale.id}`,
        sale.customer_name || 'Walk-in Customer',
        sale.total_amount,
        format(new Date(sale.created_at), 'yyyy-MM-dd'),
        sale.status,
        `"${items}"`
      ];
    });

    const csvContent = [
      headers.join(','),
      ...rows.map(r => r.join(','))
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', `sales_report_${format(new Date(), 'yyyy-MM-dd')}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6">
      {/* Stats Overview */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 bg-indigo-50 text-indigo-600 rounded-xl flex items-center justify-center">
              <DollarSign size={24} />
            </div>
            <div>
              <p className="text-sm text-slate-500 font-medium">Total Revenue</p>
              <p className="text-2xl font-bold text-slate-900">₦{stats.totalRevenue.toLocaleString()}</p>
            </div>
          </div>
        </div>
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 bg-emerald-50 text-emerald-600 rounded-xl flex items-center justify-center">
              <ShoppingCart size={24} />
            </div>
            <div>
              <p className="text-sm text-slate-500 font-medium">Total Sales</p>
              <p className="text-2xl font-bold text-slate-900">{stats.totalSales}</p>
            </div>
          </div>
        </div>
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 bg-orange-50 text-orange-600 rounded-xl flex items-center justify-center">
              <Clock size={24} />
            </div>
            <div>
              <p className="text-sm text-slate-500 font-medium">Pending Orders</p>
              <p className="text-2xl font-bold text-slate-900">{stats.pendingSales}</p>
            </div>
          </div>
        </div>
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 bg-blue-50 text-blue-600 rounded-xl flex items-center justify-center">
              <CheckCircle size={24} />
            </div>
            <div>
              <p className="text-sm text-slate-500 font-medium">Completed Sales</p>
              <p className="text-2xl font-bold text-slate-900">{stats.completedSales}</p>
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
          <input
            type="text"
            placeholder="Search customer, ID..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all font-medium text-slate-600"
          />
        </div>
        <div className="flex items-center gap-3">
          <button 
            onClick={() => setIsFilterBarOpen(!isFilterBarOpen)}
            className={cn(
              "flex items-center gap-2 px-4 py-2 border rounded-xl transition-all font-medium",
              isFilterBarOpen ? "bg-indigo-50 border-indigo-200 text-indigo-600" : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
            )}
          >
            <Filter size={18} />
            Filters
            {(dateRange.from || dateRange.to || amountRange.min || amountRange.max || statusFilter !== 'all') && (
              <span className="w-2 h-2 bg-indigo-600 rounded-full"></span>
            )}
          </button>
          <button 
            onClick={exportToCSV}
            className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-200 rounded-xl text-slate-600 hover:bg-slate-50 transition-colors font-medium text-sm"
          >
            <Download size={18} />
            Export CSV
          </button>
          <button 
            onClick={() => setIsNewSaleModalOpen(true)}
            className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 transition-colors font-medium shadow-sm text-sm"
          >
            <Plus size={18} />
            Record New Sale
          </button>
        </div>
      </div>

      {isFilterBarOpen && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm grid grid-cols-1 md:grid-cols-3 gap-6 animate-in slide-in-from-top-2 duration-200">
          <div className="space-y-2">
            <label className="text-sm font-bold text-slate-700">Sale Status</label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500/20 outline-none text-sm"
            >
              <option value="all">All Statuses</option>
              <option value="completed">Completed Only</option>
              <option value="pending">Pending Only</option>
            </select>
          </div>
          <div className="space-y-2">
            <label className="text-sm font-bold text-slate-700">Amount Range (₦)</label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                placeholder="Min"
                value={amountRange.min}
                onChange={(e) => setAmountRange({ ...amountRange, min: e.target.value })}
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500/20 outline-none text-sm"
              />
              <span className="text-slate-400 font-medium">-</span>
              <input
                type="number"
                placeholder="Max"
                value={amountRange.max}
                onChange={(e) => setAmountRange({ ...amountRange, max: e.target.value })}
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500/20 outline-none text-sm"
              />
            </div>
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-sm font-bold text-slate-700">Sale Date Range</label>
              <button 
                onClick={() => {
                  setDateRange({ from: '', to: '' });
                  setAmountRange({ min: '', max: '' });
                  setStatusFilter('all');
                }}
                className="text-[10px] uppercase font-bold text-slate-400 hover:text-red-500"
              >
                Clear All
              </button>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Calendar className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
                <input
                  type="date"
                  value={dateRange.from}
                  onChange={(e) => setDateRange({ ...dateRange, from: e.target.value })}
                  className="w-full pl-8 pr-2 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500/20 outline-none text-[12px]"
                />
              </div>
              <div className="relative flex-1">
                <Calendar className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
                <input
                  type="date"
                  value={dateRange.to}
                  onChange={(e) => setDateRange({ ...dateRange, to: e.target.value })}
                  className="w-full pl-8 pr-2 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500/20 outline-none text-[12px]"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm max-h-[650px] overflow-y-auto relative">
        <table className="w-full text-left border-collapse">
          <thead className="sticky top-0 bg-slate-50 z-10 shadow-[0_1px_0_0_rgba(226,232,240,1)]">
            <tr className="bg-slate-50">
              <th className="w-10 px-6 py-4"></th>
              <th className="px-6 py-4 text-sm font-semibold text-slate-600">Sale ID</th>
              <th className="px-6 py-4 text-sm font-semibold text-slate-600">Customer</th>
              <th className="px-6 py-4 text-sm font-semibold text-slate-600">Amount</th>
              <th className="px-6 py-4 text-sm font-semibold text-slate-600">Date</th>
              <th className="px-6 py-4 text-sm font-semibold text-slate-600">Status</th>
              <th className="px-6 py-4 text-sm font-semibold text-slate-600 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={7} className="px-6 py-12 text-center text-slate-500">Loading sales records...</td></tr>
            ) : filteredSales.length === 0 ? (
              <tr><td colSpan={7} className="px-6 py-12 text-center text-slate-500">No sales found matching your criteria.</td></tr>
            ) : (
              paginatedSales.map((sale, index) => (
                <React.Fragment key={sale.id}>
                  <tr className={cn(
                    "hover:bg-slate-100/50 transition-colors",
                    index % 2 === 1 ? "bg-slate-50/40" : "bg-white",
                    expandedSales.has(sale.id) && "!bg-indigo-50/30"
                  )}>
                    <td className="px-6 py-4">
                      <button 
                        onClick={() => toggleExpand(sale.id)}
                        className="p-1 hover:bg-slate-200 rounded text-slate-400"
                      >
                        {expandedSales.has(sale.id) ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                      </button>
                    </td>
                    <td className="px-6 py-4 font-mono text-sm text-indigo-600 font-bold">#SAL-{sale.id}</td>
                    <td className="px-6 py-4 text-slate-900 font-medium">{sale.customer_name || 'Walk-in Customer'}</td>
                    <td className="px-6 py-4 text-slate-900 font-bold">₦{sale.total_amount.toLocaleString()}</td>
                    <td className="px-6 py-4 text-slate-500 text-sm">{format(new Date(sale.created_at), 'MMM dd, yyyy')}</td>
                    <td className="px-6 py-4">
                      <span className={cn(
                        "px-2 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider flex items-center w-fit gap-1",
                        sale.status === 'completed' ? "bg-green-50 text-green-600" : "bg-orange-50 text-orange-600"
                      )}>
                        {sale.status === 'completed' ? <CheckCircle size={10} /> : <Clock size={10} />}
                        {sale.status}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className="flex items-center justify-end gap-2 text-sm">
                        {sale.status === 'pending' && (
                          <button 
                            onClick={() => {
                              if (user?.role !== 'admin') {
                                alert("Only Administrators can modify or complete existing sales logs.");
                                return;
                              }
                              handleUpdateStatusClick(sale.id, 'completed');
                            }}
                            className={cn(
                              "px-3 py-1.5 text-xs font-bold rounded-lg transition-all",
                              user?.role === 'admin'
                                ? "bg-indigo-600 text-white hover:bg-indigo-700"
                                : "bg-slate-100 text-slate-400 cursor-not-allowed border border-slate-200"
                            )}
                            disabled={user?.role !== 'admin'}
                            title={user?.role === 'admin' ? "Complete Sale" : "Only Admins can complete sales logs"}
                          >
                            Complete
                          </button>
                        )}
                        <button 
                          onClick={() => printInvoice(sale)}
                          className="p-2 hover:bg-slate-100 rounded-lg text-slate-400" 
                          title="Print Invoice"
                        >
                          <Printer size={18} />
                        </button>
                        {user?.role === 'admin' && (
                          <button 
                            onClick={async () => {
                              if (confirm(`Are you absolutely sure you want to permanently delete the sale record #SAL-${sale.id}? This action is IRREVERSIBLE.`)) {
                                try {
                                  const res = await apiFetch(`/api/sales/${sale.id}`, {
                                    method: 'DELETE'
                                  });
                                  if (res.ok) {
                                    alert('Sale record deleted successfully!');
                                    fetchSales();
                                  } else {
                                    const err = await res.json();
                                    alert(err.error || 'Failed to delete sale log.');
                                  }
                                } catch (err) {
                                  console.error('Delete sale error:', err);
                                  alert('Network error deleting sale log.');
                                }
                              }
                            }}
                            className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-all" 
                            title="Delete Sale (Admin Only)"
                          >
                            <Trash2 size={18} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                  {expandedSales.has(sale.id) && (
                    <tr className="bg-slate-50/30">
                      <td colSpan={7} className="px-12 py-4">
                        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
                          <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3">Items in this sale</h4>
                          <table className="w-full text-sm">
                            <thead>
                              <tr className="text-slate-500 border-b border-slate-100">
                                <th className="text-left py-2 font-semibold">Product Name</th>
                                <th className="text-center py-2 font-semibold">Quantity</th>
                                <th className="text-right py-2 font-semibold">Unit Price</th>
                                <th className="text-right py-2 font-semibold">Subtotal</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-50">
                              {sale.items?.map((item) => (
                                <tr key={item.id}>
                                  <td className="py-2 text-slate-700 font-medium">{item.product_name}</td>
                                  <td className="py-2 text-center text-slate-600">{item.quantity}</td>
                                  <td className="py-2 text-right text-slate-600">₦{item.unit_price.toFixed(2)}</td>
                                  <td className="py-2 text-right text-slate-900 font-semibold">₦{(item.quantity * item.unit_price).toFixed(2)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between px-6 py-4 bg-white border border-t-0 border-slate-200 rounded-b-2xl shadow-sm animate-in fade-in duration-200">
          <p className="text-sm text-slate-500">
            Showing <span className="font-medium">{(currentPage - 1) * itemsPerPage + 1}</span> to <span className="font-medium">{Math.min(currentPage * itemsPerPage, filteredSales.length)}</span> of <span className="font-medium">{filteredSales.length}</span> results
          </p>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
              disabled={currentPage === 1}
              className="p-2 border border-slate-200 rounded-lg text-slate-400 hover:bg-slate-50 disabled:opacity-50 transition-colors"
            >
              <ChevronLeft size={18} />
            </button>
            {Array.from({ length: totalPages }, (_, i) => i + 1).map(page => (
              <button
                key={page}
                onClick={() => setCurrentPage(page)}
                className={cn(
                  "w-10 h-10 rounded-lg text-sm font-medium transition-colors",
                  currentPage === page 
                    ? "bg-indigo-600 text-white shadow-md shadow-indigo-100" 
                    : "text-slate-600 hover:bg-slate-50"
                )}
              >
                {page}
              </button>
            ))}
            <button
              onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
              disabled={currentPage === totalPages}
              className="p-2 border border-slate-200 rounded-lg text-slate-400 hover:bg-slate-50 disabled:opacity-50 transition-colors"
            >
              <ChevronRight size={18} />
            </button>
          </div>
        </div>
      )}

      {/* Record New Sale Modal */}
      {isNewSaleModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden animate-in fade-in zoom-in duration-200">
            <div className="p-6 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                <ShoppingCart className="text-indigo-600" size={24} />
                Record New Sale
              </h3>
              <button onClick={() => setIsNewSaleModalOpen(false)} className="p-2 hover:bg-slate-100 rounded-full text-slate-400">
                <X size={20} />
              </button>
            </div>
            
            <form onSubmit={handleNewSaleSubmit} className="flex-1 overflow-y-auto p-6 space-y-6">
              <div className="space-y-2">
                <label className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                  <User size={16} className="text-slate-400" />
                  Customer Name
                </label>
                <input
                  type="text"
                  placeholder="e.g. John Doe (Optional)"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="w-full px-4 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all font-medium text-slate-600"
                />
              </div>

              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <label className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                    <Package size={16} className="text-slate-400" />
                    Sale Items
                  </label>
                  <div className="relative">
                    <select 
                      onChange={(e) => {
                        if (e.target.value) {
                          addItemToSale(Number(e.target.value));
                          e.target.value = '';
                        }
                      }}
                      className="text-xs font-bold text-indigo-600 bg-indigo-50 px-3 py-1.5 rounded-lg border-none focus:ring-0 cursor-pointer hover:bg-indigo-100 transition-colors"
                    >
                      <option value="">+ Add Product</option>
                      {products.filter(p => p.total_quantity > 0 || (p.expired_quantity && p.expired_quantity > 0)).map(p => {
                        const isExpired = (p.total_quantity || 0) <= 0 && (p.expired_quantity || 0) > 0;
                        return (
                          <option key={p.id} value={p.id} disabled={p.total_quantity <= 0}>
                            {p.name} {isExpired ? '(EXPIRED)' : `(${p.total_quantity} in stock)`}
                          </option>
                        );
                      })}
                    </select>
                  </div>
                </div>

                <div className="border border-slate-100 rounded-xl overflow-hidden">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-100">
                      <tr>
                        <th className="text-left px-4 py-2">Product</th>
                        <th className="text-center px-4 py-2 w-24">Qty</th>
                        <th className="text-right px-4 py-2 w-32">Price (₦)</th>
                        <th className="text-right px-4 py-2 w-32">Total</th>
                        <th className="w-10"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50">
                      {newSaleItems.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-4 py-8 text-center text-slate-400 italic">No items added to sale yet.</td>
                        </tr>
                      ) : (
                        newSaleItems.map((item) => (
                          <tr key={item.product_id}>
                            <td className="px-4 py-3 font-medium text-slate-700">{item.product_name}</td>
                            <td className="px-4 py-3">
                              <input
                                type="number"
                                value={item.quantity}
                                onChange={(e) => updateItemQuantity(item.product_id, Number(e.target.value))}
                                className="w-full px-2 py-1 border border-slate-200 rounded text-center focus:outline-none focus:ring-1 focus:ring-indigo-500"
                              />
                            </td>
                            <td className="px-4 py-3">
                              <input
                                type="number"
                                value={item.unit_price}
                                onChange={(e) => updateItemPrice(item.product_id, Number(e.target.value))}
                                className="w-full px-2 py-1 border border-slate-200 rounded text-right focus:outline-none focus:ring-1 focus:ring-indigo-500"
                              />
                            </td>
                            <td className="px-4 py-3 text-right font-bold text-slate-900">
                              ₦{(item.quantity * item.unit_price).toLocaleString()}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <button 
                                type="button"
                                onClick={() => removeItemFromSale(item.product_id)}
                                className="text-slate-300 hover:text-red-500 transition-colors"
                              >
                                <X size={16} />
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                    {newSaleItems.length > 0 && (
                      <tfoot className="bg-slate-50/50 font-bold">
                        <tr>
                          <td colSpan={3} className="px-4 py-3 text-right text-slate-500">Grand Total:</td>
                          <td className="px-4 py-3 text-right text-indigo-600 text-lg">
                            ₦{newSaleItems.reduce((sum, i) => sum + (i.quantity * i.unit_price), 0).toLocaleString()}
                          </td>
                          <td></td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              </div>
            </form>

            <div className="p-6 border-t border-slate-100 bg-slate-50 flex gap-3">
              <button
                type="button"
                onClick={() => setIsNewSaleModalOpen(false)}
                className="flex-1 px-4 py-2.5 bg-white border border-slate-200 text-slate-600 rounded-xl hover:bg-slate-100 transition-colors font-semibold"
              >
                Cancel
              </button>
              <button
                onClick={handleNewSaleSubmit}
                disabled={isSubmitting || newSaleItems.length === 0}
                className="flex-1 px-4 py-2.5 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 transition-colors font-semibold shadow-sm flex items-center justify-center gap-2 "
              >
                {isSubmitting && <Loader2 size={18} className="animate-spin" />}
                Complete Sale
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal */}
      {confirmModal.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm font-sans">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden animate-in fade-in zoom-in duration-200">
            <div className="p-6 text-center">
              <div className="w-12 h-12 bg-orange-50 text-orange-600 rounded-full flex items-center justify-center mx-auto mb-4">
                <AlertCircle size={24} />
              </div>
              <h3 className="text-lg font-bold text-slate-900 mb-2">Confirm Status Update</h3>
              <p className="text-slate-500 text-sm mb-6">
                Are you sure you want to mark sale <span className="font-bold text-slate-700">#SAL-{confirmModal.saleId}</span> as <span className="font-bold text-slate-700">{confirmModal.status}</span>? This action cannot be undone.
              </p>
              <div className="flex gap-3">
                <button
                  onClick={() => setConfirmModal({ ...confirmModal, isOpen: false })}
                  className="flex-1 px-4 py-2.5 bg-slate-100 text-slate-600 rounded-xl hover:bg-slate-200 transition-colors font-semibold text-sm"
                >
                  Cancel
                </button>
                <button
                  onClick={confirmUpdateStatus}
                  disabled={isSubmitting}
                  className="flex-1 px-4 py-2.5 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 transition-colors font-semibold shadow-sm flex items-center justify-center gap-2 text-sm"
                >
                  {isSubmitting && <Loader2 size={18} className="animate-spin" />}
                  Confirm
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* New Sale Submission Confirmation Modal */}
      {isSubmitConfirmOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in duration-200">
            <div className="p-6 text-center animate-in zoom-in duration-150">
              <div className="w-12 h-12 bg-indigo-50 text-indigo-600 rounded-full flex items-center justify-center mx-auto mb-4">
                <ShoppingCart size={24} />
              </div>
              <h3 className="text-lg font-bold text-slate-900 mb-2">Confirm Sale Placement</h3>
              <p className="text-slate-500 text-sm mb-6 leading-relaxed">
                You are about to record a sale for <span className="font-bold text-slate-700">{customerName || 'Walk-in Customer'}</span> totaling <span className="font-bold text-indigo-600">₦{newSaleItems.reduce((sum, i) => sum + (i.quantity * i.unit_price), 0).toLocaleString()}</span>. 
                <br /><br />
                This will deduct stock from the inventory. Do you want to proceed?
              </p>
              <div className="flex gap-3">
                <button
                  onClick={() => setIsSubmitConfirmOpen(false)}
                  className="flex-1 px-4 py-2.5 bg-slate-100 text-slate-600 rounded-xl hover:bg-slate-200 transition-colors font-semibold text-sm"
                >
                  Cancel
                </button>
                <button
                  onClick={submitVerifiedSale}
                  disabled={isSubmitting}
                  className="flex-1 px-4 py-2.5 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 transition-colors font-semibold shadow-sm flex items-center justify-center gap-2 text-sm"
                >
                  {isSubmitting && <Loader2 size={18} className="animate-spin" />}
                  Confirm Sale
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Barcode Verification Modal */}
      {isVerifyModalOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm font-sans">
          {isVerificationScannerOpen && (
            <BarcodeScanner 
              onScan={handleVerifyScan} 
              onClose={() => setIsVerificationScannerOpen(false)} 
            />
          )}
          
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl overflow-hidden animate-in fade-in zoom-in duration-200 flex flex-col max-h-[90vh]">
            <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-indigo-600 text-white shadow-md w-full">
              <div className="flex items-center gap-3">
                <Scan size={24} className="animate-pulse animate-duration-1000" />
                <div>
                  <h3 className="text-lg font-bold">Fulfillment Barcode Verification</h3>
                  <p className="text-white/80 text-[11px] font-medium">Scan each product's barcode to confirm and complete this order.</p>
                </div>
              </div>
              <button 
                onClick={() => setIsVerifyModalOpen(false)} 
                className="p-2 hover:bg-white/20 rounded-lg text-white transition-colors"
              >
                <X size={20} />
              </button>
            </div>

            <div className="p-6 space-y-6 flex-1 overflow-y-auto">
              {/* Scan inputs */}
              <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200/60 space-y-3 shadow-xs">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-700">
                  <span className="w-2.5 h-2.5 bg-indigo-500 rounded-full animate-ping"></span>
                  Scan Active Barcode
                </div>
                
                <form onSubmit={handleManualVerifySubmit} className="flex gap-2">
                  <div className="relative flex-1">
                    <Scan className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                    <input
                      type="text"
                      placeholder="Laser Scan gun or type barcode..."
                      value={manualBarcode}
                      onChange={(e) => setManualBarcode(e.target.value)}
                      className="w-full pl-10 pr-4 py-2 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none transition-all text-sm font-medium text-slate-900"
                      autoFocus
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-slate-900 text-white rounded-xl text-xs font-bold hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    Verify
                  </button>
                </form>

                <div className="flex items-center justify-between gap-4 pt-1">
                  <span className="text-xs text-slate-400 font-medium">Have a hardware scanning gun? Click input & pull trigger.</span>
                  <button 
                    type="button"
                    onClick={() => setIsVerificationScannerOpen(true)}
                    className="flex items-center gap-1.5 text-xs font-bold text-indigo-600 hover:text-indigo-700 bg-indigo-50 hover:bg-indigo-100 px-3 py-1.5 rounded-xl transition-colors shrink-0"
                  >
                    <Camera size={14} />
                    Use Device Camera
                  </button>
                </div>
              </div>

              {verificationError && (
                <div className="p-3.5 bg-rose-50 border border-rose-100 text-rose-600 text-xs font-bold rounded-xl flex items-center gap-2.5 animate-bounce">
                  <AlertTriangle size={16} />
                  <span>{verificationError}</span>
                </div>
              )}

              {/* Items List */}
              <div className="space-y-3">
                <h4 className="text-xs font-bold text-slate-400 uppercase tracking-widest flex items-center justify-between">
                  <span>Order Items Progress</span>
                  <span className="bg-indigo-50 text-indigo-700 font-extrabold px-2 py-0.5 rounded text-[10px] tracking-normal uppercase">
                    {verifyItems.filter(i => i.confirmed === i.quantity).length} / {verifyItems.length} Products Verified
                  </span>
                </h4>

                <div className="space-y-2.5">
                  {verifyItems.map((item, index) => {
                    const isFullyConfirmed = item.confirmed === item.quantity;
                    const isPartiallyConfirmed = item.confirmed > 0 && item.confirmed < item.quantity;
                    const percent = Math.min(100, Math.round((item.confirmed / item.quantity) * 100));
                    
                    return (
                      <div 
                        key={index} 
                        className={cn(
                          "p-4 rounded-2xl border transition-all flex items-center justify-between gap-4",
                          isFullyConfirmed 
                            ? "bg-emerald-50/50 border-emerald-100/80 shadow-xs" 
                            : isPartiallyConfirmed 
                              ? "bg-amber-50/50 border-amber-100/80" 
                              : "bg-slate-50 border-slate-100"
                        )}
                      >
                        <div className="space-y-1 flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <h5 className={cn("text-sm font-bold truncate", isFullyConfirmed ? "text-emerald-900" : "text-slate-800")}>
                              {item.product_name}
                            </h5>
                            <span className="font-mono text-[9px] bg-slate-200/60 dark:bg-slate-800/60 text-slate-500 px-1.5 py-0.5 rounded font-semibold shrink-0">
                              SKU: {item.sku}
                            </span>
                          </div>
                          
                          {/* Progress bar */}
                          <div className="w-full bg-slate-200 dark:bg-slate-800 h-1.5 rounded-full overflow-hidden">
                            <div 
                              className={cn(
                                "h-full rounded-full transition-all duration-300",
                                isFullyConfirmed ? "bg-emerald-500 animate-pulse" : "bg-indigo-500"
                              )}
                              style={{ width: `${percent}%` }}
                            />
                          </div>
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          <div className="text-right">
                            <p className="text-xs font-bold text-slate-400">STATUS</p>
                            <p className={cn("text-sm font-extrabold", isFullyConfirmed ? "text-emerald-600" : "text-indigo-600")}>
                              {item.confirmed} / {item.quantity} scanned
                            </p>
                          </div>
                          <div className={cn(
                            "w-8 h-8 rounded-full flex items-center justify-center",
                            isFullyConfirmed 
                              ? "bg-emerald-100 text-emerald-600 animate-in zoom-in" 
                              : "bg-slate-200/80 text-slate-400"
                          )}>
                            {isFullyConfirmed ? <CheckCircle size={16} /> : <Scan size={14} className="animate-spin" />}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="p-6 border-t border-slate-100 bg-slate-50 flex flex-col gap-3">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setIsVerifyModalOpen(false)}
                  className="flex-1 px-4 py-2.5 bg-white border border-slate-200 text-slate-600 rounded-xl hover:bg-slate-100 transition-colors font-semibold text-sm cursor-pointer shadow-xs"
                >
                  Back to Order
                </button>
                <button
                  onClick={submitVerifiedSale}
                  disabled={isSubmitting || !verifyItems.every(item => item.confirmed === item.quantity)}
                  className={cn(
                    "flex-1 px-4 py-2.5 text-white rounded-xl transition-colors font-semibold text-sm flex items-center justify-center gap-2 shadow-sm cursor-pointer",
                    verifyItems.every(item => item.confirmed === item.quantity)
                      ? "bg-emerald-600 hover:bg-emerald-700 animate-pulse"
                      : "bg-slate-300 text-slate-500 cursor-not-allowed"
                  )}
                >
                  {isSubmitting && <Loader2 size={18} className="animate-spin" />}
                  Fulfill & Complete Order
                </button>
              </div>

              {/* Developer / Administrative bypass */}
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={() => {
                    setVerifyItems(prev => prev.map(item => ({ ...item, confirmed: item.quantity })));
                  }}
                  className="text-[10px] text-slate-400 hover:text-indigo-600 font-semibold underline transition-colors"
                >
                  Admin Bypass: Verify All Items
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
