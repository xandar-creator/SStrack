import React from 'react';
import { Package, CheckCircle, AlertCircle, Calendar, AlertTriangle, Clock, Plus, ShoppingCart, X, Loader2, Trash2, ChevronRight, Scan, Mail, Smartphone, Share2, Send, Camera } from 'lucide-react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, BarChart, Bar, XAxis, YAxis, CartesianGrid, LabelList } from 'recharts';
import { cn } from '../lib/utils';
import { format } from 'date-fns';
import { Link } from 'react-router-dom';
import { apiFetch } from '../lib/api';
import { motion, AnimatePresence } from 'motion/react';
import BarcodeScanner from '../components/BarcodeScanner';

const GaugeChart = ({ value, total, label, color }) => {
  const data = [
    { name: label, value: value },
    { name: 'Remaining', value: Math.max(0, total - value) },
  ];

  return (
    <div className="flex flex-col items-center justify-center bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
      <h3 className="text-sm font-semibold text-slate-500 mb-4 uppercase tracking-wider">{label}</h3>
      <div className="h-48 w-full relative">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              cx="50%"
              cy="80%"
              startAngle={180}
              endAngle={0}
              innerRadius={60}
              outerRadius={80}
              paddingAngle={0}
              dataKey="value"
            >
              <Cell fill={color} />
              <Cell fill="var(--chart-bg)" />
            </Pie>
            <Tooltip />
          </PieChart>
        </ResponsiveContainer>
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 text-center">
          <span className="text-3xl font-bold text-slate-900">{value}</span>
          <p className="text-xs text-slate-400 font-medium">Units</p>
        </div>
      </div>
    </div>
  );
};

export default function Dashboard() {
  const [stats, setStats] = React.useState(null);
  const [isSaleModalOpen, setIsSaleModalOpen] = React.useState(false);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [products, setProducts] = React.useState([]);
  const [saleItems, setSaleItems] = React.useState([{ product_id: '', quantity: 1, unit_price: 0 }]);
  const [customerName, setCustomerName] = React.useState('');
  const [isScannerOpen, setIsScannerOpen] = React.useState(false);

  // States for order confirmation/verification via SKU/barcode scanning
  const [isVerifyModalOpen, setIsVerifyModalOpen] = React.useState(false);
  const [verifyItems, setVerifyItems] = React.useState([]);
  const [manualBarcode, setManualBarcode] = React.useState('');
  const [isVerificationScannerOpen, setIsVerificationScannerOpen] = React.useState(false);
  const [verificationError, setVerificationError] = React.useState('');
  
  // Reporting & Auto Updates
  const [settings, setSettings] = React.useState(null);
  const [dispatchFeedback, setDispatchFeedback] = React.useState(null);
  
  const [prevTotalStock, setPrevTotalStock] = React.useState(null);
  const [pulseActive, setPulseActive] = React.useState(false);

  React.useEffect(() => {
    if (stats?.totalStock !== undefined && stats?.totalStock !== null) {
      if (prevTotalStock !== null && stats.totalStock !== prevTotalStock) {
        setPulseActive(true);
        const timer = setTimeout(() => setPulseActive(false), 1200);
        return () => clearTimeout(timer);
      }
      setPrevTotalStock(stats.totalStock);
    }
  }, [stats?.totalStock, prevTotalStock]);

  const fetchStats = () => {
    apiFetch('/api/dashboard/stats')
      .then(res => {
        if (!res.ok) throw new Error('Failed to fetch stats');
        return res.json();
      })
      .then(data => {
        if (data && !data.error) {
          setStats(data);
        } else {
          console.error('[Dashboard] Error in stats payload:', data?.error);
        }
      })
      .catch(err => console.error(err));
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

  const fetchSettings = () => {
    apiFetch('/api/settings/notifications')
      .then(res => {
        if (!res.ok) throw new Error('Failed to fetch settings');
        return res.json();
      })
      .then(data => {
        if (data && !data.error) {
          setSettings(data);
        }
      })
      .catch(err => console.error('Failed to load settings:', err));
  };

  React.useEffect(() => {
    fetchStats();
    fetchProducts();
    fetchSettings();
  }, []);

  const handleBroadcast = async (channel, reportType) => {
    if (!settings) {
      alert("Notification configuration parameters are loading... please try again.");
      return;
    }

    const recipient = channel === 'email' ? settings.email_address : settings.whatsapp_number;
    if (!recipient) {
      setDispatchFeedback({
        type: 'error',
        text: `Error: No destination ${channel === 'email' ? 'email' : 'WhatsApp number'} saved. Please save target contacts in the configuration bell menu above!`
      });
      setTimeout(() => setDispatchFeedback(null), 5500);
      return;
    }

    let title = '';
    let message = '';

    if (reportType === 'low-stock') {
      title = 'Instant Low Stock Incident Alert';
      const itemsText = stats.lowStockItems.length > 0
        ? stats.lowStockItems.map(item => `• ${item.name} (${item.sku}): Only ${item.quantity} available. Threshold required: ${item.min_stock_level}.`).join('\n')
        : 'All items are fully stocked. Zero low-stock alerts detected.';
      message = `⚠️ STOCKMASTER SYSTEM INSTANT DELIVERED ALERT\n\nChannel Recipient: Low Stock Report\nUnread Low Stock Anomalies: ${stats.lowStockItems.length} items.\n\nItems Detail List:\n${itemsText}\n\nProcessed & broadcasted immediately to staff & admin records at: ${new Date().toLocaleTimeString()}.`;
    } else if (reportType === 'expiry') {
      title = 'Warehouse Batch Expiry Urgency Alert';
      const itemsText = stats.expiringSoonItems.length > 0
        ? stats.expiringSoonItems.map(item => `• ${item.name}: ${item.quantity} units exp. on ${format(new Date(item.expiry_date), 'MMM dd, yyyy')}`).join('\n')
        : 'Awesome! Checked batch limits. No items expiring within next 30 days.';
      message = `🚨 STOCKMASTER SYSTEM INSTANT EXPIRE REPORT\n\nActive critical expiry batches: ${stats.expiringSoonItems.length} items.\n\nDetail Lists:\n${itemsText}\n\nPlease audit, dispose, or verify these stock conditions instantly.`;
    } else {
      title = 'General Storage Metrics & Daily Status Dispatch';
      message = `📊 STOCKMASTER CURRENT STATUS REPORT\n\n• Total Warehouse Stock units: ${stats.totalStock}\n• Healthy Active units: ${stats.healthyStock}\n• Confirmed Expired units: ${stats.expiredStock}\n• Low Stock Alert Count: ${stats.lowStockItems.length}\n• Explored Expiry warning Count: ${stats.expiringSoonItems.length}\n\nGenerated Instantly. Confirmed delivered to all administrator and staff pipelines on: ${format(new Date(), 'EEEE, MMM dd, yyyy h:mm a')}`;
    }

    try {
      setDispatchFeedback({
        type: 'info',
        text: `Triggering immediate ${channel} dispatch server action...`
      });

      const response = await apiFetch('/api/notifications/send-immediate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: channel, recipient, title, message })
      });

      const data = await response.json();

      if (response.ok) {
        setDispatchFeedback({
          type: 'success',
          text: `Delivered! Instant ${channel} copy successfully update to ${recipient}.`
        });
        setTimeout(() => setDispatchFeedback(null), 4500);

        if (channel === 'email') {
          const mailtoUrl = `mailto:${encodeURIComponent(recipient)}?subject=${encodeURIComponent('📊 ' + title)}&body=${encodeURIComponent(message)}`;
          window.location.href = mailtoUrl;
        } else {
          const cleanPhone = recipient.replace(/[^\d+]/g, '');
          const waUrl = `https://api.whatsapp.com/send?phone=${encodeURIComponent(cleanPhone)}&text=${encodeURIComponent(message)}`;
          window.open(waUrl, '_blank');
        }
      } else {
        setDispatchFeedback({
          type: 'error',
          text: data.error || 'Failed status update via server.'
        });
        setTimeout(() => setDispatchFeedback(null), 5000);
      }
    } catch (err) {
      console.error(err);
      setDispatchFeedback({
        type: 'error',
        text: 'Error in instant dispatch gateway connection.'
      });
      setTimeout(() => setDispatchFeedback(null), 5000);
    }
  };

  const handleAddSaleItem = (productId, price) => {
    setSaleItems([...saleItems, { product_id: productId || '', quantity: 1, unit_price: price || 0 }]);
  };

  const handleScan = (decodedText) => {
    const product = products.find(p => p.sku === decodedText);
    if (product) {
      const expiredQty = product.expired_quantity || 0;
      const totalQty = product.total_quantity || 0;

      if (expiredQty > 0 && totalQty <= 0) {
        alert(`CRITICAL WARNING: The scanned product "${product.name}" has expired! All stock in the inventory is from expired batches (Expired quantity: ${expiredQty}). It CANNOT be sold to customers.`);
        setIsScannerOpen(false);
        return;
      } else if (expiredQty > 0) {
        alert(`ATTENTION: Scanned product "${product.name}" has some expired stock batches in inventory (${expiredQty} units expired). Only non-expired stock (${totalQty} units) can be sold. Please verify the physical package expiry before completing.`);
      }

      // If the first item is empty, update it. Otherwise add new.
      if (saleItems.length === 1 && !saleItems[0].product_id) {
        handleUpdateSaleItem(0, 'product_id', product.id.toString());
      } else {
        handleAddSaleItem(product.id.toString(), product.selling_price);
      }
      setIsScannerOpen(false);
    } else {
      alert(`No product found with SKU/Barcode: ${decodedText}`);
    }
  };

  const handleRemoveSaleItem = (index) => {
    const newItems = saleItems.filter((_, i) => i !== index);
    setSaleItems(newItems.length ? newItems : [{ product_id: '', quantity: 1, unit_price: 0 }]);
  };

  const handleUpdateSaleItem = (index, field, value) => {
    const newItems = [...saleItems];
    newItems[index] = { ...newItems[index], [field]: value };
    
    if (field === 'product_id') {
      const product = products.find(p => p.id === parseInt(value));
      if (product) {
        const expiredQty = product.expired_quantity || 0;
        const totalQty = product.total_quantity || 0;

        if (expiredQty > 0 && totalQty <= 0) {
          alert(`CRITICAL WARNING: The product "${product.name}" has expired! All stock in the inventory is from expired batches (Expired quantity: ${expiredQty}). It CANNOT be sold to customers.`);
          newItems[index] = { product_id: '', quantity: 1, unit_price: 0 };
          setSaleItems(newItems);
          return;
        } else if (expiredQty > 0) {
          alert(`ATTENTION: The product "${product.name}" has some expired stock batches in inventory (${expiredQty} units expired). Only non-expired stock (${totalQty} units) can be sold. Please select/fulfill only non-expired packs.`);
        }
        newItems[index].unit_price = product.selling_price || 0; 
      }
    }

    if (field === 'line_total') {
      const qty = parseFloat(newItems[index].quantity) || 1;
      newItems[index].unit_price = parseFloat(value) / qty;
      return setSaleItems(newItems);
    }
    
    setSaleItems(newItems);
  };

  const handleSaleSubmit = (e) => {
    e.preventDefault();
    if (saleItems.length === 0 || saleItems.some(item => !item.product_id)) {
      alert("Please add at least one valid product.");
      return;
    }
    
    // Prepare items for barcode verification
    const itemsToVerify = saleItems.map(item => {
      const product = products.find(p => p.id === parseInt(item.product_id));
      return {
        product_id: parseInt(item.product_id),
        product_name: product ? product.name : 'Unknown Product',
        sku: product ? product.sku || '' : '',
        quantity: parseInt(item.quantity),
        confirmed: 0,
        unit_price: parseFloat(item.unit_price)
      };
    });

    setVerifyItems(itemsToVerify);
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
        // clear error after a delay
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
        setIsSaleModalOpen(false);
        setSaleItems([{ product_id: '', quantity: 1, unit_price: 0 }]);
        setCustomerName('');
        fetchStats();
        fetchProducts();
      } else {
        const error = await response.json();
        alert(error.error || 'Failed to complete sale');
      }
    } catch (error) {
      console.error('Failed to complete sale:', error);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!stats) return <div className="flex items-center justify-center h-full">Loading...</div>;

  const cards = [
    { title: 'Total Stock', value: stats.totalStock, icon: CheckCircle, color: 'text-green-600', bg: 'bg-green-50' },
  ];

  const maxStock = Math.max(stats.totalStock * 1.2, 100);
  const totalSaleAmount = saleItems.reduce((sum, item) => sum + (item.quantity * item.unit_price), 0);

  return (
    <div className="space-y-8 pb-12">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Warehouse Overview</h1>
          <p className="text-slate-500 text-sm">Real-time stock and sales metrics</p>
        </div>
        <button 
          onClick={() => setIsSaleModalOpen(true)}
          className="flex items-center gap-2 px-6 py-3 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 transition-all font-bold shadow-lg shadow-indigo-200 active:scale-95"
        >
          <ShoppingCart size={20} />
          Take Order
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <GaugeChart 
          value={stats.healthyStock} 
          total={stats.totalStock || 1} 
          label="Healthy Stock" 
          color="#10b981" 
        />
        <GaugeChart 
          value={stats.expiredStock} 
          total={stats.totalStock || 1} 
          label="Expired Stock" 
          color="#ef4444" 
        />
      </div>

      {/* 📊 Sales Velocity Chart */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <span className="p-1 px-2 bg-indigo-50 text-indigo-600 text-[10px] font-bold uppercase rounded tracking-wider">Velocity</span>
            Daily Sales Velocity (Last 7 Days)
          </h2>
          <p className="text-slate-500 text-xs mt-0.5">Managers' overview of sales volume trends and stock turn rates.</p>
        </div>

        <div className="h-72 w-full pt-4">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={stats.salesVelocity || []}
              margin={{ top: 25, right: 10, left: 0, bottom: 0 }}
            >
              <defs>
                <linearGradient id="salesGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#7c3aed" stopOpacity={0.8}/>
                  <stop offset="95%" stopColor="#7c3aed" stopOpacity={0.1}/>
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--chart-grid)" />
              <XAxis 
                dataKey="day" 
                tickLine={false} 
                axisLine={false} 
                tick={{ fill: 'var(--chart-tick)', fontSize: 11, fontWeight: 550 }} 
              />
              <YAxis 
                tickLine={false} 
                axisLine={false} 
                tickFormatter={(val) => `₦${val}`}
                tick={{ fill: 'var(--chart-tick)', fontSize: 11, fontWeight: 550 }} 
              />
              <Tooltip 
                cursor={{ fill: 'var(--chart-cursor)', radius: 8 }}
                content={({ active, payload }) => {
                  if (active && payload && payload.length) {
                    return (
                      <div className="bg-slate-950 text-white p-3 rounded-xl shadow-lg border border-slate-800 text-xs">
                        <p className="font-bold mb-1 text-slate-400">{payload[0].payload.day}</p>
                        <p className="font-mono text-indigo-400 font-bold">
                          ₦{Number(payload[0].value).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </p>
                      </div>
                    );
                  }
                  return null;
                }}
              />
              <Bar 
                dataKey="Sales Volume (₦)" 
                fill="url(#salesGrad)" 
                radius={[8, 8, 0, 0]} 
                maxBarSize={45}
              >
                <LabelList 
                  dataKey="Sales Volume (₦)" 
                  position="top" 
                  formatter={(val) => `₦${Number(val).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`} 
                  style={{ fill: 'var(--chart-label)', fontSize: 10, fontWeight: '700' }} 
                />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* 📊 Instant Broadcast & Reporting Hub */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-4 gap-2">
          <div>
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Share2 size={20} className="text-indigo-600 animate-pulse" />
              Instant Broadcast & Reporting Center
            </h2>
            <p className="text-slate-500 text-xs mt-0.5">Prepare, test, and instantly update staff + admins with high-priority warehouse reports.</p>
          </div>
          <div className="flex items-center gap-1 bg-slate-100/80 p-1.5 rounded-xl border border-slate-200/50 self-start sm:self-center">
            <span className="text-[10px] uppercase tracking-wider text-slate-500 font-bold px-1.5">Deliveries Routing:</span>
            {settings?.email_address && (
              <span className="text-[10px] bg-indigo-50 text-indigo-700 font-bold px-2 py-0.5 rounded-md border border-indigo-100 flex items-center gap-1" title={settings.email_address}>
                <Mail size={10} /> Email Active
              </span>
            )}
            {settings?.whatsapp_number && (
              <span className="text-[10px] bg-emerald-50 text-emerald-700 font-bold px-2 py-0.5 rounded-md border border-emerald-100 flex items-center gap-1" title={settings.whatsapp_number}>
                <Smartphone size={10} /> WhatsApp Active
              </span>
            )}
            {(!settings?.email_address && !settings?.whatsapp_number) && (
              <span className="text-[10px] bg-orange-50 text-orange-700 font-bold px-2 py-0.5 rounded-md border border-orange-100">
                None Configured (Set in Config Bell)
              </span>
            )}
          </div>
        </div>

        {dispatchFeedback && (
          <div className={cn(
            "p-3 rounded-xl text-xs font-bold transition-all animate-in slide-in-from-top-2 border text-center",
            dispatchFeedback.type === 'success' ? "bg-emerald-50 text-emerald-800 border-emerald-100 animate-bounce" :
            dispatchFeedback.type === 'error' ? "bg-rose-50 text-rose-800 border-rose-100" :
            "bg-blue-50 text-blue-800 border-blue-100"
          )}>
            {dispatchFeedback.text}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* General Report */}
          <div className="bg-slate-50/60 p-4 border border-slate-100 rounded-xl hover:border-slate-200 hover:shadow-sm transition-all flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 mb-2">
                <span className="p-1 px-2 bg-indigo-50 text-indigo-600 text-[10px] font-bold uppercase rounded tracking-wider">Storage Report</span>
              </div>
              <h3 className="font-bold text-slate-900 text-sm">General Warehouse Metrics</h3>
              <p className="text-xs text-slate-500 mt-1">A high-level overview detailing total inventory volumes, healthy versus expired stocks count, and general audit statistics.</p>
            </div>
            <div className="flex gap-2 mt-4 pt-3 border-t border-slate-100">
              <button
                onClick={() => handleBroadcast('email', 'general')}
                className="flex-1 py-1.5 px-3 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg text-slate-700 font-bold text-xs flex items-center justify-center gap-1.5 active:scale-95 transition-all shadow-sm"
              >
                <Mail size={13} className="text-indigo-600" />
                Email Stats
              </button>
              <button
                onClick={() => handleBroadcast('whatsapp', 'general')}
                className="flex-1 py-1.5 px-3 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg text-slate-700 font-bold text-xs flex items-center justify-center gap-1.5 active:scale-95 transition-all shadow-sm"
              >
                <Smartphone size={13} className="text-emerald-600" />
                WhatsApp Stats
              </button>
            </div>
          </div>

          {/* Low Stock Report */}
          <div className="bg-slate-50/60 p-4 border border-slate-100 rounded-xl hover:border-slate-200 hover:shadow-sm transition-all flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 mb-2">
                <span className="p-1 px-2 bg-orange-50 text-orange-600 text-[10px] font-bold uppercase rounded tracking-wider">Level Report</span>
              </div>
              <h3 className="font-bold text-slate-900 text-sm">Low Stock Alert Action</h3>
              <p className="text-xs text-slate-500 mt-1">Instantly broadcasts detailed anomalies listing every product currently dropping below its minimum required threshold level.</p>
            </div>
            <div className="flex gap-2 mt-4 pt-3 border-t border-slate-100">
              <button
                onClick={() => handleBroadcast('email', 'low-stock')}
                className="flex-1 py-1.5 px-3 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg text-slate-700 font-bold text-xs flex items-center justify-center gap-1.5 active:scale-95 transition-all shadow-sm disabled:opacity-50"
                disabled={stats.lowStockItems.length === 0}
              >
                <Mail size={13} className="text-indigo-600" />
                Email Alerts
              </button>
              <button
                onClick={() => handleBroadcast('whatsapp', 'low-stock')}
                className="flex-1 py-1.5 px-3 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg text-slate-700 font-bold text-xs flex items-center justify-center gap-1.5 active:scale-95 transition-all shadow-sm disabled:opacity-50"
                disabled={stats.lowStockItems.length === 0}
              >
                <Smartphone size={13} className="text-emerald-600" />
                WhatsApp Alerts
              </button>
            </div>
          </div>

          {/* Expiry Report */}
          <div className="bg-slate-50/60 p-4 border border-slate-100 rounded-xl hover:border-slate-200 hover:shadow-sm transition-all flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 mb-2">
                <span className="p-1 px-2 bg-rose-50 text-rose-600 text-[10px] font-bold uppercase rounded tracking-wider">Expiry Alert</span>
              </div>
              <h3 className="font-bold text-slate-900 text-sm">Critical Expiry Warning Report</h3>
              <p className="text-xs text-slate-500 mt-1">Gathers and dispatches urgent summaries of all batches dropping below safety date parameters to prevent disposal waste.</p>
            </div>
            <div className="flex gap-2 mt-4 pt-3 border-t border-slate-100">
              <button
                onClick={() => handleBroadcast('email', 'expiry')}
                className="flex-1 py-1.5 px-3 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg text-slate-700 font-bold text-xs flex items-center justify-center gap-1.5 active:scale-95 transition-all shadow-sm disabled:opacity-50"
                disabled={stats.expiringSoonItems.length === 0}
              >
                <Mail size={13} className="text-indigo-600" />
                Email Expiries
              </button>
              <button
                onClick={() => handleBroadcast('whatsapp', 'expiry')}
                className="flex-1 py-1.5 px-3 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg text-slate-700 font-bold text-xs flex items-center justify-center gap-1.5 active:scale-95 transition-all shadow-sm disabled:opacity-50"
                disabled={stats.expiringSoonItems.length === 0}
              >
                <Smartphone size={13} className="text-emerald-600" />
                WhatsApp Expiries
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6">
        {cards.map((card) => {
          const Icon = card.icon;
          const isTotalStock = card.title === 'Total Stock';
          return (
            <motion.div 
              key={card.title} 
              className={cn(
                "bg-white p-6 rounded-2xl border transition-all shadow-sm",
                isTotalStock && pulseActive ? "border-emerald-300 ring-4 ring-emerald-500/10" : "border-slate-200 shadow-sm"
              )}
              animate={isTotalStock && pulseActive ? {
                scale: [1, 1.04, 0.98, 1.01, 1],
                backgroundColor: ["#ffffff", "#ecfdf5", "#ffffff"]
              } : {}}
              transition={{ duration: 1.2, ease: "easeInOut" }}
            >
              <div className="flex items-center justify-between mb-4">
                <div className={cn(
                  "p-3 rounded-xl transition-all", 
                  card.bg,
                  isTotalStock && pulseActive && "animate-bounce"
                )}>
                  <Icon className={card.color} size={24} />
                </div>
              </div>
              <p className="text-slate-500 text-sm font-medium">{card.title}</p>
              <h3 className={cn(
                "text-2xl font-bold text-slate-900 mt-1 transition-all",
                isTotalStock && pulseActive && "text-emerald-600 scale-105"
              )}>{card.value}</h3>
            </motion.div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Low Stock Details */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-orange-50/30">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-orange-100 text-orange-600 rounded-lg">
                <AlertTriangle size={20} />
              </div>
              <h3 className="font-bold text-slate-900">Low Stock Details</h3>
            </div>
            <span className="px-2.5 py-1 bg-orange-100 text-orange-700 rounded-full text-xs font-bold">
              {stats.lowStockItems.length} Items
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/50 border-b border-slate-100">
                  <th className="px-6 py-3 text-xs font-bold text-slate-500 uppercase tracking-wider">Product</th>
                  <th className="px-6 py-3 text-xs font-bold text-slate-500 uppercase tracking-wider">Current</th>
                  <th className="px-6 py-3 text-xs font-bold text-slate-500 uppercase tracking-wider">Min Required</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {stats.lowStockItems.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="px-6 py-8 text-center text-slate-400 text-sm italic">
                      All stock levels are healthy
                    </td>
                  </tr>
                ) : (
                  stats.lowStockItems.map((item) => (
                    <tr key={item.sku} className="hover:bg-slate-50/50 transition-colors">
                      <td className="px-6 py-4">
                        <div className="flex flex-col">
                          <span className="font-semibold text-slate-900">{item.name}</span>
                          <span className="text-[10px] text-slate-400 font-mono uppercase">{item.sku}</span>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <span className="text-red-600 font-bold">{item.quantity}</span>
                      </td>
                      <td className="px-6 py-4 text-slate-500 font-medium">
                        {item.min_stock_level}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Expiring Soon Details */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-red-50/30">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-red-100 text-red-600 rounded-lg">
                <Clock size={20} />
              </div>
              <h3 className="font-bold text-slate-900">Expiring Soon Details</h3>
            </div>
            <div className="flex items-center gap-3">
              <span className="px-2.5 py-1 bg-red-100 text-red-700 rounded-full text-xs font-bold">
                {stats.expiringSoonItems.length} Batches
              </span>
              <Link to="/alerts" className="text-xs font-bold text-red-600 hover:text-red-700 flex items-center gap-0.5">
                View All
                <ChevronRight size={14} />
              </Link>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/50 border-b border-slate-100">
                  <th className="px-6 py-3 text-xs font-bold text-slate-500 uppercase tracking-wider">Product</th>
                  <th className="px-6 py-3 text-xs font-bold text-slate-500 uppercase tracking-wider">Qty</th>
                  <th className="px-6 py-3 text-xs font-bold text-slate-500 uppercase tracking-wider">Expiry Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {stats.expiringSoonItems.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="px-6 py-8 text-center text-slate-400 text-sm italic">
                      No items expiring within 30 days
                    </td>
                  </tr>
                ) : (
                  stats.expiringSoonItems.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/50 transition-colors">
                      <td className="px-6 py-4">
                        <span className="font-semibold text-slate-900">{item.name}</span>
                      </td>
                      <td className="px-6 py-4 text-slate-600 font-medium">
                        {item.quantity}
                      </td>
                      <td className="px-6 py-4">
                        <span className="text-red-600 font-bold text-sm">
                          {format(new Date(item.expiry_date), 'MMM dd, yyyy')}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* New Sale Modal */}
      {isSaleModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
          {isScannerOpen && (
            <BarcodeScanner 
              onScan={handleScan} 
              onClose={() => setIsScannerOpen(false)} 
            />
          )}
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden animate-in fade-in zoom-in duration-200">
            <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-indigo-600 text-white">
              <div className="flex items-center gap-3">
                <ShoppingCart size={24} />
                <h2 className="text-xl font-bold">New Order</h2>
              </div>
              <button onClick={() => setIsSaleModalOpen(false)} className="p-2 hover:bg-white/20 rounded-lg transition-colors">
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleSaleSubmit} className="p-6 space-y-6 max-h-[70vh] overflow-y-auto">
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">Customer Name</label>
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none transition-all"
                  placeholder="Enter customer name or 'Walk-in'"
                />
              </div>

              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider">Sale Items</h3>
                  <div className="flex items-center gap-4">
                    <button 
                      type="button"
                      onClick={() => setIsScannerOpen(true)}
                      className="flex items-center gap-1 text-xs font-bold text-indigo-600 hover:text-indigo-700 bg-indigo-50 px-2 py-1 rounded-lg"
                    >
                      <Scan size={14} />
                      Scan Barcode
                    </button>
                    <button 
                      type="button"
                      onClick={() => handleAddSaleItem()}
                      className="flex items-center gap-1 text-xs font-bold text-indigo-600 hover:text-indigo-700"
                    >
                      <Plus size={14} />
                      Add Item
                    </button>
                  </div>
                </div>

                <div className="space-y-3">
                  {saleItems.map((item, index) => (
                    <div key={index} className="flex gap-3 items-end bg-slate-50 p-3 rounded-xl border border-slate-100">
                      <div className="flex-1">
                        <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Product</label>
                        <select
                          required
                          value={item.product_id}
                          onChange={(e) => handleUpdateSaleItem(index, 'product_id', e.target.value)}
                          className="w-full p-2 bg-white border border-slate-200 rounded-lg text-sm outline-none"
                        >
                          <option value="">Select Product</option>
                          {products.map(p => {
                            const isExpired = (p.total_quantity || 0) <= 0 && (p.expired_quantity || 0) > 0;
                            return (
                              <option key={p.id} value={p.id} disabled={p.total_quantity <= 0}>
                                {p.name} {isExpired ? '(EXPIRED)' : `(${p.total_quantity || 0} available)`}
                              </option>
                            );
                          })}
                        </select>
                      </div>
                      <div className="w-24">
                        <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Qty</label>
                        <input
                          type="number"
                          required
                          min="1"
                          max={products.find(p => p.id === parseInt(item.product_id))?.total_quantity || undefined}
                          value={item.quantity}
                          onChange={(e) => handleUpdateSaleItem(index, 'quantity', e.target.value)}
                          className="w-full p-2 bg-white border border-slate-200 rounded-lg text-sm outline-none"
                        />
                      </div>
                      <div className="w-32">
                        <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Total (₦)</label>
                        <input
                          type="number"
                          required
                          min="0"
                          step="0.01"
                          value={(item.quantity * item.unit_price).toFixed(2)}
                          onChange={(e) => handleUpdateSaleItem(index, 'line_total', e.target.value)}
                          className="w-full p-2 bg-white border border-slate-200 rounded-lg text-sm outline-none font-semibold text-indigo-600"
                        />
                        <p className="text-[9px] text-slate-400 mt-1 text-right">
                          ₦{Number(item.unit_price).toFixed(2)} / unit
                        </p>
                      </div>
                      <button 
                        type="button"
                        onClick={() => handleRemoveSaleItem(index)}
                        className="p-2 text-slate-400 hover:text-red-600 transition-colors"
                      >
                        <Trash2 size={18} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-6 border-t border-slate-100 flex items-center justify-between">
                <div className="text-slate-500">
                  <p className="text-xs uppercase font-bold tracking-wider">Total Amount</p>
                  <p className="text-2xl font-bold text-slate-900">₦{totalSaleAmount.toLocaleString()}</p>
                </div>
                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={() => setIsSaleModalOpen(false)}
                    className="px-6 py-2.5 bg-slate-100 text-slate-600 rounded-xl hover:bg-slate-200 transition-colors font-semibold"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting || saleItems.some(i => !i.product_id)}
                    className="px-8 py-2.5 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 transition-colors font-semibold shadow-lg shadow-indigo-200 disabled:opacity-50 flex items-center gap-2"
                  >
                    {isSubmitting && <Loader2 size={18} className="animate-spin" />}
                    Complete Sale
                  </button>
                </div>
              </div>
            </form>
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
            <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-indigo-600 text-white shadow-md">
              <div className="flex items-center gap-3">
                <Scan size={24} className="animate-pulse" />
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
                <div className="flex items-center gap-2 text-sm font-bold text-slate-705">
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
                          "p-3 rounded-2xl border transition-all flex items-center justify-between gap-4",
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
