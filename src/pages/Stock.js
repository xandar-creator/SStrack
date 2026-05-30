import React from 'react';
import { Search, Plus, Filter, Calendar, X, Loader2, History, Edit, ChevronUp, ChevronDown, Scan, ChevronLeft, ChevronRight, AlertTriangle, XCircle, Trash2, QrCode, Printer, ArrowUpDown } from 'lucide-react';
import { cn } from '../lib/utils';
import { format } from 'date-fns';
import { apiFetch } from '../lib/api';
import { motion, AnimatePresence } from 'motion/react';
import BarcodeScanner from '../components/BarcodeScanner';
import QRCode from 'qrcode';
import JsBarcode from 'jsbarcode';

import { useAuth } from '../contexts/AuthContext';

// A real-time reactive cell for displaying stock values with subtle increase/decrease highlight animations
function StockQuantityCell({ quantity, minStock }) {
  const [flash, setFlash] = React.useState(null); // 'increase' | 'decrease' | null
  const prevQuantityRef = React.useRef(quantity);

  React.useEffect(() => {
    const prev = prevQuantityRef.current;
    if (prev !== undefined && prev !== quantity) {
      if (quantity > prev) {
        setFlash('increase');
      } else if (quantity < prev) {
        setFlash('decrease');
      }
      
      const timer = setTimeout(() => {
        setFlash(null);
      }, 1500); // Highlight lasts for 1.5 seconds for optimal visibility
      
      prevQuantityRef.current = quantity;
      return () => clearTimeout(timer);
    } else {
      prevQuantityRef.current = quantity;
    }
  }, [quantity]);

  const isLowStock = quantity < minStock;

  return (
    <div className="flex items-center gap-2">
      <span className={cn(
        "font-bold px-2 py-0.5 rounded-md transition-all duration-300 transform inline-block",
        flash === 'increase' && "bg-emerald-100 text-emerald-800 scale-110 shadow-sm ring-2 ring-emerald-300 dark:bg-emerald-950 dark:text-emerald-300",
        flash === 'decrease' && "bg-rose-100 text-rose-800 scale-110 shadow-sm ring-2 ring-rose-300 dark:bg-rose-950 dark:text-rose-300",
        !flash && isLowStock && "text-red-600 bg-red-50/55 dark:bg-red-950/20 px-1 py-0.5 rounded",
        !flash && !isLowStock && "text-slate-900 dark:text-slate-100"
      )}>
        {quantity}
      </span>
      <span className="text-slate-400 text-xs font-semibold">/ {minStock} min</span>
    </div>
  );
}

export default function Stock() {
  const { user } = useAuth();
  const [batches, setBatches] = React.useState([]);
  const [products, setProducts] = React.useState([]);
  const [categories, setCategories] = React.useState([]);
  const [loading, setLoading] = React.useState(true);
  const [isModalOpen, setIsModalOpen] = React.useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = React.useState(false);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [editingProduct, setEditingProduct] = React.useState(null);
  const [isScannerOpen, setIsScannerOpen] = React.useState(false);
  const [modalBarcode, setModalBarcode] = React.useState('');

  const [selectedCategory, setSelectedCategory] = React.useState('');
  const [formData, setFormData] = React.useState({
    product_id: '',
    quantity: '',
    purchase_price: '',
    expiry_date: '',
    is_new_category: false,
    new_category_name: '',
    is_new_product: false,
    new_product_name: '',
    selling_price: '',
    sku: ''
  });

  const [searchQuery, setSearchQuery] = React.useState('');
  const [selectedFilter, setSelectedFilter] = React.useState('all');
  const [dateRange, setDateRange] = React.useState({ from: '', to: '' });
  const [stockLevelFilter, setStockLevelFilter] = React.useState('all');
  const [isFilterBarOpen, setIsFilterBarOpen] = React.useState(false);

  const [sortConfig, setSortConfig] = React.useState({
    field: 'expiry_date',
    order: 'asc'
  });

  const [currentPage, setCurrentPage] = React.useState(1);
  const itemsPerPage = 50;

  // Printable label state variables
  const [selectedLabelBatch, setSelectedLabelBatch] = React.useState(null);
  const [isLabelModalOpen, setIsLabelModalOpen] = React.useState(false);
  const [labelType, setLabelType] = React.useState('barcode'); // 'barcode' or 'qrcode'
  const [paperSize, setPaperSize] = React.useState('label_2x1'); // 'label_2x1' or 'a4_grid'
  const [gridCopies, setGridCopies] = React.useState(24);
  const [includeDetails, setIncludeDetails] = React.useState({
    price: true,
    expiry: true,
    batchId: true
  });

  const qrCanvasRef = React.useRef(null);
  const barcodeSvgRef = React.useRef(null);

  React.useEffect(() => {
    if (isLabelModalOpen && selectedLabelBatch) {
      const sku = selectedLabelBatch.product_sku || `PROD-${selectedLabelBatch.product_id}`;
      
      if (labelType === 'qrcode' && qrCanvasRef.current) {
        QRCode.toCanvas(
          qrCanvasRef.current,
          sku,
          {
            width: 140,
            margin: 1,
            color: {
              dark: '#0f172a',
              light: '#ffffff'
            }
          },
          (err) => {
            if (err) console.error('QR Code render error:', err);
          }
        );
      } else if (labelType === 'barcode' && barcodeSvgRef.current) {
        try {
          // Clear any previous barcode output inside SVG
          barcodeSvgRef.current.innerHTML = '';
          JsBarcode(barcodeSvgRef.current, sku, {
            format: 'CODE128',
            width: 2,
            height: 60,
            displayValue: true,
            fontSize: 12,
            font: 'monospace',
            lineColor: '#0f172a',
            margin: 10
          });
        } catch (err) {
          console.error('Barcode render error:', err);
        }
      }
    }
  }, [isLabelModalOpen, selectedLabelBatch, labelType, paperSize]);

  const handlePrintLabel = () => {
    if (!selectedLabelBatch) return;

    const sku = selectedLabelBatch.product_sku || `PROD-${selectedLabelBatch.product_id}`;
    const isA4 = paperSize === 'a4_grid';
    
    let qrUrl = '';
    if (labelType === 'qrcode' && qrCanvasRef.current) {
      qrUrl = qrCanvasRef.current.toDataURL();
    }

    const qrSize = isA4 ? '110px' : '75px';
    const barcodeHeight = isA4 ? '50px' : '35px';

    const getVisualHtml = () => {
      if (labelType === 'qrcode' && qrUrl) {
        return `<img src="${qrUrl}" style="width:${qrSize};height:${qrSize};margin:6px auto;display:block;" />`;
      } else if (labelType === 'barcode' && barcodeSvgRef.current) {
        const svgClone = barcodeSvgRef.current.cloneNode(true);
        svgClone.style.maxWidth = '100%';
        svgClone.style.height = barcodeHeight;
        return `<div style="display:flex;justify-content:center;margin:4px 0;width:100%;overflow:hidden;">${svgClone.outerHTML}</div>`;
      }
      return '';
    };

    const getPriceHtml = () => includeDetails.price 
      ? `<div class="price" style="font-size:${isA4 ? '16px' : '11px'};font-weight:800;color:#4f46e5;margin-top:2px;">₦${selectedLabelBatch.selling_price.toLocaleString()}</div>`
      : '';

    const getExpiryHtml = () => includeDetails.expiry && selectedLabelBatch.expiry_date
      ? `<div class="expiry" style="font-size:${isA4 ? '11px' : '8px'};color:#475569;margin-top:1px;font-weight:500;">EXP: ${format(new Date(selectedLabelBatch.expiry_date), 'MMM dd, yyyy')}</div>`
      : '';

    const getBatchHtml = () => includeDetails.batchId
      ? `<div class="batch" style="font-size:${isA4 ? '9px' : '7px'};color:#64748b;font-family:monospace;margin-top:1px;">ID: #${selectedLabelBatch.id}</div>`
      : '';

    const singleLabelCardHtml = `
      <div class="label-card">
        <div class="title">${selectedLabelBatch.product_name}</div>
        <div class="sku">SKU: ${sku}</div>
        ${getVisualHtml()}
        <div class="details">
          ${getPriceHtml()}
          ${getExpiryHtml()}
          ${getBatchHtml()}
        </div>
      </div>
    `;

    let bodyHtml = '';
    if (isA4) {
      const gridItems = Array.from({ length: gridCopies }).map(() => singleLabelCardHtml).join('');
      bodyHtml = `<div class="a4-grid-container">${gridItems}</div>`;
    } else {
      bodyHtml = singleLabelCardHtml;
    }

    const styleHtml = isA4 ? `
      @page {
        size: A4 portrait;
        margin: 12mm 10mm 12mm 10mm;
      }
      body {
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        margin: 0;
        padding: 0;
        background: #fff;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
      .a4-grid-container {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 6mm 5mm;
        justify-content: center;
      }
      .label-card {
        border: 1px dashed #cbd5e1;
        padding: 5mm 4mm;
        border-radius: 6px;
        box-sizing: border-box;
        text-align: center;
        background-color: #ffffff;
        page-break-inside: avoid;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        align-items: center;
        height: 46mm;
        width: 100%;
        overflow: hidden;
      }
      .title {
        font-size: 11px;
        font-weight: 800;
        color: #0f172a;
        margin-bottom: 2px;
        text-transform: uppercase;
        max-width: 100%;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .sku {
        font-size: 8px;
        color: #64748b;
        font-family: monospace;
        letter-spacing: 0.05em;
        margin-bottom: 2px;
      }
      .details {
        width: 100%;
        border-top: 1px solid #f1f5f9;
        padding-top: 4px;
        margin-top: auto;
      }
    ` : `
      @page {
        size: 2in 1in;
        margin: 0;
      }
      body {
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        margin: 0;
        padding: 4px;
        background: #fff;
        height: 1in;
        width: 2in;
        display: flex;
        align-items: center;
        justify-content: center;
        box-sizing: border-box;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
      .label-card {
        width: 100%;
        height: 100%;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        align-items: center;
        text-align: center;
        box-sizing: border-box;
        overflow: hidden;
      }
      .title {
        font-size: 8px;
        font-weight: 800;
        color: #0f172a;
        margin-bottom: 1px;
        text-transform: uppercase;
        width: 100%;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        line-height: 1;
      }
      .sku {
        font-size: 7px;
        color: #475569;
        font-family: monospace;
        letter-spacing: 0.02em;
        margin-bottom: 1px;
        line-height: 1;
      }
      .details {
        width: 100%;
        border-top: 1.5px solid #f8fafc;
        padding-top: 1px;
        display: flex;
        justify-content: space-around;
        align-items: center;
        margin-top: auto;
        line-height: 1;
      }
    `;

    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      alert('Please allow popups to print labels.');
      return;
    }

    printWindow.document.write(`
      <html>
        <head>
          <title>Print Label - ${selectedLabelBatch.product_name}</title>
          <style>
            ${styleHtml}
          </style>
        </head>
        <body>
          ${bodyHtml}
          <script>
            window.onload = function() {
              window.print();
              setTimeout(function() { window.close(); }, 500);
            };
          </script>
        </body>
      </html>
    `);
    printWindow.document.close();
  };

  const fetchData = async () => {
    setLoading(true);
    const [batchesRes, productsRes, categoriesRes] = await Promise.all([
      apiFetch('/api/batches'),
      apiFetch('/api/inventory'),
      apiFetch('/api/categories')
    ]);
    const batchesData = await batchesRes.json();
    const productsData = await productsRes.json();
    const categoriesData = await categoriesRes.json();
    setBatches(batchesData);
    setProducts(productsData);
    setCategories(categoriesData);
    setLoading(false);
  };

  React.useEffect(() => {
    fetchData();
  }, []);

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      const isStaffModel = user?.role !== 'admin';
      
      const updateData = {
        id: editingProduct.id,
        name: editingProduct.name,
        category_id: parseInt(editingProduct.category_id),
        min_stock_level: parseInt(editingProduct.min_stock_level),
        sku: editingProduct.sku,
        description: editingProduct.description,
        selling_price: parseFloat(editingProduct.selling_price)
      };

      if (isStaffModel) {
        const response = await apiFetch('/api/staff/approvals/request', {
          method: 'POST',
          body: JSON.stringify({
            type: 'product_update',
            data: updateData,
            requester_id: user?.id || 2
          }),
        });
        if (response.ok) {
          setIsEditModalOpen(false);
          setEditingProduct(null);
          alert('Product update request submitted for approval!');
          fetchData();
        }
      } else {
        const [productRes, batchRes] = await Promise.all([
          apiFetch(`/api/products/${editingProduct.id}`, {
            method: 'PUT',
            body: JSON.stringify(updateData),
          }),
          editingProduct.batch_id ? apiFetch(`/api/batches/${editingProduct.batch_id}`, {
            method: 'PUT',
            body: JSON.stringify({
              expiry_date: editingProduct.expiry_date || null,
              purchase_price: editingProduct.purchase_price,
              quantity: editingProduct.quantity
            }),
          }) : Promise.resolve({ ok: true })
        ]);

        if (productRes.ok && batchRes.ok) {
          setIsEditModalOpen(false);
          setEditingProduct(null);
          fetchData();
        }
      }
    } catch (error) {
      console.error('Failed to update record:', error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      const isStaffModel = user?.role !== 'admin';
      const url = isStaffModel ? '/api/staff/approvals/request' : '/api/stock/incoming';
      
      const payloadData = {
        ...formData,
        product_id: formData.is_new_product ? '' : parseInt(formData.product_id),
        quantity: parseInt(formData.quantity),
        purchase_price: parseFloat(formData.purchase_price),
        sku: formData.is_new_product ? (formData.sku || modalBarcode || '') : undefined,
        selling_price: formData.is_new_product ? parseFloat(formData.selling_price) : undefined,
        category_id: formData.is_new_category ? '' : (selectedCategory ? parseInt(selectedCategory) : '')
      };

      const body = isStaffModel ? {
        type: 'stock_intake',
        data: payloadData
      } : payloadData;

      const response = await apiFetch(url, {
        method: 'POST',
        body: JSON.stringify(body),
      });

      if (response.ok) {
        setIsModalOpen(false);
        setModalBarcode('');
        setFormData({
          product_id: '',
          quantity: '',
          purchase_price: '',
          expiry_date: '',
          is_new_category: false,
          new_category_name: '',
          is_new_product: false,
          new_product_name: '',
          selling_price: '',
          sku: ''
        });
        setSelectedCategory('');
        alert(isStaffModel ? 'Approval request submitted!' : 'Stock added successfully!');
        fetchData();
      }
    } catch (error) {
      console.error('Failed to add stock:', error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleScan = (decodedText) => {
    setModalBarcode(decodedText);
    const product = products.find(p => p.sku === decodedText);
    if (product) {
      setFormData(prev => ({
        ...prev,
        product_id: product.id.toString(),
        is_new_product: false,
        is_new_category: false,
        selling_price: product.selling_price !== undefined && product.selling_price !== null ? product.selling_price.toString() : ''
      }));
      setSelectedCategory(product.category_id.toString());
      setIsScannerOpen(false);
    } else {
      setFormData(prev => ({
        ...prev,
        product_id: 'new',
        is_new_product: true,
        sku: decodedText,
        selling_price: ''
      }));
      setIsScannerOpen(false);
    }
  };

  const handleSort = (field) => {
    setSortConfig(prev => ({
      field,
      order: prev.field === field && prev.order === 'asc' ? 'desc' : 'asc'
    }));
  };

  const filteredAndSortedBatches = React.useMemo(() => {
    return batches
      .filter(batch => {
        const matchesSearch = batch.product_name.toLowerCase().includes(searchQuery.toLowerCase()) || 
                             batch.product_sku?.toLowerCase().includes(searchQuery.toLowerCase()) ||
                             batch.id.toString().includes(searchQuery);
        
        if (!matchesSearch) return false;

        // Status Filter
        if (selectedFilter !== 'all') {
          const now = new Date();
          const expiryDate = batch.expiry_date ? new Date(batch.expiry_date) : null;
          const isExpired = expiryDate && expiryDate < now;
          const diffDays = expiryDate ? Math.ceil((expiryDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)) : null;

          if (selectedFilter === 'expired' && !isExpired) return false;
          if (selectedFilter === 'expiring' && !(diffDays !== null && diffDays <= 7 && !isExpired)) return false;
          if (selectedFilter === 'stable' && !(!isExpired && (diffDays === null || diffDays > 7))) return false;
        }

        // Date Received Range
        if (dateRange.from) {
          const fromDate = new Date(dateRange.from);
          if (new Date(batch.received_at) < fromDate) return false;
        }
        if (dateRange.to) {
          const toDate = new Date(dateRange.to);
          toDate.setHours(23, 59, 59, 999);
          if (new Date(batch.received_at) > toDate) return false;
        }

        // Stock Level Filter
        if (stockLevelFilter !== 'all') {
          const totalStock = batch.total_product_quantity;
          const minStock = batch.min_stock_level;
          if (stockLevelFilter === 'low' && totalStock >= minStock) return false;
          if (stockLevelFilter === 'out' && totalStock > 0) return false;
          if (stockLevelFilter === 'ample' && totalStock <= minStock) return false;
        }
        
        return true;
      })
      .sort((a, b) => {
        const field = sortConfig.field;
        const order = sortConfig.order === 'asc' ? 1 : -1;

        let valA = a[field];
        let valB = b[field];

        // Handle nulls for dates
        if (field === 'expiry_date') {
          if (!valA && !valB) return 0;
          if (!valA) return 1; // Non-perishable at the end
          if (!valB) return -1;
        }

        if (valA < valB) return -1 * order;
        if (valA > valB) return 1 * order;
        return 0;
      });
  }, [batches, searchQuery, selectedFilter, sortConfig, dateRange, stockLevelFilter]);

  const totalPages = Math.ceil(filteredAndSortedBatches.length / itemsPerPage);

  const paginatedBatches = React.useMemo(() => {
    const startIndex = (currentPage - 1) * itemsPerPage;
    return filteredAndSortedBatches.slice(startIndex, startIndex + itemsPerPage);
  }, [filteredAndSortedBatches, currentPage]);

  React.useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, selectedFilter, dateRange, stockLevelFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
          <input
            type="text"
            placeholder="Search batches, products..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all font-medium text-slate-600"
          />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button 
            onClick={() => setIsFilterBarOpen(!isFilterBarOpen)}
            className={cn(
              "flex items-center gap-2 px-4 py-2 border rounded-xl transition-all font-medium",
              isFilterBarOpen ? "bg-indigo-50 border-indigo-200 text-indigo-600" : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
            )}
          >
            <Filter size={18} />
            Filters
            {(dateRange.from || dateRange.to || stockLevelFilter !== 'all') && (
              <span className="w-2 h-2 bg-indigo-600 rounded-full"></span>
            )}
          </button>
          <div className="flex items-center gap-2 px-3 py-2 bg-white border border-slate-200 rounded-xl">
            <History size={16} className="text-slate-400" />
            <select
              value={selectedFilter}
              onChange={(e) => setSelectedFilter(e.target.value)}
              className="bg-transparent text-slate-600 hover:bg-slate-50 transition-colors font-medium outline-none text-sm cursor-pointer"
            >
              <option value="all">Product Health: All</option>
              <option value="expired">Expired</option>
              <option value="expiring">Expiring Soon (7d)</option>
              <option value="stable">Stable Stock</option>
            </select>
          </div>
          <div className="flex items-center gap-2 px-3 py-2 bg-white border border-slate-200 rounded-xl">
            <History size={16} className="text-slate-400" />
            <select
              value={`${sortConfig.field}-${sortConfig.order}`}
              onChange={(e) => {
                const [field, order] = e.target.value.split('-');
                setSortConfig({ field, order });
              }}
              className="bg-transparent text-slate-600 hover:bg-slate-50 transition-colors font-medium outline-none text-sm cursor-pointer"
            >
              <option value="expiry_date-asc">Expiry: Soonest First</option>
              <option value="expiry_date-desc">Expiry: Latest First</option>
              <option value="product_name-asc">Name: A-Z</option>
              <option value="product_name-desc">Name: Z-A</option>
              <option value="total_product_quantity-asc">Stock: Low to High</option>
              <option value="total_product_quantity-desc">Stock: High to Low</option>
            </select>
          </div>
          <button 
            onClick={() => {
              setModalBarcode('');
              setFormData({
                product_id: '',
                quantity: '',
                purchase_price: '',
                expiry_date: '',
                is_new_category: false,
                new_category_name: '',
                is_new_product: false,
                new_product_name: '',
                selling_price: '',
                sku: ''
              });
              setSelectedCategory('');
              setIsModalOpen(true);
            }}
            className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 transition-colors font-medium shadow-sm"
          >
            <Plus size={18} />
            New Arrival
          </button>
        </div>
      </div>

      {isFilterBarOpen && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm grid grid-cols-1 md:grid-cols-3 gap-6 animate-in slide-in-from-top-2 duration-200">
          <div className="space-y-2">
            <label className="text-sm font-bold text-slate-700">Stock Levels</label>
            <select
              value={stockLevelFilter}
              onChange={(e) => setStockLevelFilter(e.target.value)}
              className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500/20 outline-none text-sm"
            >
              <option value="all">All Levels</option>
              <option value="low">Low Stock (Below Min)</option>
              <option value="out">Out of Stock</option>
              <option value="ample">Ample Stock (Above Min)</option>
            </select>
          </div>
          <div className="space-y-2 md:col-span-2">
            <label className="text-sm font-bold text-slate-700">Date Received Range</label>
            <div className="flex items-center gap-3">
              <div className="relative flex-1">
                <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                <input
                  type="date"
                  value={dateRange.from}
                  onChange={(e) => setDateRange({ ...dateRange, from: e.target.value })}
                  className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500/20 outline-none text-sm"
                />
              </div>
              <span className="text-slate-400 font-medium">to</span>
              <div className="relative flex-1">
                <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                <input
                  type="date"
                  value={dateRange.to}
                  onChange={(e) => setDateRange({ ...dateRange, to: e.target.value })}
                  className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500/20 outline-none text-sm"
                />
              </div>
              <button 
                onClick={() => {
                  setDateRange({ from: '', to: '' });
                  setStockLevelFilter('all');
                }}
                className="p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-all"
                title="Clear Filters"
              >
                <X size={20} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
          {isScannerOpen && (
            <BarcodeScanner 
              onScan={handleScan} 
              onClose={() => setIsScannerOpen(false)} 
            />
          )}
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in duration-200">
            <div className="p-6 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-xl font-bold text-slate-900">Add Newly Arrived Stock</h2>
              <button onClick={() => setIsModalOpen(false)} className="p-2 hover:bg-slate-100 rounded-lg text-slate-400">
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-5">
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">Barcode / SKU</label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Scan className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                    <input
                      type="text"
                      placeholder="Enter barcode..."
                      value={modalBarcode}
                      className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none transition-all text-sm font-medium text-slate-900"
                      onChange={(e) => {
                        setModalBarcode(e.target.value);
                        const product = products.find(p => p.sku === e.target.value);
                        if (product) {
                          setFormData({ 
                            ...formData, 
                            product_id: product.id.toString(),
                            selling_price: product.selling_price !== undefined && product.selling_price !== null ? product.selling_price.toString() : ''
                          });
                          setSelectedCategory(product.category_id.toString());
                        }
                      }}
                    />
                  </div>
                  <button 
                    type="button"
                    onClick={() => setIsScannerOpen(true)}
                    className="px-4 bg-indigo-50 text-indigo-600 rounded-xl hover:bg-indigo-100 transition-colors flex items-center gap-2 border border-indigo-100 whitespace-nowrap font-semibold text-sm"
                  >
                    <Scan size={18} />
                    Scan
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1.5">Category</label>
                  <select
                    value={selectedCategory}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSelectedCategory(val);
                      if (val === 'new') {
                        setFormData(prev => ({
                          ...prev,
                          product_id: 'new',
                          is_new_category: true,
                          is_new_product: true
                        }));
                      } else {
                        setFormData(prev => ({
                          ...prev,
                          product_id: '',
                          is_new_category: false,
                          is_new_product: false,
                          new_category_name: '',
                          new_product_name: '',
                          selling_price: ''
                        }));
                      }
                    }}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none transition-all text-sm cursor-pointer text-slate-600 font-semibold"
                  >
                    <option value="">All Categories</option>
                    <option value="new" className="text-indigo-600 font-bold">➕ [Add New Category]</option>
                    {categories.map(cat => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1.5">Product Name</label>
                  {formData.is_new_product ? (
                    <div className="p-2.5 bg-indigo-50 text-indigo-650 border border-indigo-150 rounded-xl text-xs font-bold flex items-center justify-between h-[42px] leading-snug">
                      <span>Adding New Product...</span>
                      {selectedCategory !== 'new' && (
                        <button
                          type="button"
                          onClick={() => {
                            setFormData(prev => ({
                              ...prev,
                              product_id: '',
                              is_new_product: false,
                              new_product_name: '',
                              selling_price: ''
                            }));
                          }}
                          className="text-xs text-indigo-600 hover:underline font-bold"
                        >
                          Select Existing
                        </button>
                      )}
                    </div>
                  ) : (
                    <select
                      required
                      value={formData.product_id}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === 'new') {
                          setFormData(prev => ({
                            ...prev,
                            product_id: val,
                            is_new_product: true,
                            selling_price: ''
                          }));
                        } else {
                          const existingProd = products.find(p => p.id.toString() === val);
                          setFormData(prev => ({
                            ...prev,
                            product_id: val,
                            is_new_product: false,
                            selling_price: existingProd && existingProd.selling_price !== undefined && existingProd.selling_price !== null ? existingProd.selling_price.toString() : ''
                          }));
                        }
                      }}
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none transition-all text-sm cursor-pointer text-slate-600 font-semibold"
                    >
                      <option value="">Select product...</option>
                      <option value="new" className="text-indigo-600 font-bold">➕ [Add New Product]</option>
                      {products
                        .filter(p => !selectedCategory || p.category_id === parseInt(selectedCategory))
                        .map(item => (
                          <option key={item.id} value={item.id}>{item.name}</option>
                        ))}
                    </select>
                  )}
                </div>
              </div>

              {/* Conditional Input Fields for Creating New Category/Product */}
              {(formData.is_new_category || formData.is_new_product) && (
                <div className="bg-slate-50 p-4 rounded-xl border border-dashed border-slate-200 space-y-3.5 animate-in slide-in-from-top-2 duration-200">
                  <p className="text-xs font-extrabold text-indigo-600 uppercase tracking-widest leading-none">New Record Creation Details</p>
                  
                  {formData.is_new_category && (
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">New Category Name</label>
                      <input
                        type="text"
                        required
                        placeholder="e.g. Beverages, Cosmetics, Electronics..."
                        value={formData.new_category_name}
                        onChange={(e) => setFormData(p => ({ ...p, new_category_name: e.target.value }))}
                        className="w-full p-2.5 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none text-sm font-semibold text-slate-800"
                      />
                    </div>
                  )}

                  {formData.is_new_product && (
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">New Product Name</label>
                      <input
                        type="text"
                        required
                        placeholder="e.g., Coca Cola 500ml"
                        value={formData.new_product_name}
                        onChange={(e) => setFormData(p => ({ ...p, new_product_name: e.target.value }))}
                        className="w-full p-2.5 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none text-sm font-semibold text-slate-800"
                      />
                    </div>
                  )}

                  {formData.is_new_product && (
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Custom Barcode/SKU (Optional)</label>
                      <input
                        type="text"
                        placeholder="e.g., 61511223344"
                        value={formData.sku || modalBarcode}
                        onChange={(e) => {
                          const val = e.target.value;
                          setFormData(p => ({ ...p, sku: val }));
                          setModalBarcode(val);
                        }}
                        className="w-full p-2.5 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none text-sm font-mono text-slate-800"
                      />
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1.5">Quantity</label>
                  <div className="relative">
                    <input
                      type="number"
                      required
                      min="1"
                      value={formData.quantity}
                      onChange={(e) => setFormData({ ...formData, quantity: e.target.value })}
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none transition-all text-sm text-slate-600 font-medium"
                      placeholder="0"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs">units</span>
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1.5">Cost Price (₦)</label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-sm">₦</span>
                    <input
                      type="number"
                      step="0.01"
                      required
                      min="0"
                      value={formData.purchase_price}
                      onChange={(e) => setFormData({ ...formData, purchase_price: e.target.value })}
                      className="w-full pl-7 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none transition-all text-sm text-slate-600 font-medium"
                      placeholder="0.00"
                    />
                  </div>
                </div>
              </div>

              {formData.product_id && (
                <div className="animate-in fade-in slide-in-from-top-1 duration-200">
                  <div className="flex justify-between items-center mb-1.5">
                    <label className="block text-sm font-semibold text-slate-700">Selling Price (₦)</label>
                    {!formData.is_new_product && formData.product_id !== 'new' && (
                      <span className="text-[10px] bg-indigo-50 border border-indigo-100/50 text-indigo-600 px-2 py-0.5 rounded-lg font-bold">
                        Database Price: ₦{parseFloat(products.find(p => p.id.toString() === formData.product_id)?.selling_price || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </span>
                    )}
                  </div>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-sm">₦</span>
                    <input
                      type="number"
                      step="0.01"
                      required
                      min="0"
                      value={formData.selling_price}
                      onChange={(e) => setFormData({ ...formData, selling_price: e.target.value })}
                      className="w-full pl-7 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none transition-all text-sm text-slate-600 font-medium"
                      placeholder="0.00"
                    />
                  </div>
                  {!formData.is_new_product && (
                    <p className="mt-1 text-[10px] text-slate-400 leading-normal">
                      Note: Changing this selling price will update the selling price record in the product catalog.
                    </p>
                  )}
                </div>
              )}

              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">Expiry Date</label>
                <div className="relative">
                  <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                  <input
                    type="date"
                    value={formData.expiry_date}
                    onChange={(e) => setFormData({ ...formData, expiry_date: e.target.value })}
                    className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none transition-all text-sm text-slate-600 font-medium"
                  />
                </div>
                <p className="mt-1.5 text-[10px] text-slate-400 italic">Leave blank for non-perishable items</p>
              </div>

              <div className="pt-2 flex gap-3">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="flex-1 py-3 bg-slate-100 text-slate-600 rounded-xl font-bold hover:bg-slate-200 transition-colors text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex-1 py-3 bg-indigo-600 text-white rounded-xl font-bold hover:bg-indigo-700 disabled:opacity-50 flex items-center justify-center gap-2 shadow-lg shadow-indigo-200 text-sm"
                >
                  {isSubmitting && <Loader2 size={18} className="animate-spin" />}
                  Register Stock
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Product Modal */}
      {isEditModalOpen && editingProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in duration-200">
            <div className="p-6 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-xl font-bold text-slate-900">Edit Product</h2>
              <button onClick={() => setIsEditModalOpen(false)} className="p-2 hover:bg-slate-100 rounded-lg text-slate-400">
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleEditSubmit} className="p-6 space-y-5">
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">Product Name</label>
                <input
                  type="text"
                  required
                  value={editingProduct.name}
                  onChange={(e) => setEditingProduct({ ...editingProduct, name: e.target.value })}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none transition-all text-sm font-medium text-slate-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1.5">Category</label>
                  <select
                    value={editingProduct.category_id}
                    onChange={(e) => setEditingProduct({ ...editingProduct, category_id: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none transition-all text-sm cursor-pointer text-slate-600"
                  >
                    {categories.map(cat => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1.5">Min Stock Level</label>
                  <input
                    type="number"
                    required
                    min="0"
                    value={editingProduct.min_stock_level}
                    onChange={(e) => setEditingProduct({ ...editingProduct, min_stock_level: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none transition-all text-sm font-medium text-slate-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1.5">SKU</label>
                  <input
                    type="text"
                    required
                    value={editingProduct.sku}
                    onChange={(e) => setEditingProduct({ ...editingProduct, sku: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none transition-all text-sm font-medium text-slate-600"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1.5">Selling Price (₦)</label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-sm">₦</span>
                    <input
                      type="number"
                      step="0.01"
                      required
                      min="0"
                      value={editingProduct.selling_price}
                      onChange={(e) => setEditingProduct({ ...editingProduct, selling_price: e.target.value })}
                      className="w-full pl-7 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none transition-all text-sm font-medium text-slate-600"
                      placeholder="0.00"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">Batch Expiry Date</label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                    <input
                      type="date"
                      value={editingProduct.expiry_date}
                      onChange={(e) => setEditingProduct({ ...editingProduct, expiry_date: e.target.value })}
                      className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none transition-all text-sm text-slate-600 font-medium"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingProduct({ ...editingProduct, expiry_date: '' })}
                    className="px-4 bg-slate-100 text-slate-600 rounded-xl hover:bg-slate-200 transition-colors flex items-center gap-2 border border-slate-200 font-semibold text-sm"
                    title="Mark as non-perishable"
                  >
                    <X size={16} />
                    Clear
                  </button>
                </div>
                <p className="mt-1.5 text-[10px] text-slate-400 italic">Clear date to mark as non-perishable</p>
              </div>

              <div className="pt-2 flex gap-3">
                {user?.role === 'admin' && (
                  <button
                    type="button"
                    onClick={async () => {
                      if (confirm(`Are you absolutely sure you want to permanently delete the entire product "${editingProduct.name}" and ALL its stock batches? This action is IRREVERSIBLE.`)) {
                        setIsSubmitting(true);
                        try {
                          const res = await apiFetch(`/api/products/${editingProduct.id}`, {
                            method: 'DELETE'
                          });
                          if (res.ok) {
                            alert('Product and all related stock batches deleted successfully.');
                            setIsEditModalOpen(false);
                            setEditingProduct(null);
                            fetchData();
                          } else {
                            const err = await res.json();
                            alert(err.error || 'Failed to delete product.');
                          }
                        } catch (err) {
                          console.error(err);
                          alert('Error occurred while deleting product.');
                        } finally {
                          setIsSubmitting(false);
                        }
                      }
                    }}
                    className="flex-1 py-3 bg-red-50 text-red-600 rounded-xl font-bold hover:bg-red-100 transition-colors text-sm flex items-center justify-center gap-1.5"
                    title="Delete Product (Admin Only)"
                  >
                    <Trash2 size={16} />
                    Delete Product
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsEditModalOpen(false)}
                  className="flex-1 py-3 bg-slate-100 text-slate-600 rounded-xl font-bold hover:bg-slate-200 transition-colors text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex-1 py-3 bg-indigo-600 text-white rounded-xl font-bold hover:bg-indigo-700 disabled:opacity-50 flex items-center justify-center gap-2 shadow-lg shadow-indigo-200 text-sm"
                >
                  {isSubmitting && <Loader2 size={18} className="animate-spin" />}
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 🏷️ Printable QR Code & Barcode Generator Modal */}
      {isLabelModalOpen && selectedLabelBatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            {/* Modal Header */}
            <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
              <div>
                <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                  <QrCode className="text-indigo-600 animate-pulse" size={22} />
                  Printable Label Generator
                </h2>
                <p className="text-slate-500 text-xs mt-0.5">Configure and print compliant scanner labels for warehouse tracking.</p>
              </div>
              <button 
                onClick={() => {
                  setIsLabelModalOpen(false);
                  setSelectedLabelBatch(null);
                }} 
                className="p-2 hover:bg-slate-200/60 rounded-xl text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            {/* Modal Body */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 p-6">
              {/* Left Side: Configuration panel */}
              <div className="space-y-5">
                <div>
                  <label className="text-xs font-bold text-slate-400 uppercase tracking-wider block mb-2">Selected Product</label>
                  <div className="bg-slate-50 p-4 rounded-xl border border-slate-100">
                    <h3 className="font-bold text-slate-800 text-sm leading-tight">{selectedLabelBatch.product_name}</h3>
                    <p className="text-xs text-indigo-600 font-mono mt-1 font-semibold">SKU: {selectedLabelBatch.product_sku || `PROD-${selectedLabelBatch.product_id}`}</p>
                    <div className="grid grid-cols-2 gap-2 mt-2.5 pt-2.5 border-t border-slate-200/60 text-xs text-slate-500">
                      <div>Stock: <strong className="text-slate-800">{selectedLabelBatch.total_product_quantity} units</strong></div>
                      <div>Price: <strong className="text-slate-800">₦{selectedLabelBatch.selling_price.toLocaleString()}</strong></div>
                    </div>
                  </div>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-400 uppercase tracking-wider block mb-2">Label Type</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setLabelType('barcode')}
                      className={cn(
                        "py-3 px-4 rounded-xl text-xs font-bold border transition-all flex flex-col items-center justify-center gap-1.5 cursor-pointer",
                        labelType === 'barcode'
                          ? "bg-indigo-50 border-indigo-200 text-indigo-600 ring-2 ring-indigo-500/10 shadow-sm"
                          : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                      )}
                    >
                      <span className="font-mono text-[9px] uppercase tracking-widest text-slate-400">||| || |</span>
                      1D Barcode (Code 128)
                    </button>
                    <button
                      type="button"
                      onClick={() => setLabelType('qrcode')}
                      className={cn(
                        "py-3 px-4 rounded-xl text-xs font-bold border transition-all flex flex-col items-center justify-center gap-1.5 cursor-pointer",
                        labelType === 'qrcode'
                          ? "bg-indigo-50 border-indigo-200 text-indigo-600 ring-2 ring-indigo-500/10 shadow-sm"
                          : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                      )}
                    >
                      <QrCode size={16} className="text-slate-400" />
                      2D QR Code (High Dens)
                    </button>
                  </div>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-400 uppercase tracking-wider block mb-2">Paper Size & Layout</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setPaperSize('label_2x1')}
                      className={cn(
                        "py-3 px-3 rounded-xl text-xs font-bold border transition-all flex flex-col items-center justify-center gap-1 cursor-pointer",
                        paperSize === 'label_2x1'
                          ? "bg-indigo-50 border-indigo-200 text-indigo-600 ring-2 ring-indigo-500/10 shadow-sm"
                          : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                      )}
                    >
                      <span className="font-semibold text-[10px] text-slate-500">2" x 1"</span>
                      Label Printer
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaperSize('a4_grid')}
                      className={cn(
                        "py-3 px-3 rounded-xl text-xs font-bold border transition-all flex flex-col items-center justify-center gap-1 cursor-pointer",
                        paperSize === 'a4_grid'
                          ? "bg-indigo-50 border-indigo-200 text-indigo-600 ring-2 ring-indigo-500/10 shadow-sm"
                          : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                      )}
                    >
                      <span className="font-semibold text-[10px] text-slate-500">A4 Sheet</span>
                      Grid Layout
                    </button>
                  </div>

                  {paperSize === 'a4_grid' && (
                    <div className="mt-3 bg-slate-50 border border-slate-200/60 p-3 rounded-xl flex items-center justify-between text-xs animate-in slide-in-from-top-1 duration-150">
                      <span className="font-semibold text-slate-600 select-none">Grid Columns: 3 | Copies to Print:</span>
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          min="1"
                          max="96"
                          value={gridCopies}
                          onChange={(e) => setGridCopies(Math.min(96, Math.max(1, parseInt(e.target.value) || 1)))}
                          className="w-16 p-1.5 bg-white border border-slate-200 text-center rounded-lg font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 text-xs"
                        />
                        <span className="text-slate-400 font-medium">labels</span>
                      </div>
                    </div>
                  )}
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-400 uppercase tracking-wider block mb-2">Display Fields</label>
                  <div className="space-y-2.5 bg-slate-50 p-4 rounded-xl border border-slate-100 text-xs">
                    <label className="flex items-center gap-2.5 cursor-pointer select-none">
                      <input 
                        type="checkbox" 
                        checked={includeDetails.price} 
                        onChange={(e) => setIncludeDetails({ ...includeDetails, price: e.target.checked })} 
                        className="rounded text-indigo-600 focus:ring-indigo-500/30 w-4 h-4 cursor-pointer"
                      />
                      <span className="text-slate-700 font-semibold">Include Selling Price (₦{selectedLabelBatch.selling_price.toLocaleString()})</span>
                    </label>
                    <label className="flex items-center gap-2.5 cursor-pointer select-none">
                      <input 
                        type="checkbox" 
                        checked={includeDetails.expiry} 
                        onChange={(e) => setIncludeDetails({ ...includeDetails, expiry: e.target.checked })} 
                        className="rounded text-indigo-600 focus:ring-indigo-500/30 w-4 h-4 cursor-pointer"
                        disabled={!selectedLabelBatch.expiry_date}
                      />
                      <span className={cn("text-slate-700 font-semibold", !selectedLabelBatch.expiry_date && "opacity-50")}>
                        Include Expiry Date {selectedLabelBatch.expiry_date ? `(${format(new Date(selectedLabelBatch.expiry_date), 'MMM dd, yyyy')})` : '(N/A)'}
                      </span>
                    </label>
                    <label className="flex items-center gap-2.5 cursor-pointer select-none">
                      <input 
                        type="checkbox" 
                        checked={includeDetails.batchId} 
                        onChange={(e) => setIncludeDetails({ ...includeDetails, batchId: e.target.checked })} 
                        className="rounded text-indigo-600 focus:ring-indigo-500/30 w-4 h-4 cursor-pointer"
                      />
                      <span className="text-slate-700 font-semibold">Include Batch Reference ID (#{selectedLabelBatch.id})</span>
                    </label>
                  </div>
                </div>
              </div>

              {/* Right Side: Virtual Printer Label Preview */}
              <div className="flex flex-col items-center justify-center bg-slate-100 p-6 rounded-2xl border border-slate-200">
                <label className="text-xs font-bold text-slate-400 uppercase tracking-wider block mb-3.5 align-self-start">Live Tag Label Preview</label>
                
                {paperSize === 'label_2x1' ? (
                  /* Visual Label Card Container */
                  <div id="printable-label-card" className="bg-white p-5 rounded-lg border border-slate-300 shadow-lg text-center aspect-[4/3] w-full max-w-[280px] flex flex-col justify-between select-none min-h-[220px]">
                    <div>
                      <h4 className="font-extrabold text-slate-900 text-xs truncate uppercase leading-tight">{selectedLabelBatch.product_name}</h4>
                      <p className="text-[10px] text-slate-500 font-mono mt-0.5">SKU: {selectedLabelBatch.product_sku || `PROD-${selectedLabelBatch.product_id}`}</p>
                    </div>

                    {/* Render Area */}
                    <div className="my-auto flex items-center justify-center p-2">
                      {labelType === 'qrcode' ? (
                        <canvas ref={qrCanvasRef} className="max-w-[110px] max-h-[110px]" />
                      ) : (
                        <div className="w-full flex justify-center">
                          <svg ref={barcodeSvgRef} className="max-w-full max-h-[60px]" />
                        </div>
                      )}
                    </div>

                    {/* Additional label details */}
                    <div className="space-y-0.5 pt-1.5 border-t border-slate-100">
                      {includeDetails.price && (
                        <p className="text-indigo-600 font-extrabold text-sm font-sans">₦{selectedLabelBatch.selling_price.toLocaleString()}</p>
                      )}
                      {includeDetails.expiry && selectedLabelBatch.expiry_date && (
                        <p className="text-[9px] text-slate-500 font-medium font-sans">EXP: {format(new Date(selectedLabelBatch.expiry_date), 'MMM dd, yyyy')}</p>
                      )}
                      {includeDetails.batchId && (
                        <p className="text-[8px] text-slate-400 font-mono">ID: #{selectedLabelBatch.id}</p>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="w-full max-w-[280px] aspect-[1/1.35] bg-white border border-slate-200 shadow-lg rounded-xl p-3 flex flex-col items-center justify-between select-none relative overflow-hidden transition-all duration-200 font-sans min-h-[300px]">
                    {/* Tiny representation of A4 Grid sheet */}
                    <div className="w-full text-center border-b border-slate-100 pb-1.5 mb-2">
                      <span className="text-[9px] bg-indigo-50 border border-indigo-100/50 text-indigo-700 px-2.5 py-1 rounded-full font-bold uppercase tracking-wider">A4 Grid Mockup ({gridCopies} Labels)</span>
                    </div>
                    
                    <div className="grid grid-cols-3 gap-1.5 w-full flex-1 overflow-y-auto max-h-[220px] p-1.5 bg-slate-50 rounded-lg">
                      {Array.from({ length: Math.min(12, gridCopies) }).map((_, idx) => (
                        <div key={idx} className="bg-white border border-slate-200 p-1 rounded shadow-[0_1px_2px_rgba(0,0,0,0.03)] text-center flex flex-col items-center justify-between h-[52px] overflow-hidden">
                          <span className="block text-[6px] font-bold text-slate-800 leading-tight truncate w-full">{selectedLabelBatch.product_name}</span>
                          <div className="w-full flex justify-center scale-[0.65] my-0.5">
                            {labelType === 'qrcode' ? (
                              <div className="w-4 h-4 bg-slate-200 rounded-sm" />
                            ) : (
                              <div className="w-6 h-2 bg-slate-200" />
                            )}
                          </div>
                          {includeDetails.price && (
                            <span className="block text-[5px] text-indigo-600 font-extrabold leading-none">₦{selectedLabelBatch.selling_price.toLocaleString()}</span>
                          )}
                        </div>
                      ))}
                      {gridCopies > 12 && (
                        <div className="col-span-3 text-center py-1 text-[8px] text-slate-400 font-bold">
                          + {gridCopies - 12} more labels...
                        </div>
                      )}
                    </div>
                    
                    {/* Render standard hidden elements for QR Code & Barcode libraries to render into */}
                    <div className="hidden">
                      {labelType === 'qrcode' ? (
                        <canvas ref={qrCanvasRef} />
                      ) : (
                        <svg ref={barcodeSvgRef} />
                      )}
                    </div>
                    
                    <div className="text-[9px] text-slate-400 border-t border-slate-100 pt-1 w-full text-center mt-2 font-medium">
                      Repeated labels generated to fill grid slots.
                    </div>
                  </div>
                )}

                <div className="text-[10px] text-slate-400 mt-3 text-center italic">Compliance standards applied. Vectors optimize scanner read rates.</div>
              </div>
            </div>

            {/* Modal Actions */}
            <div className="p-6 bg-slate-50/50 border-t border-slate-100 flex gap-3">
              <button
                type="button"
                onClick={() => {
                  setIsLabelModalOpen(false);
                  setSelectedLabelBatch(null);
                }}
                className="flex-1 py-3 bg-white border border-slate-200 text-slate-600 rounded-xl font-bold hover:bg-slate-50 transition-colors text-sm cursor-pointer"
              >
                Close
              </button>
              <button
                onClick={handlePrintLabel}
                className="flex-1 py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold flex items-center justify-center gap-2 shadow-lg shadow-indigo-100 transition-colors text-sm cursor-pointer"
              >
                <Printer size={18} />
                Print Label Now
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm max-h-[650px] overflow-y-auto relative">
        <table className="w-full text-left border-collapse">
          <thead className="sticky top-0 bg-slate-50 z-10 shadow-[0_1px_0_0_rgba(226,232,240,1)]">
            <tr className="bg-slate-50 text-sm">
              <th 
                className="px-6 py-4 font-semibold text-slate-600 cursor-pointer hover:bg-slate-100 transition-colors select-none group"
                onClick={() => handleSort('product_name')}
                title="Click to sort by Product Name"
              >
                <div className="flex items-center gap-1.5">
                  <span>Product</span>
                  {sortConfig.field === 'product_name' ? (
                    sortConfig.order === 'asc' ? (
                      <ChevronUp size={14} className="text-indigo-600 font-bold" />
                    ) : (
                      <ChevronDown size={14} className="text-indigo-600 font-bold" />
                    )
                  ) : (
                    <ArrowUpDown size={14} className="text-slate-400 opacity-0 group-hover:opacity-100 transition-opacity duration-150" />
                  )}
                </div>
              </th>
              <th className="px-6 py-4 font-semibold text-slate-600">Category</th>
              <th className="px-6 py-4 font-semibold text-slate-600">Barcode</th>
              <th 
                className="px-6 py-4 font-semibold text-slate-600 cursor-pointer hover:bg-slate-100 transition-colors select-none group"
                onClick={() => handleSort('total_product_quantity')}
                title="Click to sort by Stock Quantity"
              >
                <div className="flex items-center gap-1.5">
                  <span>Total Stock</span>
                  {sortConfig.field === 'total_product_quantity' ? (
                    sortConfig.order === 'asc' ? (
                      <ChevronUp size={14} className="text-indigo-600 font-bold" />
                    ) : (
                      <ChevronDown size={14} className="text-indigo-600 font-bold" />
                    )
                  ) : (
                    <ArrowUpDown size={14} className="text-slate-400 opacity-0 group-hover:opacity-100 transition-opacity duration-150" />
                  )}
                </div>
              </th>
              <th className="px-6 py-4 font-semibold text-slate-600">Cost Price</th>
              <th className="px-6 py-4 font-semibold text-slate-600">Selling Price</th>
              <th className="px-6 py-4 font-semibold text-slate-600">Date Received</th>
              <th 
                className="px-6 py-4 font-semibold text-slate-600 cursor-pointer hover:bg-slate-100 transition-colors select-none group"
                onClick={() => handleSort('expiry_date')}
                title="Click to sort by Expiry Date"
              >
                <div className="flex items-center gap-1.5">
                  <span>Expiry Date</span>
                  {sortConfig.field === 'expiry_date' ? (
                    sortConfig.order === 'asc' ? (
                      <ChevronUp size={14} className="text-indigo-600 font-bold" />
                    ) : (
                      <ChevronDown size={14} className="text-indigo-600 font-bold" />
                    )
                  ) : (
                    <ArrowUpDown size={14} className="text-slate-400 opacity-0 group-hover:opacity-100 transition-opacity duration-150" />
                  )}
                </div>
              </th>
              <th className="px-6 py-4 font-semibold text-slate-600">Product Status</th>
              <th className="px-6 py-4 font-semibold text-slate-600 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={10} className="px-6 py-12 text-center text-slate-500">Loading inventory records...</td></tr>
            ) : filteredAndSortedBatches.length === 0 ? (
              <tr><td colSpan={10} className="px-6 py-12 text-center text-slate-500">No inventory items found matching your criteria.</td></tr>
            ) : (
              paginatedBatches.map((batch, index) => {
                const now = new Date();
                const expiryDate = batch.expiry_date ? new Date(batch.expiry_date) : null;
                const isExpired = expiryDate && expiryDate < now;
                const isLowStock = batch.total_product_quantity <= batch.min_stock_level;
                
                let statusText = 'Stable';
                let statusColor = 'bg-green-50 text-green-600';
                
                let isExpiringSoon = false;
                
                if (expiryDate) {
                  if (isExpired) {
                    statusText = 'Expired';
                    statusColor = 'bg-red-50 text-red-600';
                  } else {
                    const diffTime = expiryDate.getTime() - now.getTime();
                    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
                    isExpiringSoon = diffDays <= 7;
                    statusText = `${diffDays} days left`;
                    statusColor = isExpiringSoon ? 'bg-orange-50 text-orange-600' : 'bg-blue-50 text-blue-600';
                  }
                }

                return (
                  <tr key={batch.id} className={cn(
                    "hover:bg-slate-100/50 transition-colors text-sm",
                    index % 2 === 1 ? "bg-slate-50/40" : "bg-white",
                    isLowStock && "!bg-yellow-50/70 hover:!bg-yellow-100/50",
                    isExpiringSoon && "!bg-orange-50/40",
                    isExpired && "!bg-red-50/40"
                  )}>
                    <td className="px-6 py-4">
                      <div className="flex flex-col">
                        <span className="font-semibold text-slate-800">{batch.product_name}</span>
                        <span className="text-xs text-slate-500">{batch.quantity} units</span>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <span className="px-2 py-1 bg-slate-100 text-slate-600 rounded-md text-xs font-medium w-fit">
                        {batch.category_name}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-slate-600 font-mono text-sm">
                      {batch.product_sku || 'No Barcode'}
                    </td>
                    <td className="px-6 py-4">
                      <StockQuantityCell quantity={batch.total_product_quantity} minStock={batch.min_stock_level} />
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex flex-col">
                        <span className="text-slate-600 font-medium">₦{batch.purchase_price.toLocaleString()}</span>
                        <span className="text-[10px] text-slate-400 uppercase font-bold">Cost</span>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex flex-col">
                        <span className="text-indigo-600 font-bold">₦{batch.selling_price.toLocaleString()}</span>
                        <span className="text-[10px] text-slate-400 uppercase font-bold">Selling</span>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-slate-500">{format(new Date(batch.received_at), 'MMM dd, yyyy')}</td>
                    <td className="px-6 py-4 text-slate-500">
                      <div className="flex items-center gap-2">
                        {batch.expiry_date ? (
                          <>
                            {format(new Date(batch.expiry_date), 'MMM dd, yyyy')}
                            {isExpiringSoon && (
                              <AlertTriangle size={14} className="text-orange-500 animate-pulse" />
                            )}
                          </>
                        ) : (
                          'Non-perishable'
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <span className={cn(
                        "px-2 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider",
                        statusColor
                      )}>
                        {statusText}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <button
                        onClick={() => {
                          setSelectedLabelBatch(batch);
                          setIsLabelModalOpen(true);
                        }}
                        className="p-2 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition-all mr-1"
                        title="Generate Printable Barcode/QR Code"
                      >
                        <QrCode size={18} />
                      </button>
                      <button
                        onClick={() => {
                          const product = products.find(p => p.id === batch.product_id);
                          if (product) {
                            setEditingProduct({ 
                              ...product, 
                              batch_id: batch.id, 
                              expiry_date: batch.expiry_date || '',
                              purchase_price: batch.purchase_price,
                              quantity: batch.quantity
                            });
                            setIsEditModalOpen(true);
                          }
                        }}
                        className="p-2 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-all font-semibold"
                        title={user?.role === 'admin' ? "Edit Product" : "Request Product Update"}
                      >
                        {user?.role === 'admin' ? <Edit size={18} /> : <History size={18} />}
                      </button>
                      <button
                        onClick={async () => {
                          if (confirm(`Request disposal for ${batch.product_name}? This will remove all units in this batch.`)) {
                            try {
                              const res = await apiFetch('/api/staff/approvals/request', {
                                method: 'POST',
                                body: JSON.stringify({
                                  type: 'disposal',
                                  data: {
                                    batch_id: batch.id,
                                    product_name: batch.product_name,
                                    product_id: batch.product_id,
                                    quantity: batch.quantity,
                                    reason: 'Expired or Damaged'
                                  },
                                  requester_id: user?.id || 2
                                })
                              });
                              if (res.ok) alert('Disposal request submitted for approval!');
                            } catch (error) {
                              console.error('Disposal request failed:', error);
                            }
                          }
                        }}
                        className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-all"
                        title="Dispose Batch"
                      >
                        <XCircle size={18} />
                      </button>
                      {user?.role === 'admin' && (
                        <button
                          onClick={async () => {
                            if (confirm(`Are you absolutely sure you want to permanently delete the stock batch (#${batch.id}) for "${batch.product_name}"? This will delete the batch and any related records. This action is irreversible.`)) {
                              try {
                                const res = await apiFetch(`/api/batches/${batch.id}`, {
                                  method: 'DELETE'
                                });
                                if (res.ok) {
                                  alert('Stock batch deleted successfully!');
                                  fetchData();
                                } else {
                                  const err = await res.json();
                                  alert(err.error || 'Failed to delete batch.');
                                }
                              } catch (error) {
                                console.error('Delete batch error:', error);
                                alert('Network error deleting batch.');
                              }
                            }
                          }}
                          className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-55 rounded-lg transition-all ml-1"
                          title="Delete Batch (Admin Only)"
                        >
                          <Trash2 size={18} />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between px-6 py-4 bg-white border border-t-0 border-slate-200 rounded-b-2xl shadow-sm animate-in fade-in duration-200">
          <p className="text-sm text-slate-500">
            Showing <span className="font-medium">{(currentPage - 1) * itemsPerPage + 1}</span> to <span className="font-medium">{Math.min(currentPage * itemsPerPage, filteredAndSortedBatches.length)}</span> of <span className="font-medium">{filteredAndSortedBatches.length}</span> results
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
    </div>
  );
}
