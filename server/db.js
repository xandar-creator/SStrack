import Database from 'better-sqlite3';
import mysql from 'mysql2/promise';
import path from 'path';

// Unified DB object matching signature used in server scripts
const db = {
  driver: 'sqlite',
  sqliteInstance: null,
  mysqlPool: null,

  async get(sql, params = []) {
    const res = await this.all(sql, params);
    return res && res.length > 0 ? res[0] : null;
  },

  async all(sql, params = []) {
    let finalSql = sql;
    if (this.driver === 'mysql') {
      finalSql = this.translateSql(finalSql);
      try {
        const [rows] = await this.mysqlPool.execute(finalSql, params);
        return rows;
      } catch (err) {
        console.error('MySQL query error:', err, 'SQL:', finalSql);
        throw err;
      }
    } else {
      const stmt = this.sqliteInstance.prepare(finalSql);
      return stmt.all(...params);
    }
  },

  async run(sql, params = []) {
    let finalSql = sql;
    if (this.driver === 'mysql') {
      finalSql = this.translateSql(finalSql);
      try {
        const [res] = await this.mysqlPool.execute(finalSql, params);
        return { lastInsertRowid: res.insertId, changes: res.affectedRows };
      } catch (err) {
        console.error('MySQL run error:', err, 'SQL:', finalSql);
        throw err;
      }
    } else {
      const stmt = this.sqliteInstance.prepare(finalSql);
      const res = stmt.run(...params);
      return { lastInsertRowid: res.lastInsertRowid, changes: res.changes };
    }
  },

  async transaction(fn) {
    if (this.driver === 'mysql') {
      const conn = await this.mysqlPool.getConnection();
      try {
        await conn.beginTransaction();
        const res = await fn(conn);
        await conn.commit();
        return res;
      } catch (err) {
        await conn.rollback();
        throw err;
      } finally {
        conn.release();
      }
    } else {
      try {
        this.sqliteInstance.prepare('BEGIN').run();
        const res = await fn(this);
        this.sqliteInstance.prepare('COMMIT').run();
        return res;
      } catch (err) {
        try {
          this.sqliteInstance.prepare('ROLLBACK').run();
        } catch (rollbackErr) {
          // ignore or log
        }
        throw err;
      }
    }
  },

  translateSql(sql) {
    // Translate date('now') to CURDATE() and datetime('now') to NOW() for MySQL compatibility
    return sql
      .replace(/INSERT OR IGNORE/gi, 'INSERT IGNORE')
      .replace(/date\('now'\)/gi, 'CURDATE()')
      .replace(/datetime\('now'\)/gi, 'NOW()')
      .replace(/date\('now',\s*'\+'\s*\|\|\s*(.*?)\s*\|\|\s*' days'\)/gi, 'DATE_ADD(CURDATE(), INTERVAL $1 DAY)')
      .replace(/datetime\('now',\s*'\+'\s*\|\|\s*(.*?)\s*\|\|\s*' days'\)/gi, 'DATE_ADD(NOW(), INTERVAL $1 DAY)')
      .replace(/date\('now', '\+30 days'\)/gi, 'DATE_ADD(CURDATE(), INTERVAL 30 DAY)')
      .replace(/DATETIME\('now'\)/g, 'NOW()')
      .replace(/DATE\('now'\)/g, 'CURDATE()');
  }
};

// Initialize database
async function initDatabase() {
  const dbHost = process.env.DB_HOST;
  const dbUser = process.env.DB_USER || 'root';
  const dbPass = process.env.DB_PASSWORD || '';
  const dbName = process.env.DB_NAME || 'warehouse';

  if (dbHost) {
    try {
      console.log(`[DATABASE] Attempting connection to MySQL: ${dbHost}...`);
      
      // First attempt to connect without database to create it if it doesn't exist
      const conn = await mysql.createConnection({
        host: dbHost,
        user: dbUser,
        password: dbPass
      });
      await conn.query(`CREATE DATABASE IF NOT EXISTS \`${dbName}\``);
      await conn.end();

      // Configure MySQL connection pool
      db.mysqlPool = mysql.createPool({
        host: dbHost,
        user: dbUser,
        password: dbPass,
        database: dbName,
        waitForConnections: true,
        connectionLimit: 10,
        queueLimit: 0
      });

      // Confirm connection
      await db.mysqlPool.query('SELECT 1');
      db.driver = 'mysql';
      console.log(`[DATABASE] Successfully established MySQL connection inside Node server to database: ${dbName}`);
    } catch (err) {
      console.error('[DATABASE] MySQL connection failed. Cascading fallback to SQLite...', err.message);
    }
  }

  if (db.driver === 'mysql') {
    // MySQL table definitions setup
    await db.run(`
      CREATE TABLE IF NOT EXISTS categories (
        id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        description TEXT
      ) ENGINE=InnoDB
    `);

    await db.run(`
      CREATE TABLE IF NOT EXISTS products (
        id INT AUTO_INCREMENT PRIMARY KEY,
        category_id INT,
        sku VARCHAR(255) UNIQUE NOT NULL,
        name VARCHAR(255) NOT NULL,
        description TEXT,
        min_stock_level INT DEFAULT 10,
        unit VARCHAR(50) DEFAULT 'pcs',
        selling_price DECIMAL(10, 2) DEFAULT 0.00,
        FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL
      ) ENGINE=InnoDB
    `);

    await db.run(`
      CREATE TABLE IF NOT EXISTS stock_batches (
        id INT AUTO_INCREMENT PRIMARY KEY,
        product_id INT,
        quantity INT NOT NULL,
        purchase_price DECIMAL(10, 2),
        expiry_date DATE,
        received_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
      ) ENGINE=InnoDB
    `);

    await db.run(`
      CREATE TABLE IF NOT EXISTS sales (
        id INT AUTO_INCREMENT PRIMARY KEY,
        total_amount DECIMAL(10, 2) NOT NULL,
        tax_amount DECIMAL(10, 2) DEFAULT 0.00,
        status VARCHAR(50) DEFAULT 'completed',
        customer_name VARCHAR(255),
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        user_id VARCHAR(50)
      ) ENGINE=InnoDB
    `);

    await db.run(`
      CREATE TABLE IF NOT EXISTS sale_items (
        id INT AUTO_INCREMENT PRIMARY KEY,
        sale_id INT,
        product_id INT,
        batch_id INT,
        quantity INT NOT NULL,
        unit_price DECIMAL(10, 2) NOT NULL,
        FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE CASCADE,
        FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
        FOREIGN KEY (batch_id) REFERENCES stock_batches(id) ON DELETE CASCADE
      ) ENGINE=InnoDB
    `);

    await db.run(`
      CREATE TABLE IF NOT EXISTS disposal_history (
        id INT AUTO_INCREMENT PRIMARY KEY,
        batch_id INT,
        product_id INT,
        quantity INT NOT NULL,
        reason TEXT NOT NULL,
        disposed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (batch_id) REFERENCES stock_batches(id) ON DELETE CASCADE,
        FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
      ) ENGINE=InnoDB
    `);

    await db.run(`
      CREATE TABLE IF NOT EXISTS notification_settings (
        id INT PRIMARY KEY,
        low_stock_threshold INT DEFAULT 10,
        expiry_threshold_days INT DEFAULT 7,
        enable_in_app TINYINT DEFAULT 1,
        enable_email TINYINT DEFAULT 0,
        enable_sound TINYINT DEFAULT 1,
        enable_whatsapp TINYINT DEFAULT 0,
        email_address VARCHAR(255),
        whatsapp_number VARCHAR(255),
        price_variance_threshold DOUBLE DEFAULT 20.0
      ) ENGINE=InnoDB
    `);

    await db.run(`
      CREATE TABLE IF NOT EXISTS users (
        id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        email VARCHAR(255) UNIQUE NOT NULL,
        password VARCHAR(255) NOT NULL,
        role VARCHAR(50) DEFAULT 'staff',
        status VARCHAR(50) DEFAULT 'active'
      ) ENGINE=InnoDB
    `);

    await db.run(`
      CREATE TABLE IF NOT EXISTS notifications (
        id INT AUTO_INCREMENT PRIMARY KEY,
        type VARCHAR(100) NOT NULL,
        title VARCHAR(255) NOT NULL,
        message TEXT NOT NULL,
        is_read TINYINT DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        product_id INT,
        batch_id INT,
        user_id INT,
        FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
        FOREIGN KEY (batch_id) REFERENCES stock_batches(id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB
    `);

    await db.run(`
      CREATE TABLE IF NOT EXISTS expiry_reminders (
        id INT AUTO_INCREMENT PRIMARY KEY,
        batch_id INT,
        product_name VARCHAR(255) NOT NULL,
        expiry_date DATE NOT NULL,
        reminder_date DATE NOT NULL,
        email VARCHAR(255) NOT NULL,
        status VARCHAR(50) DEFAULT 'scheduled',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (batch_id) REFERENCES stock_batches(id) ON DELETE CASCADE
      ) ENGINE=InnoDB
    `);

    await db.run(`
      CREATE TABLE IF NOT EXISTS audit_logs (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT,
        action VARCHAR(255) NOT NULL,
        details TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
      ) ENGINE=InnoDB
    `);

    await db.run(`
      CREATE TABLE IF NOT EXISTS approvals (
        id INT AUTO_INCREMENT PRIMARY KEY,
        type VARCHAR(100) NOT NULL,
        data TEXT NOT NULL,
        requester_id INT,
        status VARCHAR(50) DEFAULT 'pending',
        reviewer_id INT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        reviewed_at DATETIME,
        notes TEXT,
        FOREIGN KEY (requester_id) REFERENCES users(id) ON DELETE SET NULL,
        FOREIGN KEY (reviewer_id) REFERENCES users(id) ON DELETE SET NULL
      ) ENGINE=InnoDB
    `);

    await db.run(`
      CREATE TABLE IF NOT EXISTS forum_messages (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT,
        user_name VARCHAR(255) NOT NULL,
        user_role VARCHAR(100) NOT NULL,
        message TEXT NOT NULL,
        parent_id INT DEFAULT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
        FOREIGN KEY (parent_id) REFERENCES forum_messages(id) ON DELETE SET NULL
      ) ENGINE=InnoDB
    `);

    await db.run(`
      CREATE TABLE IF NOT EXISTS forum_read_receipts (
        message_id INT NOT NULL,
        user_id INT NOT NULL,
        read_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (message_id, user_id),
        FOREIGN KEY (message_id) REFERENCES forum_messages(id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB
    `);

    // Safely apply alter table column for parent_id if it's an existing MySql database
    try {
      await db.run(`ALTER TABLE forum_messages ADD COLUMN parent_id INT DEFAULT NULL`);
    } catch (e) {
      // Column might already exist, ignore error safely
    }

    try {
      await db.run(`ALTER TABLE notification_settings ADD COLUMN price_variance_threshold DOUBLE DEFAULT 20.0`);
    } catch (e) {
      // ignore
    }

    // Guard setting insertion
    await db.run(`
      INSERT IGNORE INTO notification_settings (id, low_stock_threshold, expiry_threshold_days, enable_in_app, enable_email, enable_sound)
      VALUES (1, 10, 7, 1, 0, 1)
    `);

    // Seed default admin & staff accounts
    await db.run(`
      INSERT IGNORE INTO users (id, name, email, password, role)
      VALUES 
        (1, 'Admin User', 'admin@stockmaster.com', 'admin123', 'admin'),
        (2, 'Warehouse Staff', 'staff@stockmaster.com', 'staff123', 'staff')
    `);

    const targetCategories = [
      { id: 1, name: 'Food & Beverage', desc: '' },
      { id: 2, name: 'Pharmaceuticals', desc: '' },
      { id: 3, name: 'Personal Care & Cosmetics', desc: '' },
      { id: 4, name: 'Home Cleaning & Household Goods', desc: '' }
    ];

    for (const cat of targetCategories) {
      await db.run(`
        INSERT IGNORE INTO categories (id, name, description)
        VALUES (?, ?, ?)
      `, [cat.id, cat.name, cat.desc]);
    }

    const prodCheck = await db.get('SELECT COUNT(*) as count FROM products');
    if (prodCheck && prodCheck.count < 10) {
      console.log('[DATABASE] Seeding dummy records inside MySQL...');
      await db.run(`
        INSERT IGNORE INTO products (id, category_id, sku, name, description, min_stock_level, unit, selling_price)
        VALUES 
          (1, 1, 'FB-001', 'Whole Milk', '1L Fresh Whole Milk', 10, 'pcs', 3.50),
          (2, 2, 'PH-001', 'Paracetamol 500mg', 'Pain relief 20s', 15, 'pcs', 4.20),
          (3, 3, 'PC-001', 'Moisturizing Lotion', '400ml Body Care', 5, 'pcs', 12.00),
          (4, 4, 'HC-001', 'Laundry Detergent', '2L Liquid Fresh', 8, 'pcs', 14.50)
      `);
      await db.run(`
        INSERT IGNORE INTO stock_batches (product_id, quantity, purchase_price, expiry_date)
        VALUES 
          (1, 120, 1.80, DATE_ADD(CURDATE(), INTERVAL 30 DAY)),
          (2, 400, 2.10, DATE_ADD(CURDATE(), INTERVAL 90 DAY)),
          (3, 80, 5.50, NULL),
          (4, 60, 7.20, NULL)
      `);
    }
  } else {
    // SQLite table declarations match original SQLite rules perfectly
    db.sqliteInstance = new Database(path.join(process.cwd(), 'warehouse.db'));
    
    // Migrations / table creations
    try {
      db.sqliteInstance.prepare('SELECT password FROM users LIMIT 1').get();
    } catch (e) {
      if (e.message.includes('no such column: password')) {
        db.sqliteInstance.exec('ALTER TABLE users ADD COLUMN password TEXT NOT NULL DEFAULT "changeme"');
      }
    }
    try {
      db.sqliteInstance.prepare('SELECT user_id FROM notifications LIMIT 1').get();
    } catch (e) {
      if (e.message.includes('no such column: user_id')) {
        db.sqliteInstance.exec('ALTER TABLE notifications ADD COLUMN user_id INTEGER');
      }
    }
    try {
      db.sqliteInstance.prepare('SELECT enable_sound FROM notification_settings LIMIT 1').get();
    } catch (e) {
      if (e.message.includes('no such column: enable_sound')) {
        db.sqliteInstance.exec('ALTER TABLE notification_settings ADD COLUMN enable_sound BOOLEAN DEFAULT 1');
      }
    }
    try {
      db.sqliteInstance.prepare('SELECT enable_whatsapp FROM notification_settings LIMIT 1').get();
    } catch (e) {
      if (e.message.includes('no such column: enable_whatsapp')) {
        db.sqliteInstance.exec('ALTER TABLE notification_settings ADD COLUMN enable_whatsapp BOOLEAN DEFAULT 0');
      }
    }
    try {
      db.sqliteInstance.prepare('SELECT whatsapp_number FROM notification_settings LIMIT 1').get();
    } catch (e) {
      if (e.message.includes('no such column: whatsapp_number')) {
        db.sqliteInstance.exec('ALTER TABLE notification_settings ADD COLUMN whatsapp_number TEXT');
      }
    }
    try {
      db.sqliteInstance.prepare('SELECT price_variance_threshold FROM notification_settings LIMIT 1').get();
    } catch (e) {
      if (e.message.includes('no such column: price_variance_threshold')) {
        db.sqliteInstance.exec('ALTER TABLE notification_settings ADD COLUMN price_variance_threshold REAL DEFAULT 20.0');
      }
    }

    db.sqliteInstance.exec(`
      CREATE TABLE IF NOT EXISTS categories (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        description TEXT
      );

      CREATE TABLE IF NOT EXISTS products (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        category_id INTEGER,
        sku TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        description TEXT,
        min_stock_level INTEGER DEFAULT 10,
        unit TEXT DEFAULT 'pcs',
        selling_price REAL DEFAULT 0,
        FOREIGN KEY (category_id) REFERENCES categories(id)
      );

      CREATE TABLE IF NOT EXISTS stock_batches (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        product_id INTEGER,
        quantity INTEGER NOT NULL,
        purchase_price REAL,
        expiry_date TEXT,
        received_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (product_id) REFERENCES products(id)
      );

      CREATE TABLE IF NOT EXISTS sales (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        total_amount REAL NOT NULL,
        tax_amount REAL DEFAULT 0,
        status TEXT DEFAULT 'completed',
        customer_name TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        user_id TEXT
      );

      CREATE TABLE IF NOT EXISTS sale_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sale_id INTEGER,
        product_id INTEGER,
        batch_id INTEGER,
        quantity INTEGER NOT NULL,
        unit_price REAL NOT NULL,
        FOREIGN KEY (sale_id) REFERENCES sales(id),
        FOREIGN KEY (product_id) REFERENCES products(id),
        FOREIGN KEY (batch_id) REFERENCES stock_batches(id)
      );

      CREATE TABLE IF NOT EXISTS disposal_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        batch_id INTEGER,
        product_id INTEGER,
        quantity INTEGER NOT NULL,
        reason TEXT NOT NULL,
        disposed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (batch_id) REFERENCES stock_batches(id),
        FOREIGN KEY (product_id) REFERENCES products(id)
      );

      CREATE TABLE IF NOT EXISTS notification_settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        low_stock_threshold INTEGER DEFAULT 10,
        expiry_threshold_days INTEGER DEFAULT 7,
        enable_in_app BOOLEAN DEFAULT 1,
        enable_email BOOLEAN DEFAULT 0,
        enable_sound BOOLEAN DEFAULT 1,
        enable_whatsapp BOOLEAN DEFAULT 0,
        email_address TEXT,
        whatsapp_number TEXT,
        price_variance_threshold REAL DEFAULT 20.0
      );

      CREATE TABLE IF NOT EXISTS notifications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        type TEXT NOT NULL,
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        is_read BOOLEAN DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        product_id INTEGER,
        batch_id INTEGER,
        user_id INTEGER,
        FOREIGN KEY (product_id) REFERENCES products(id),
        FOREIGN KEY (batch_id) REFERENCES stock_batches(id),
        FOREIGN KEY (user_id) REFERENCES users(id)
      );

      CREATE TABLE IF NOT EXISTS expiry_reminders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        batch_id INTEGER,
        product_name TEXT NOT NULL,
        expiry_date TEXT NOT NULL,
        reminder_date TEXT NOT NULL,
        email TEXT NOT NULL,
        status TEXT DEFAULT 'scheduled',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (batch_id) REFERENCES stock_batches(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        password TEXT NOT NULL,
        role TEXT CHECK (role IN ('admin', 'staff')) DEFAULT 'staff',
        status TEXT DEFAULT 'active'
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER,
        action TEXT NOT NULL,
        details TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id)
      );

      CREATE TABLE IF NOT EXISTS approvals (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        type TEXT NOT NULL,
        data TEXT NOT NULL,
        requester_id INTEGER,
        status TEXT CHECK (status IN ('pending', 'approved', 'rejected')) DEFAULT 'pending',
        reviewer_id INTEGER,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        reviewed_at DATETIME,
        notes TEXT,
        FOREIGN KEY (requester_id) REFERENCES users(id),
        FOREIGN KEY (reviewer_id) REFERENCES users(id)
      );

      CREATE TABLE IF NOT EXISTS forum_messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER,
        user_name TEXT NOT NULL,
        user_role TEXT NOT NULL,
        message TEXT NOT NULL,
        parent_id INTEGER DEFAULT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id),
        FOREIGN KEY (parent_id) REFERENCES forum_messages(id)
      );

      CREATE TABLE IF NOT EXISTS forum_read_receipts (
        message_id INTEGER NOT NULL,
        user_id INTEGER NOT NULL,
        read_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (message_id, user_id),
        FOREIGN KEY (message_id) REFERENCES forum_messages(id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );
    `);

    // Safely apply db alter table column for parent_id if SQLite exists but has old layout
    try {
      db.sqliteInstance.exec(`ALTER TABLE forum_messages ADD COLUMN parent_id INTEGER DEFAULT NULL`);
    } catch (e) {
      // Safe catch if column already exists
    }

    db.sqliteInstance.exec(`
      INSERT OR IGNORE INTO notification_settings (id, low_stock_threshold, expiry_threshold_days, enable_in_app, enable_email, enable_sound) 
      VALUES (1, 10, 7, 1, 0, 1);

      INSERT OR IGNORE INTO users (id, name, email, password, role) VALUES (1, 'Admin User', 'admin@stockmaster.com', 'admin123', 'admin');
      INSERT OR IGNORE INTO users (id, name, email, password, role) VALUES (2, 'Warehouse Staff', 'staff@stockmaster.com', 'staff123', 'staff');
      
      UPDATE users SET password = 'admin123' WHERE id = 1;
      UPDATE users SET password = 'staff123' WHERE id = 2;
    `);

    // Ensure specific categories exist & seed general mock products
    const targetCategories = [
      { name: 'Food & Beverage', desc: '' },
      { name: 'Pharmaceuticals', desc: '' },
      { name: 'Personal Care & Cosmetics', desc: '' },
      { name: 'Home Cleaning & Household Goods', desc: '' }
    ];

    targetCategories.forEach((cat, index) => {
      const id = index + 1;
      const existing = db.sqliteInstance.prepare('SELECT id FROM categories WHERE id = ?').get(id);
      if (existing) {
        db.sqliteInstance.prepare('UPDATE categories SET name = ?, description = ? WHERE id = ?').run(cat.name, cat.desc, id);
      } else {
        db.sqliteInstance.prepare('INSERT INTO categories (id, name, description) VALUES (?, ?, ?)').run(id, cat.name, cat.desc);
      }
    });

    const productCount = db.sqliteInstance.prepare('SELECT COUNT(*) as count FROM products').get();
    if (productCount.count < 10) {
      db.sqliteInstance.exec(`
        INSERT OR IGNORE INTO products (id, category_id, sku, name, description, min_stock_level, unit, selling_price)
        VALUES 
          (1, 1, 'FB-001', 'Whole Milk', '1L Fresh Whole Milk', 10, 'pcs', 3.50),
          (2, 2, 'PH-001', 'Paracetamol 500mg', 'Pain relief 20s', 15, 'pcs', 4.20),
          (3, 3, 'PC-001', 'Moisturizing Lotion', '400ml Body Care', 5, 'pcs', 12.00),
          (4, 4, 'HC-001', 'Laundry Detergent', '2L Liquid Fresh', 8, 'pcs', 14.50);
        
        INSERT OR IGNORE INTO stock_batches (product_id, quantity, purchase_price, expiry_date)
        VALUES 
          (1, 120, 1.80, date('now', '+30 days')),
          (2, 400, 2.10, date('now', '+90 days')),
          (3, 80, 5.50, NULL),
          (4, 60, 7.20, NULL);
      `);
    }
  }
}

// Boot setup in callback
initDatabase().catch(err => {
  console.error('[DATABASE] Critical boot initialization error:', err);
});

export default db;
