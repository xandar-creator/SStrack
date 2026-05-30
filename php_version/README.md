# StockMaster Pro: PHP & SQLite Presentation Guide

This directory contains a fully ported, single-stack **PHP & SQLite** version of the StockMaster Pro platform, requested specifically for classroom presentations and local deployment in **VSCode**.

---

## 🛠️ Setup Instructions (How to Run in VSCode)

Since this implementation uses **SQLite**, it requires **zero database installation** (no MySQL or complex SQL imports needed). The DB rests in a self-contained local file (`warehouse.db`), which will be auto-generated for you!

### Option A: Using XAMPP / WAMP / MAMP (Recommended)
1. Download this complete `php_version` folder from AI Studio.
2. Copy the folder to your local server's root folder:
   - **XAMPP**: `C:/xampp/htdocs/stockmaster`
   - **WAMP**: `C:/wamp64/www/stockmaster`
   - **MAMP**: `/Applications/MAMP/htdocs/stockmaster`
3. Launch your Control Panel and turn on **Apache Server**.
4. Visit `http://localhost/stockmaster/setup.php` in your browser. This will trigger the database engine to build tables and seed everything.
5. Once installation finishes, click the proceed button to navigate to the login portal.

### Option B: Using VSCode Built-In PHP Extensions
1. Open this `php_version` project directory directly using VSCode.
2. Install the **PHP Server** extension (by brapican) from the VSCode marketplace.
3. Install the **PHP Extension Pack** (for syntax highlighting and validation/autocomplete).
4. Right-click on **`setup.php`** inside the folder tree and choose **PHP Server: Serve project**.
5. Your browser will open the setup initialization file. Once completed, you are ready to log in!

---

## 👨‍🏫 Lecturer Presentation Step-by-Step Flow

To impress your lecturer, trace through this specific multi-role workflow demonstrating security, approvals, sound warnings, and FIFO stock deductions:

### Step 1: Initialize Database & Seed
- Walk your lecturer through `setup.php`.
- Point out that it automatically instantiates tables, constraints, seeded categories, and **over 200+ detailed items** with unique pricing metrics!

### Step 2: Showcase Staff-Level Account Limitations (Security & Integrity)
- Go to `login.php`, use **Staff credentials** (`staff@stockmaster.com` / `staff123`) to log in.
- Click **Stock Control** and show that editing product details or registering new items says **"Request Edit"**.
- Try to modify a product name. Explain to the lecturer that **Staff cannot execute write operations directly**! Instead, it compiles their edits into a **JSON proposal**, which is securely pushed to the `approvals` table.
- Submit a stock intake from the staff portal. It tells you it is waiting for clearance.

### Step 3: Admin Review Operations (Permanent Changes vs. Rejections)
- Log out, then sign in with **Admin credentials** (`admin@stockmaster.com` / `admin123`).
- Navigate immediately to the newly available **Staff Control** tab in the sidebar.
- Show your lecturer the **Approvals Queue** featuring the pending stock intake and product edit.
- Input a comment (e.g., *"Checked delivery invoice, approved"*), click **Approve** on the intake. Explain that this dynamically updates the SQLite database immediately and emits a system notification!
- For the other request, write *"Incorrect price details"*, click **Reject**. Show that it does **not** update the inventory catalog.

### Step 4: System Notifications & Sound Alert Check
- Log back into the **Staff Account** (`staff@stockmaster.com` / `staff123`).
- Point out the real-time Notification indicator in the header:
  - You will see the two notifications: **Request Approved** (with the comments) and **Request Rejected**!
  - If a new request is parsed, or low stock warnings occur, a **system chime alarm** plays immediately (can be toggled in settings).

### Step 5: FIFO Deductions & POS Expiry Guard
- As Staff, go back to **Dashboard**.
- Take a quick customer order using the **"Take Quick Order"** checkout panel.
- Point out that:
  - Items past their Expiry Date are **strictly blocked** from POS sales.
  - Transactions deduct stock utilizing **First-In First-Out (FIFO)** logic—safeguarding margins and ensuring oldest physical batches are purged first.

---

## 📂 Codebase File Mapping

1. **`config.php`**: Establishes PDO connections to the embedded SQLite engine and secures sessions.
2. **`setup.php`**: Builds the schemas and seeds categories, active users, and mock stocks.
3. **`header.php` / `footer.php`**: Standardizes layout wrappers with embedded sound chimes and navbar linkages.
4. **`login.php`**: Authorizes multi-role dashboards with tailored responsive error containers.
5. **`dashboard.php`**: The sales engine, operational summary cards, and live checkout register.
6. **`stock.php`**: Product directory, staff interceptor, and inward batch logging.
7. **`sales.php`**: Complete transaction listings with drill-down checkout logs.
8. **`alerts.php`**: Expiry timelines alerts, discard panels, and customized notifications tuning.
9. **`staff.php`**: Admin-only gatehouse where staff proposals are reviewed and resolved.
10. **`api_notifications.php`**: Polls unread alerts asynchronously to maintain real-time UI feel.
