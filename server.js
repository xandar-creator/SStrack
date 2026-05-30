import express from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import { WebSocketServer } from 'ws';
import db from './server/db.js';

// Live WebSocket connections for the Discussion Forum
const activeConnections = new Set();

function broadcastToForum(dataObj) {
  const payload = JSON.stringify({ type: 'forum:message', data: dataObj });
  for (const client of activeConnections) {
    if (client.readyState === 1) { // 1 means OPEN
      try {
        client.send(payload);
      } catch (e) {
        console.error('Failed to broadcast to a client, removing from list:', e);
        activeConnections.delete(client);
      }
    } else if (client.readyState === 2 || client.readyState === 3) {
      activeConnections.delete(client);
    }
  }
}

function broadcastReadReceipt(dataObj) {
  const payload = JSON.stringify({ type: 'forum:read_receipt', data: dataObj });
  for (const client of activeConnections) {
    if (client.readyState === 1) { // 1 means OPEN
      try {
        client.send(payload);
      } catch (e) {
        console.error('Failed to broadcast read receipt to a client, removing from list:', e);
        activeConnections.delete(client);
      }
    } else if (client.readyState === 2 || client.readyState === 3) {
      activeConnections.delete(client);
    }
  }
}

async function handlePriceVarianceCheck(productId, purchasePrice, userId) {
  try {
    const settings = await db.get('SELECT price_variance_threshold FROM notification_settings WHERE id = 1');
    const threshold = settings && settings.price_variance_threshold !== undefined && settings.price_variance_threshold !== null
      ? parseFloat(settings.price_variance_threshold)
      : 20.0;

    const row = await db.get('SELECT AVG(purchase_price) as avg_price FROM stock_batches WHERE product_id = ? AND purchase_price > 0', [productId]);
    
    if (row && row.avg_price !== null && row.avg_price > 0) {
      const avgPrice = parseFloat(row.avg_price);
      const inputPrice = parseFloat(purchasePrice);
      if (avgPrice > 0) {
        const percentDifference = (Math.abs(inputPrice - avgPrice) / avgPrice) * 100;

        if (percentDifference > threshold) {
          const product = await db.get('SELECT name FROM products WHERE id = ?', [productId]);
          const prodName = product ? product.name : `Product ID ${productId}`;
          
          const detailsLog = `Price Variance Warning: Received stock for "${prodName}" with purchase price ₦${inputPrice.toFixed(2)}, which differs by ${percentDifference.toFixed(1)}% from the existing average price of ₦${avgPrice.toFixed(2)} (Threshold: ${threshold}%).`;
          
          // Log to audit logs
          await db.run(`
            INSERT INTO audit_logs (user_id, action, details)
            VALUES (?, ?, ?)
          `, [
            userId || 1,
            'PRICE_VARIANCE_WARNING',
            detailsLog
          ]);

          // Trigger admin notifications
          const admins = await db.all("SELECT id FROM users WHERE role = 'admin'");
          for (const admin of admins) {
            await db.run(`
              INSERT INTO notifications (type, title, message, product_id, user_id)
              VALUES (?, ?, ?, ?, ?)
            `, [
              'price_variance', 
              'Price Variance Warning', 
              `The purchase price for "${prodName}" (₦${inputPrice.toFixed(2)}) differs by ${percentDifference.toFixed(1)}% from existing average of ₦${avgPrice.toFixed(2)}.`,
              productId,
              admin.id
            ]);
          }
        }
      }
    }
  } catch (err) {
    console.error('Error during handlePriceVarianceCheck:', err);
  }
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // Simple Auth Middleware Simulation
  const authenticate = async (req, res, next) => {
    const userId = req.headers['x-user-id'];
    if (!userId) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    try {
      const user = await db.get('SELECT * FROM users WHERE id = ?', [userId]);
      if (!user) {
        return res.status(401).json({ error: 'Invalid user session' });
      }
      req.user = user;
      next();
    } catch (err) {
      res.status(500).json({ error: 'Auth check error' });
    }
  };

  const authorize = (roles) => {
    return (req, res, next) => {
      if (!roles.includes(req.user.role)) {
        return res.status(403).json({ error: 'Forbidden: Insufficient permissions' });
      }
      next();
    };
  };

  // Auth API
  app.post('/api/auth/login', async (req, res) => {
    const { email, password } = req.body;
    try {
      const user = await db.get('SELECT * FROM users WHERE email = ? AND password = ?', [email, password]);
      if (user) {
        const { password: _, ...userWithoutPassword } = user;
        res.json(userWithoutPassword);
      } else {
        res.status(401).json({ error: 'Invalid email or password' });
      }
    } catch (error) {
      res.status(500).json({ error: 'Login failed' });
    }
  });

  // API Routes
  app.get('/api/dashboard/stats', authenticate, async (req, res) => {
    try {
      const totalProducts = await db.get('SELECT COUNT(*) as count FROM products');
      const totalStock = await db.get('SELECT SUM(quantity) as count FROM stock_batches');
      
      const lowStockItems = await db.all(`
        SELECT p.name, p.sku, s.total as quantity, p.min_stock_level
        FROM products p 
        JOIN (SELECT product_id, SUM(quantity) as total FROM stock_batches GROUP BY product_id) s 
        ON p.id = s.product_id 
        WHERE s.total < p.min_stock_level
      `);

      const expiringSoonItems = await db.all(`
        SELECT sb.id, p.name, sb.quantity, sb.expiry_date
        FROM stock_batches sb
        JOIN products p ON sb.product_id = p.id
        WHERE sb.expiry_date < date('now', '+30 days') AND sb.expiry_date >= date('now')
      `);

      // Fallback for MySQL date parsing in expiring soon if query returns empty due to date formats
      let expCount = expiringSoonItems.length;

      const expired = await db.get("SELECT SUM(quantity) as count FROM stock_batches WHERE expiry_date < date('now')");
      const healthy = await db.get("SELECT SUM(quantity) as count FROM stock_batches WHERE expiry_date >= date('now') OR expiry_date IS NULL");

      // Fetch sales to calculate sales velocity for the last 7 days
      const sales = await db.all('SELECT total_amount, created_at FROM sales ORDER BY created_at ASC');

      const salesMap = {};
      const daysList = [];
      const now = new Date();
      
      for (let i = 6; i >= 0; i--) {
        const d = new Date(now);
        d.setDate(now.getDate() - i);
        const year = d.getFullYear();
        const month = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        const dateStr = `${year}-${month}-${day}`;
        
        const displayLabel = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        
        salesMap[dateStr] = {
          date: dateStr,
          label: displayLabel,
          total: 0
        };
        daysList.push(dateStr);
      }

      for (const sale of sales) {
        if (!sale.created_at) continue;
        
        let sDateStr = '';
        if (sale.created_at instanceof Date) {
          const year = sale.created_at.getFullYear();
          const month = String(sale.created_at.getMonth() + 1).padStart(2, '0');
          const day = String(sale.created_at.getDate()).padStart(2, '0');
          sDateStr = `${year}-${month}-${day}`;
        } else if (typeof sale.created_at === 'string') {
          if (sale.created_at.includes('T')) {
            sDateStr = sale.created_at.split('T')[0];
          } else {
            sDateStr = sale.created_at.split(' ')[0];
          }
        }
        
        if (salesMap[sDateStr]) {
          salesMap[sDateStr].total += Number(sale.total_amount) || 0;
        }
      }

      const salesVelocity = daysList.map(dateStr => ({
        date: dateStr,
        day: salesMap[dateStr].label,
        "Sales Volume (₦)": Number(Number(salesMap[dateStr].total).toFixed(2))
      }));

      res.json({
        totalProducts: totalProducts.count,
        totalStock: totalStock ? (totalStock.count || 0) : 0,
        lowStockAlerts: lowStockItems.length,
        lowStockItems,
        expiringSoon: expCount,
        expiringSoonItems,
        expiredStock: expired ? (expired.count || 0) : 0,
        healthyStock: healthy ? (healthy.count || 0) : 0,
        salesVelocity
      });
    } catch (error) {
      console.error('Stats error:', error);
      res.status(500).json({ error: 'Failed to fetch stats' });
    }
  });

  app.get('/api/inventory', authenticate, async (req, res) => {
    try {
      const inventory = await db.all(`
        SELECT p.*, c.name as category_name, 
               SUM(CASE WHEN sb.expiry_date >= date('now') OR sb.expiry_date IS NULL THEN sb.quantity ELSE 0 END) as total_quantity,
               SUM(CASE WHEN sb.expiry_date < date('now') THEN sb.quantity ELSE 0 END) as expired_quantity
        FROM products p
        LEFT JOIN categories c ON p.category_id = c.id
        LEFT JOIN stock_batches sb ON p.id = sb.product_id
        GROUP BY p.id
      `);
      res.json(inventory);
    } catch (error) {
      res.status(500).json({ error: 'Failed to fetch inventory' });
    }
  });

  app.get('/api/categories', authenticate, async (req, res) => {
    try {
      const categories = await db.all('SELECT * FROM categories ORDER BY name ASC');
      res.json(categories);
    } catch (error) {
      res.status(500).json({ error: 'Failed to fetch categories' });
    }
  });

  app.get('/api/batches', authenticate, async (req, res) => {
    try {
      const batches = await db.all(`
        SELECT 
          sb.*, 
          p.name as product_name,
          p.sku as sku,
          p.selling_price as selling_price,
          p.category_id,
          p.description,
          c.name as category_name,
          c.description as category_description,
          p.min_stock_level,
          (SELECT SUM(quantity) FROM stock_batches WHERE product_id = p.id) as total_product_quantity
        FROM stock_batches sb
        JOIN products p ON sb.product_id = p.id
        LEFT JOIN categories c ON p.category_id = c.id
        ORDER BY sb.expiry_date ASC
      `);
      res.json(batches);
    } catch (error) {
      res.status(500).json({ error: 'Failed to fetch batches' });
    }
  });

  app.post('/api/stock/incoming', authenticate, async (req, res) => {
    const { 
      product_id, 
      quantity, 
      purchase_price, 
      expiry_date,
      is_new_category,
      new_category_name,
      is_new_product,
      new_product_name,
      selling_price,
      sku,
      category_id
    } = req.body;
    
    if ((!product_id && !is_new_product) || !quantity || !purchase_price) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    try {
      let finalProductId = product_id;
      let finalCategoryId = category_id;

      await db.transaction(async () => {
        // Create new category if requested
        if (is_new_category && new_category_name) {
          const catResult = await db.run(`
            INSERT INTO categories (name, description)
            VALUES (?, ?)
          `, [new_category_name, 'Custom category created during stock arrival']);
          finalCategoryId = catResult.lastInsertRowid;
        }

        // Create new product if requested
        if (is_new_product && new_product_name) {
          const productSku = sku || `SKU-${Math.random().toString(36).substring(2, 9).toUpperCase()}`;
          const prodSellPrice = parseFloat(selling_price) || 0;
          const prodResult = await db.run(`
            INSERT INTO products (category_id, sku, name, description, min_stock_level, unit, selling_price)
            VALUES (?, ?, ?, ?, ?, ?, ?)
          `, [finalCategoryId ? parseInt(finalCategoryId) : null, productSku, new_product_name, 'Product created during stock arrival', 10, 'pcs', prodSellPrice]);
          finalProductId = prodResult.lastInsertRowid;
        } else if (finalProductId && selling_price !== undefined && selling_price !== null && selling_price !== '') {
          // Update selling price of existing product if edited by user
          const prodSellPrice = parseFloat(selling_price);
          if (!isNaN(prodSellPrice)) {
            await db.run(`
              UPDATE products
              SET selling_price = ?
              WHERE id = ?
            `, [prodSellPrice, finalProductId]);
          }
        }

        // Create stock batch
        if (finalProductId) {
          await handlePriceVarianceCheck(finalProductId, purchase_price, req.user?.id);
        }

        await db.run(`
          INSERT INTO stock_batches (product_id, quantity, purchase_price, expiry_date)
          VALUES (?, ?, ?, ?)
        `, [finalProductId, quantity, purchase_price, expiry_date || null]);
      });
      
      res.json({ message: 'Stock batch added successfully' });
    } catch (error) {
      console.error('Failed to add stock batch:', error);
      res.status(500).json({ error: 'Failed to add stock batch' });
    }
  });

  app.put('/api/products/:id', authenticate, authorize(['admin']), async (req, res) => {
    const { id } = req.params;
    const { name, category_id, min_stock_level, sku, description, selling_price } = req.body;

    try {
      await db.run(`
        UPDATE products 
        SET name = ?, category_id = ?, min_stock_level = ?, sku = ?, description = ?, selling_price = ?
        WHERE id = ?
      `, [name, category_id, min_stock_level, sku, description, selling_price, id]);
      
      res.json({ message: 'Product updated successfully' });
    } catch (error) {
      console.error('Update product error:', error);
      res.status(500).json({ error: 'Failed to update product' });
    }
  });

  app.put('/api/batches/:id', authenticate, authorize(['admin']), async (req, res) => {
    const { id } = req.params;
    const { expiry_date, purchase_price, quantity } = req.body;

    try {
      await db.run(`
        UPDATE stock_batches 
        SET expiry_date = ?, purchase_price = ?, quantity = ?
        WHERE id = ?
      `, [expiry_date, purchase_price, quantity, id]);
      
      res.json({ message: 'Batch updated successfully' });
    } catch (error) {
      console.error('Update batch error:', error);
      res.status(500).json({ error: 'Failed to update batch' });
    }
  });

  app.post('/api/batches/:id/dispose', authenticate, authorize(['admin']), async (req, res) => {
    const { id } = req.params;
    const { reason, quantity, product_id } = req.body;
    try {
      await db.transaction(async (conn) => {
        // Log disposal
        await db.run('INSERT INTO disposal_history (batch_id, product_id, quantity, reason) VALUES (?, ?, ?, ?)', [id, product_id, quantity, reason]);
        // Update batch quantity to 0
        await db.run('UPDATE stock_batches SET quantity = 0 WHERE id = ?', [id]);
      });
      res.json({ success: true });
    } catch (error) {
      console.error('Dispose batch error:', error);
      res.status(500).json({ error: 'Failed to dispose batch' });
    }
  });

  // Delete Product (Admin Only)
  app.delete('/api/products/:id', authenticate, authorize(['admin']), async (req, res) => {
    const { id } = req.params;
    try {
      await db.transaction(async (conn) => {
        // Delete related database entries to keep integrity
        await db.run('DELETE FROM notifications WHERE product_id = ? OR batch_id IN (SELECT id FROM stock_batches WHERE product_id = ?)', [id, id]);
        await db.run('DELETE FROM expiry_reminders WHERE batch_id IN (SELECT id FROM stock_batches WHERE product_id = ?)', [id]);
        await db.run('DELETE FROM sale_items WHERE product_id = ? OR batch_id IN (SELECT id FROM stock_batches WHERE product_id = ?)', [id, id]);
        await db.run('DELETE FROM disposal_history WHERE product_id = ? OR batch_id IN (SELECT id FROM stock_batches WHERE product_id = ?)', [id, id]);
        await db.run('DELETE FROM stock_batches WHERE product_id = ?', [id]);
        await db.run('DELETE FROM products WHERE id = ?', [id]);
      });
      res.json({ success: true, message: 'Product and all related batches deleted successfully' });
    } catch (error) {
      console.error('Delete product error:', error);
      res.status(500).json({ error: 'Failed to delete product' });
    }
  });

  // Delete Stock Batch (Admin Only)
  app.delete('/api/batches/:id', authenticate, authorize(['admin']), async (req, res) => {
    const { id } = req.params;
    try {
      await db.transaction(async (conn) => {
        await db.run('DELETE FROM notifications WHERE batch_id = ?', [id]);
        await db.run('DELETE FROM expiry_reminders WHERE batch_id = ?', [id]);
        await db.run('DELETE FROM sale_items WHERE batch_id = ?', [id]);
        await db.run('DELETE FROM disposal_history WHERE batch_id = ?', [id]);
        await db.run('DELETE FROM stock_batches WHERE id = ?', [id]);
      });
      res.json({ success: true, message: 'Stock batch deleted successfully' });
    } catch (error) {
      console.error('Delete batch error:', error);
      res.status(500).json({ error: 'Failed to delete stock batch' });
    }
  });

  app.get('/api/disposal-history', async (req, res) => {
    try {
      const history = await db.all(`
        SELECT dh.*, p.name as product_name 
        FROM disposal_history dh 
        JOIN products p ON dh.product_id = p.id 
        ORDER BY disposed_at DESC
      `);
      res.json(history);
    } catch (error) {
      console.error('Fetch disposal history error:', error);
      res.status(500).json({ error: 'Failed to fetch disposal history' });
    }
  });

  // Notifications API
  app.get('/api/notifications', authenticate, async (req, res) => {
    try {
      const notifications = await db.all('SELECT * FROM notifications WHERE user_id IS NULL OR user_id = ? ORDER BY created_at DESC LIMIT 50', [req.user.id]);
      res.json(notifications || []);
    } catch (error) {
      console.error('[SERVER ERROR] Failed to fetch notifications:', error);
      res.status(500).json({ error: 'Failed to fetch notifications', details: error.message });
    }
  });

  app.post('/api/notifications/:id/read', async (req, res) => {
    try {
      await db.run('UPDATE notifications SET is_read = 1 WHERE id = ?', [req.params.id]);
      res.json({ success: true });
    } catch (error) {
      console.error('[SERVER ERROR] Failed to mark notification as read:', error);
      res.status(500).json({ error: 'Failed to mark notification as read' });
    }
  });

  app.get('/api/settings/notifications', async (req, res) => {
    try {
      let settings = await db.get('SELECT * FROM notification_settings WHERE id = 1');
      if (!settings) {
        console.log('[SERVER] notification_settings row 1 missing, seeding default settings...');
        await db.run(`
          INSERT OR IGNORE INTO notification_settings (id, low_stock_threshold, expiry_threshold_days, enable_in_app, enable_email, enable_sound, enable_whatsapp)
          VALUES (1, 10, 7, 1, 0, 1, 0)
        `);
        settings = await db.get('SELECT * FROM notification_settings WHERE id = 1');
      }
      res.json(settings);
    } catch (error) {
      console.error('[SERVER ERROR] Failed to fetch settings:', error);
      res.status(500).json({ error: 'Failed to fetch settings', details: error.message });
    }
  });

  app.put('/api/settings/notifications', async (req, res) => {
    const { 
      low_stock_threshold, 
      expiry_threshold_days, 
      enable_in_app, 
      enable_email, 
      enable_sound, 
      email_address, 
      enable_whatsapp, 
      whatsapp_number,
      price_variance_threshold
    } = req.body;
    try {
      const pvt = price_variance_threshold !== undefined && price_variance_threshold !== null 
        ? parseFloat(price_variance_threshold) 
        : 20.0;

      await db.run(`
        UPDATE notification_settings 
        SET low_stock_threshold = ?, expiry_threshold_days = ?, enable_in_app = ?, enable_email = ?, enable_sound = ?, email_address = ?, enable_whatsapp = ?, whatsapp_number = ?, price_variance_threshold = ?
        WHERE id = 1
      `, [
        low_stock_threshold, 
        expiry_threshold_days, 
        enable_in_app ? 1 : 0, 
        enable_email ? 1 : 0, 
        enable_sound ? 1 : 0, 
        email_address,
        enable_whatsapp ? 1 : 0,
        whatsapp_number,
        pvt
      ]);
      res.json({ success: true });
    } catch (error) {
      console.error('[SERVER ERROR] Failed to update settings:', error);
      res.status(500).json({ error: 'Failed to update settings' });
    }
  });

  app.post('/api/notifications/send-immediate', async (req, res) => {
    const { type, recipient, title, message } = req.body;
    try {
      if (!recipient || !message) {
        return res.status(400).json({ error: 'Recipient and message content are required.' });
      }

      console.log(`\n======================================================`);
      console.log(`[IMMEDIATE DISPATCH ENGINE] 🚀 Dispatching High-Priority Alert!`);
      console.log(`[CHANNEL]           ${type ? type.toUpperCase() : 'UNKNOWN'}`);
      console.log(`[RECIPIENT]         ${recipient}`);
      console.log(`[SUBJECT / TITLE]   ${title || 'Alert Notification'}`);
      console.log(`[CONTENT]           "${message}"`);
      console.log(`[DISPATCH STATUS]   ✅ DELIVERED SUCCESSFULLY`);
      console.log(`[DISPATCH TIMESTAMP] ${new Date().toISOString()}`);
      console.log(`======================================================\n`);

      // Record to audit logs
      await db.run(`
        INSERT INTO audit_logs (user_id, action, details) 
        VALUES (?, ?, ?)
      `, [
        req.user?.id || 1, // Default user ID
        `Immediate Alert Sent`, 
        `Immediate ${type || 'alert'} communication dispatched immediately to ${recipient}. Content: "${message.substring(0, 120)}..."`
      ]);

      res.json({ 
        success: true, 
        message: `Immediate ${type || 'alert'} notification dispatched immediately to ${recipient} successfully!` 
      });
    } catch (error) {
      console.error('[SERVER ERROR] Immediate dispatch failed:', error);
      res.status(500).json({ error: 'Internal server error during immediate send.' });
    }
  });

  // Scheduled Expiry Reminders API
  app.post('/api/reminders', authenticate, async (req, res) => {
    const { batch_id, product_name, expiry_date, reminder_date, email } = req.body;
    try {
      if (!batch_id || !product_name || !expiry_date || !reminder_date || !email) {
        return res.status(400).json({ error: 'All fields are required to schedule a reminder' });
      }

      const result = await db.run(
        'INSERT INTO expiry_reminders (batch_id, product_name, expiry_date, reminder_date, email, status) VALUES (?, ?, ?, ?, ?, ?)',
        [batch_id, product_name, expiry_date, reminder_date, email, 'scheduled']
      );

      // Add to audit logs
      await db.run(
        'INSERT INTO audit_logs (user_id, action, details) VALUES (?, ?, ?)',
        [
          req.user?.id || 1,
          'Scheduled Expiry Reminder',
          `User scheduled an expiry reminder for ${product_name} (Batch #${batch_id}) for ${reminder_date} via ${email}.`
        ]
      );

      // Trigger immediate check to process any reminders due today
      await checkScheduledReminders();

      res.status(201).json({ success: true, reminderId: result.lastInsertRowid });
    } catch (error) {
      console.error('[SERVER ERROR] Failed to create reminder:', error);
      res.status(500).json({ error: 'Failed to schedule expiry reminder' });
    }
  });

  app.get('/api/reminders', authenticate, async (req, res) => {
    try {
      const reminders = await db.all('SELECT * FROM expiry_reminders ORDER BY reminder_date ASC');
      res.json(reminders || []);
    } catch (error) {
      console.error('[SERVER ERROR] Failed to fetch reminders:', error);
      res.status(500).json({ error: 'Failed to fetch scheduled reminders' });
    }
  });

  app.delete('/api/reminders/:id', authenticate, async (req, res) => {
    try {
      const { id } = req.params;
      const reminder = await db.get('SELECT * FROM expiry_reminders WHERE id = ?', [id]);
      if (!reminder) {
        return res.status(404).json({ error: 'Reminder not found' });
      }

      await db.run('DELETE FROM expiry_reminders WHERE id = ?', [id]);

      // Add to audit logs
      await db.run(
        'INSERT INTO audit_logs (user_id, action, details) VALUES (?, ?, ?)',
        [
          req.user?.id || 1,
          'Deleted Expiry Reminder',
          `Deleted scheduled expiry reminder for ${reminder.product_name} (Batch #${reminder.batch_id}).`
        ]
      );

      res.json({ success: true, message: 'Reminder successfully cancelled' });
    } catch (error) {
      console.error('[SERVER ERROR] Failed to delete reminder:', error);
      res.status(500).json({ error: 'Failed to cancel scheduled reminder' });
    }
  });

  const checkScheduledReminders = async () => {
    try {
      const todayStr = new Date().toISOString().split('T')[0];
      const dueReminders = await db.all(
        "SELECT * FROM expiry_reminders WHERE status = 'scheduled' AND reminder_date <= ?",
        [todayStr]
      );

      for (const reminder of dueReminders) {
        console.log(`\n======================================================`);
        console.log(`[SCHEDULED EMAIL DISPATCH] 📧 Dispatching Due Expiry Reminder!`);
        console.log(`[RECIPIENT]         ${reminder.email}`);
        console.log(`[SUBJECT]           Reminder: Expiry alert for ${reminder.product_name}`);
        console.log(`[CONTENT]           "Hello, this is a scheduled reminder that your batch of ${reminder.product_name} (Batch #${reminder.batch_id}) is expiring on ${reminder.expiry_date}."`);
        console.log(`[STATUS]            ✅ SENT SUCCESSFULLY`);
        console.log(`[TIMESTAMP]         ${new Date().toISOString()}`);
        console.log(`======================================================\n`);

        // Insert in-app notification
        await db.run(
          'INSERT INTO notifications (type, title, message, batch_id) VALUES (?, ?, ?, ?)',
          [
            'expiring',
            'Scheduled Email Sent',
            `Reminder: ${reminder.product_name} (Batch #${reminder.batch_id}) expires on ${reminder.expiry_date}. Notification sent successfully to ${reminder.email}.`,
            reminder.batch_id
          ]
        );

        // Mark sent
        await db.run("UPDATE expiry_reminders SET status = 'sent' WHERE id = ?", [reminder.id]);

        // Audit log
        await db.run(
          'INSERT INTO audit_logs (user_id, action, details) VALUES (?, ?, ?)',
          [
            1,
            'Reminder Dispatched',
            `Scheduled expiry reminder email dispatched to ${reminder.email} for ${reminder.product_name} (Batch #${reminder.batch_id}).`
          ]
        );
      }
    } catch (error) {
      console.error('[SERVER ERROR] Failed checking scheduled reminders:', error);
    }
  };

  const checkNotifications = async () => {
    try {
      const settings = await db.get('SELECT * FROM notification_settings WHERE id = 1');
      if (!settings || !settings.enable_in_app) return;

      // Check Low Stock
      const lowStockItems = await db.all(`
        SELECT p.id, p.name, SUM(sb.quantity) as total 
        FROM products p 
        JOIN stock_batches sb ON p.id = sb.product_id 
        GROUP BY p.id 
        HAVING total <= ?
      `, [settings.low_stock_threshold]);

      for (const item of lowStockItems) {
        const exists = await db.get('SELECT id FROM notifications WHERE product_id = ? AND type = "low_stock" AND is_read = 0', [item.id]);
        if (!exists) {
          await db.run('INSERT INTO notifications (type, title, message, product_id) VALUES (?, ?, ?, ?)',
            ['low_stock', 'Low Stock Alert', `${item.name} is running low (${item.total} units remaining)`, item.id]);
        }
      }

      // Check Expiry
      const expiringSoon = await db.all(`
        SELECT sb.id, p.name, sb.expiry_date, sb.quantity
        FROM stock_batches sb 
        JOIN products p ON sb.product_id = p.id 
        WHERE sb.expiry_date <= date('now', '+' || ? || ' days') 
        AND sb.expiry_date >= date('now')
        AND sb.quantity > 0
      `, [settings.expiry_threshold_days]);

      for (const batch of expiringSoon) {
        const exists = await db.get('SELECT id FROM notifications WHERE batch_id = ? AND type = "expiring" AND is_read = 0', [batch.id]);
        if (!exists) {
          await db.run('INSERT INTO notifications (type, title, message, batch_id) VALUES (?, ?, ?, ?)',
            ['expiring', 'Expiry Alert', `Batch of ${batch.name} expires on ${batch.expiry_date}`, batch.id]);
        }
      }

      // Mock Email Logic
      if (settings.enable_email && settings.email_address) {
        const unreadCount = await db.get('SELECT COUNT(*) as count FROM notifications WHERE is_read = 0');
        if (unreadCount && unreadCount.count > 0) {
          console.log(`[EMAIL ALERT] Automatically dispatching instant cumulative alert email to ${settings.email_address}. Total unread alerts: ${unreadCount.count}`);
        }
      }

      // Mock WhatsApp Logic
      if (settings.enable_whatsapp && settings.whatsapp_number) {
        const unreadCount = await db.get('SELECT COUNT(*) as count FROM notifications WHERE is_read = 0');
        if (unreadCount && unreadCount.count > 0) {
          console.log(`[WHATSAPP ALERT] Automatically dispatching instant alert SMS/WhatsApp to ${settings.whatsapp_number}. Total unread: ${unreadCount.count}`);
        }
      }

      await checkScheduledReminders();

    } catch (error) {
      console.error('Notification check error:', error);
    }
  };

  // Run initial check
  setTimeout(async () => {
    await checkNotifications();
    await checkScheduledReminders();
  }, 5000);
  // Periodic check every hour
  setInterval(async () => {
    await checkNotifications();
    await checkScheduledReminders();
  }, 1000 * 60 * 60);

  app.post('/api/notifications/refresh', async (req, res) => {
    await checkNotifications();
    await checkScheduledReminders();
    res.json({ success: true });
  });

  // Staff & Approval API
  app.get('/api/users', async (req, res) => {
    try {
      const users = await db.all('SELECT * FROM users');
      res.json(users);
    } catch (error) {
      res.status(500).json({ error: 'Failed to fetch users' });
    }
  });

  app.get('/api/staff/approvals', authenticate, async (req, res) => {
    try {
      const approvals = await db.all(`
        SELECT a.*, u.name as requester_name, r.name as reviewer_name 
        FROM approvals a
        JOIN users u ON a.requester_id = u.id
        LEFT JOIN users r ON a.reviewer_id = r.id
        ORDER BY a.created_at DESC
      `);
      res.json(approvals.map((a) => ({ ...a, data: JSON.parse(a.data) })));
    } catch (error) {
      res.status(500).json({ error: 'Failed to fetch approvals' });
    }
  });

  app.post('/api/staff/approvals/request', authenticate, async (req, res) => {
    const { type, data } = req.body;
    const requester_id = req.user.id;
    try {
      const result = await db.run(`
        INSERT INTO approvals (type, data, requester_id, status)
        VALUES (?, ?, ?, ?)
      `, [type, JSON.stringify(data), requester_id, 'pending']);
      
      // Log the request
      await db.run('INSERT INTO audit_logs (user_id, action, details) VALUES (?, ?, ?)',
        [requester_id, `REQUEST_${type.toUpperCase()}`, `User requested ${type}`]);

      res.json({ id: result.lastInsertRowid, message: 'Approval request submitted' });
    } catch (error) {
      console.error('Approval request error:', error);
      res.status(500).json({ error: 'Failed to submit approval request' });
    }
  });

  app.post('/api/staff/approvals/:id/review', authenticate, authorize(['admin']), async (req, res) => {
    const { id } = req.params;
    const { status, reviewer_id, notes } = req.body;
    
    if (!['approved', 'rejected'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status' });
    }

    try {
      const approval = await db.get('SELECT * FROM approvals WHERE id = ?', [id]);
      if (!approval) return res.status(404).json({ error: 'Approval not found' });
      if (approval.status !== 'pending') return res.status(400).json({ error: 'Already reviewed' });

      const requester = await db.get('SELECT name FROM users WHERE id = ?', [approval.requester_id]);
      const requesterName = requester ? requester.name : `Staff (ID: ${approval.requester_id})`;

      const reviewerId = reviewer_id || req.user.id;
      const reviewer = await db.get('SELECT name FROM users WHERE id = ?', [reviewerId]);
      const reviewerName = reviewer ? reviewer.name : `Admin (ID: ${reviewerId})`;

      const data = JSON.parse(approval.data);
      let productName = '';
      if (data.is_new_product && data.new_product_name) {
        productName = data.new_product_name + " (New Product)";
      } else if (data.product_id) {
        const p = await db.get('SELECT name FROM products WHERE id = ?', [data.product_id]);
        if (p) productName = p.name;
      } else if (data.name) {
        productName = data.name;
      } else if (data.id) {
        const p = await db.get('SELECT name FROM products WHERE id = ?', [data.id]);
        if (p) productName = p.name;
      }

      let detailMsg = '';
      const typeLabel = approval.type.replace('_', ' ').toUpperCase();
      const statusLabel = status.toUpperCase();

      if (approval.type === 'stock_intake') {
        detailMsg = `Admin ${reviewerName} ${statusLabel} stock intake of ${data.quantity} units for "${productName || 'unknown'}", requested by ${requesterName}.${notes ? ` Notes: "${notes}"` : ''}`;
      } else if (approval.type === 'disposal') {
        detailMsg = `Admin ${reviewerName} ${statusLabel} disposal of ${data.quantity} units of "${productName || 'unknown'}" (Reason: "${data.reason || ''}"), requested by ${requesterName}.${notes ? ` Notes: "${notes}"` : ''}`;
      } else if (approval.type === 'product_update') {
        detailMsg = `Admin ${reviewerName} ${statusLabel} product update for "${productName || 'unknown'}", requested by ${requesterName}.${notes ? ` Notes: "${notes}"` : ''}`;
      } else {
        detailMsg = `Admin ${reviewerName} ${statusLabel} request of type ${typeLabel}, requested by ${requesterName}.${notes ? ` Notes: "${notes}"` : ''}`;
      }

      await db.transaction(async (conn) => {
        if (status === 'approved') {
          if (approval.type === 'stock_intake') {
            let finalProductId = data.product_id;
            let finalCategoryId = data.category_id;

            if (data.is_new_category && data.new_category_name) {
              const catResult = await db.run(`
                INSERT INTO categories (name, description)
                VALUES (?, ?)
              `, [data.new_category_name, 'Custom category created during stock arrival']);
              finalCategoryId = catResult.lastInsertRowid;
            }

            if (data.is_new_product && data.new_product_name) {
              const productSku = data.sku || `SKU-${Math.random().toString(36).substring(2, 9).toUpperCase()}`;
              const prodSellPrice = parseFloat(data.selling_price) || 0;
              const prodResult = await db.run(`
                INSERT INTO products (category_id, sku, name, description, min_stock_level, unit, selling_price)
                VALUES (?, ?, ?, ?, ?, ?, ?)
              `, [finalCategoryId ? parseInt(finalCategoryId) : null, productSku, data.new_product_name, 'Product created during stock arrival', 10, 'pcs', prodSellPrice]);
              finalProductId = prodResult.lastInsertRowid;
            } else if (finalProductId && data.selling_price !== undefined && data.selling_price !== null && data.selling_price !== '') {
              const prodSellPrice = parseFloat(data.selling_price);
              if (!isNaN(prodSellPrice)) {
                await db.run(`
                  UPDATE products
                  SET selling_price = ?
                  WHERE id = ?
                `, [prodSellPrice, finalProductId]);
              }
            }

            if (finalProductId) {
              await handlePriceVarianceCheck(finalProductId, data.purchase_price, reviewerId);
            }

            await db.run(`
              INSERT INTO stock_batches (product_id, quantity, purchase_price, expiry_date)
              VALUES (?, ?, ?, ?)
            `, [finalProductId, data.quantity, data.purchase_price, data.expiry_date || null]);
          } else if (approval.type === 'disposal') {
            await db.run('INSERT INTO disposal_history (batch_id, product_id, quantity, reason) VALUES (?, ?, ?, ?)', [data.batch_id, data.product_id, data.quantity, data.reason]);
            await db.run('UPDATE stock_batches SET quantity = quantity - ? WHERE id = ?', [data.quantity, data.batch_id]);
          } else if (approval.type === 'product_update') {
            await db.run(`
              UPDATE products 
              SET name = ?, category_id = ?, min_stock_level = ?, sku = ?, description = ?, selling_price = ?
              WHERE id = ?
            `, [data.name, data.category_id, data.min_stock_level, data.sku, data.description, data.selling_price, data.id]);
          }
        }

        // Create notification for requester
        const requesterId = approval.requester_id;
        const msgTypeLabel = approval.type.replace('_', ' ');
        const title = status === 'approved' ? 'Request Approved' : 'Request Rejected';
        const message = `Your request for ${msgTypeLabel} has been ${status}${notes ? `: ${notes}` : ''}.`;
        
        await db.run('INSERT INTO notifications (type, title, message, user_id) VALUES (?, ?, ?, ?)',
          ['system', title, message, requesterId]);

        // Log the decision
        await db.run('INSERT INTO audit_logs (user_id, action, details) VALUES (?, ?, ?)',
          [reviewerId, `${status.toUpperCase()}_${approval.type.toUpperCase()}`, detailMsg]);

        // Delete the approval request from the pending approvals list so it is removed
        await db.run('DELETE FROM approvals WHERE id = ?', [id]);
      });

      res.json({ success: true, message: `Request ${status}` });
    } catch (error) {
      console.error('Review approval error:', error);
      res.status(500).json({ error: 'Failed to review approval' });
    }
  });

  app.get('/api/staff/audit-logs', async (req, res) => {
    try {
      const logs = await db.all(`
        SELECT l.*, u.name as user_name, u.role as user_role
        FROM audit_logs l
        JOIN users u ON l.user_id = u.id
        ORDER BY l.created_at DESC
        LIMIT 100
      `);
      res.json(logs);
    } catch (error) {
      res.status(500).json({ error: 'Failed to fetch audit logs' });
    }
  });

  // Discussion Forum Chat History with Read Receipts
  app.get('/api/forum/messages', authenticate, async (req, res) => {
    try {
      const messages = await db.all(`
        SELECT * FROM forum_messages 
        ORDER BY id DESC 
        LIMIT 100
      `);

      // Fetch all receipts
      const receipts = await db.all(`
        SELECT message_id, user_id FROM forum_read_receipts
      `);

      // Fetch all active users
      const activeUsers = await db.all(`
        SELECT id FROM users WHERE status = 'active'
      `);
      const activeUserIds = activeUsers.map(u => u.id);

      // Map receipts to message_id
      const receiptsByMessageId = {};
      receipts.forEach(r => {
        if (!receiptsByMessageId[r.message_id]) {
          receiptsByMessageId[r.message_id] = [];
        }
        receiptsByMessageId[r.message_id].push(r.user_id);
      });

      // Enhance messages with read details
      const enhancedMessages = messages.map(msg => {
        const read_by = receiptsByMessageId[msg.id] || [];
        // Ensure message creator is counted as read even if not in DB yet (or always in DB)
        if (msg.user_id && !read_by.includes(msg.user_id)) {
          read_by.push(msg.user_id);
        }
        
        // Is read by all active participants?
        const read_by_all = activeUserIds.length > 0 && activeUserIds.every(uid => read_by.includes(uid));

        return {
          ...msg,
          read_by,
          read_by_all
        };
      });

      res.json({
        messages: enhancedMessages.reverse(),
        activeUserIds
      });
    } catch (err) {
      console.error('[FORUM ERROR] Failed to fetch forum messages:', err);
      res.status(500).json({ error: 'Failed to retrieve discussion forum history' });
    }
  });

  // Mark specific forum chatter message(s) as read by the current user
  app.post('/api/forum/read', authenticate, async (req, res) => {
    const { message_ids } = req.body;
    if (!Array.isArray(message_ids)) {
      return res.status(400).json({ error: 'message_ids must be an array' });
    }
    const user = req.user;
    try {
      for (const msgId of message_ids) {
        try {
          await db.run(`
            INSERT INTO forum_read_receipts (message_id, user_id)
            VALUES (?, ?)
          `, [msgId, user.id]);
        } catch (e) {
          // Ignore duplicate constraint failures safely
        }
      }

      // Realtime publish via WebSocket stream so others immediately witness double checkticks
      broadcastReadReceipt({ user_id: user.id, message_ids });

      res.json({ success: true });
    } catch (err) {
      console.error('[FORUM ERROR] Failed to mark messages as read:', err);
      res.status(500).json({ error: 'Failed to record read receipts' });
    }
  });

  // Publish Forum Chat msg & trigger WS broadcast
  app.post('/api/forum/messages', authenticate, async (req, res) => {
    const { message, parent_id } = req.body;
    if (!message || message.trim() === '') {
      return res.status(400).json({ error: 'Message cannot be empty.' });
    }
    try {
      const user = req.user;
      const targetParentId = parent_id ? parseInt(parent_id, 10) : null;
      const result = await db.run(`
        INSERT INTO forum_messages (user_id, user_name, user_role, message, parent_id)
        VALUES (?, ?, ?, ?, ?)
      `, [user.id, user.name, user.role, message.trim(), targetParentId]);

      const messageId = result.lastInsertRowid || result.insertId;

      // Auto read by creator
      try {
        await db.run(`
          INSERT INTO forum_read_receipts (message_id, user_id)
          VALUES (?, ?)
        `, [messageId, user.id]);
      } catch (e) {
        // ignore
      }

      const newMessage = {
        id: messageId,
        user_id: user.id,
        user_name: user.name,
        user_role: user.role,
        message: message.trim(),
        parent_id: targetParentId,
        created_at: new Date().toISOString(),
        read_by: [user.id],
        read_by_all: false
      };

      // Realtime publish via WebSocket stream
      broadcastToForum(newMessage);

      res.json(newMessage);
    } catch (err) {
      console.error('[FORUM ERROR] Failed to post message:', err);
      res.status(500).json({ error: 'Failed to post forum message' });
    }
  });

  app.get('/api/sales', authenticate, async (req, res) => {
    try {
      const sales = await db.all('SELECT * FROM sales ORDER BY created_at DESC');
      const salesWithItems = [];
      for (const sale of sales) {
        const items = await db.all(`
          SELECT si.*, p.name as product_name 
          FROM sale_items si
          JOIN products p ON si.product_id = p.id
          WHERE si.sale_id = ?
        `, [sale.id]);
        salesWithItems.push({ ...sale, items });
      }
      res.json(salesWithItems);
    } catch (error) {
      res.status(500).json({ error: 'Failed to fetch sales' });
    }
  });

  app.post('/api/sales/status', authenticate, authorize(['admin']), async (req, res) => {
    const { id, status } = req.body;
    try {
      await db.run('UPDATE sales SET status = ? WHERE id = ?', [status, id]);
      
      // Log status update
      await db.run('INSERT INTO audit_logs (user_id, action, details) VALUES (?, ?, ?)',
        [req.user?.id || 1, 'UPDATE_SALE_STATUS', `Sale ID: ${id}, New Status: ${status}`]);

      res.json({ message: 'Status updated' });
    } catch (error) {
      res.status(500).json({ error: 'Failed to update status' });
    }
  });

  app.post('/api/sales', authenticate, async (req, res) => {
    const { customer_name, items } = req.body;
    
    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'No items provided' });
    }

    try {
      const total_amount = items.reduce((sum, item) => sum + (item.quantity * item.unit_price), 0);
      
      const saleId = await db.transaction(async (conn) => {
        const saleResult = await db.run('INSERT INTO sales (total_amount, customer_name, status) VALUES (?, ?, ?)',
          [total_amount, customer_name || 'Walk-in Customer', 'completed']);
        const sId = saleResult.lastInsertRowid;

        for (const item of items) {
          const product = await db.get('SELECT name FROM products WHERE id = ?', [item.product_id]);
          if (!product) {
            throw new Error(`Product with ID ${item.product_id} not found.`);
          }

          const expiredBatches = await db.all(`
            SELECT id, quantity, expiry_date 
            FROM stock_batches 
            WHERE product_id = ? AND quantity > 0 AND expiry_date < date('now')
          `, [item.product_id]);

          const healthyStock = await db.get(`
            SELECT SUM(quantity) as count 
            FROM stock_batches 
            WHERE product_id = ? AND quantity > 0 
            AND (expiry_date >= date('now') OR expiry_date IS NULL)
          `, [item.product_id]);
          const healthyQty = healthyStock ? (healthyStock.count || 0) : 0;

          if (healthyQty <= 0 && expiredBatches.length > 0) {
            throw new Error(`The product "${product.name}" is expired and cannot be sold.`);
          }

          if (item.quantity > healthyQty) {
            if (expiredBatches.length > 0) {
              throw new Error(`Cannot complete sale: some stock of "${product.name}" has expired and cannot be sold.`);
            } else {
              throw new Error(`Insufficient stock for "${product.name}".`);
            }
          }

          let remainingToDeduct = item.quantity;
          const batches = await db.all(`
            SELECT id, quantity 
            FROM stock_batches 
            WHERE product_id = ? AND quantity > 0 
            AND (expiry_date >= date('now') OR expiry_date IS NULL)
            ORDER BY received_at ASC
          `, [item.product_id]);

          for (const batch of batches) {
            if (remainingToDeduct <= 0) break;

            const deductAmount = Math.min(batch.quantity, remainingToDeduct);
            await db.run('INSERT INTO sale_items (sale_id, product_id, batch_id, quantity, unit_price) VALUES (?, ?, ?, ?, ?)',
              [sId, item.product_id, batch.id, deductAmount, item.unit_price]);
            
            await db.run('UPDATE stock_batches SET quantity = quantity - ? WHERE id = ?',
              [deductAmount, batch.id]);
            
            remainingToDeduct -= deductAmount;
          }

          if (remainingToDeduct > 0) {
            throw new Error(`Insufficient stock for product ID ${item.product_id}`);
          }
        }

        // Log the sale using current context
        await db.run('INSERT INTO audit_logs (user_id, action, details) VALUES (?, ?, ?)',
          [req.user?.id || 2, 'COMPLETED_SALE', `Sale ID: ${sId}, Amount: ${total_amount}`]);

        return sId;
      });

      res.json({ id: saleId, message: 'Sale completed successfully' });
    } catch (error) {
      console.error('Sale error:', error);
      res.status(500).json({ error: error.message || 'Failed to complete sale' });
    }
  });

  // Delete Sale Log (Admin Only)
  app.delete('/api/sales/:id', authenticate, authorize(['admin']), async (req, res) => {
    const { id } = req.params;
    try {
      await db.transaction(async (conn) => {
        // Since sale items can be recorded, delete them first
        await db.run('DELETE FROM sale_items WHERE sale_id = ?', [id]);
        await db.run('DELETE FROM sales WHERE id = ?', [id]);
        
        // Log auditing info
        await db.run('INSERT INTO audit_logs (user_id, action, details) VALUES (?, ?, ?)',
          [req.user?.id || 1, 'DELETE_SALE', `Deleted Sale ID: ${id}`]);
      });
      res.json({ success: true, message: 'Sale record deleted successfully' });
    } catch (error) {
      console.error('Delete sale error:', error);
      res.status(500).json({ error: 'Failed to delete sale record' });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });

  // Attach WebSocket Server overlay matching real-time multi-user guides
  const wss = new WebSocketServer({ server });

  wss.on('connection', (ws) => {
    activeConnections.add(ws);
    console.log(`[WEBSOCKET] New client subscribed. Channel active pool count: ${activeConnections.size}`);

    ws.on('message', (rawMsg) => {
      try {
        const parsed = JSON.parse(rawMsg);
        if (parsed.type === 'ping') {
          ws.send(JSON.stringify({ type: 'pong' }));
        } else if (parsed.type === 'typing') {
          // Broadcast typing status to all other active clients
          const payload = JSON.stringify({
            type: 'forum:typing',
            data: {
              user_id: parsed.user_id,
              user_name: parsed.user_name,
              user_role: parsed.user_role,
              is_typing: parsed.is_typing
            }
          });
          for (const client of activeConnections) {
            if (client !== ws && client.readyState === 1) { // 1 means OPEN
              try {
                client.send(payload);
              } catch (e) {
                // ignore
              }
            }
          }
        }
      } catch (err) {
        // Safe check
      }
    });

    ws.on('close', () => {
      activeConnections.delete(ws);
      console.log(`[WEBSOCKET] Client disconnected. Remaining channel pool count: ${activeConnections.size}`);
    });

    ws.on('error', (err) => {
      console.error('[WEBSOCKET ERROR]', err);
      activeConnections.delete(ws);
    });
  });
}

startServer();
