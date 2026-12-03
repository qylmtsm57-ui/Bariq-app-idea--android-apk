import Database from 'better-sqlite3';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'freshstock.db');
export const db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function hashPin(pin: string): string {
  const salt = 'freshstock-v2-pin-salt';
  return crypto.createHash('sha256').update(`${salt}:${pin}`).digest('hex');
}

export function diffDaysFromToday(dateStr: string): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return 9999;
  const target = new Date(y, m - 1, d);
  target.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS Users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT DEFAULT '',
      role TEXT NOT NULL DEFAULT 'manager',
      pinHash TEXT DEFAULT '',
      pinLength INTEGER NOT NULL DEFAULT 4,
      biometricCredentialId TEXT DEFAULT '',
      createdAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ProductCategories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nameAr TEXT NOT NULL,
      nameEn TEXT NOT NULL,
      color TEXT NOT NULL DEFAULT '#2563EB',
      icon TEXT NOT NULL DEFAULT 'Package',
      createdAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS Suppliers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      phone TEXT DEFAULT '',
      email TEXT DEFAULT '',
      address TEXT DEFAULT '',
      notes TEXT DEFAULT '',
      createdAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS Products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      nameEn TEXT DEFAULT '',
      sku TEXT NOT NULL,
      barcode TEXT DEFAULT '',
      categoryId INTEGER REFERENCES ProductCategories(id) ON DELETE SET NULL,
      supplierId INTEGER REFERENCES Suppliers(id) ON DELETE SET NULL,
      imageUrl TEXT DEFAULT '',
      purchasePrice REAL NOT NULL DEFAULT 0,
      sellingPrice REAL NOT NULL DEFAULT 0,
      minStockThreshold INTEGER NOT NULL DEFAULT 5,
      unit TEXT NOT NULL DEFAULT 'قطعة',
      storageLocation TEXT DEFAULT '',
      notes TEXT DEFAULT '',
      alertsEnabled INTEGER NOT NULL DEFAULT 1,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ProductBatches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      productId INTEGER NOT NULL REFERENCES Products(id) ON DELETE CASCADE,
      batchNumber TEXT NOT NULL,
      quantity INTEGER NOT NULL DEFAULT 0,
      initialQuantity INTEGER NOT NULL DEFAULT 0,
      productionDate TEXT DEFAULT '',
      expiryDate TEXT NOT NULL,
      storageLocation TEXT DEFAULT '',
      notes TEXT DEFAULT '',
      createdAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS InventoryTransactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      productId INTEGER NOT NULL REFERENCES Products(id) ON DELETE CASCADE,
      batchId INTEGER REFERENCES ProductBatches(id) ON DELETE SET NULL,
      type TEXT NOT NULL CHECK(type IN ('in', 'sale', 'consume', 'damaged', 'expired_writeoff', 'adjustment')),
      quantity INTEGER NOT NULL,
      unitCost REAL NOT NULL DEFAULT 0,
      unitPrice REAL NOT NULL DEFAULT 0,
      notes TEXT DEFAULT '',
      createdBy TEXT NOT NULL DEFAULT 'Store Manager',
      createdAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS Notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      productId INTEGER REFERENCES Products(id) ON DELETE CASCADE,
      batchId INTEGER REFERENCES ProductBatches(id) ON DELETE CASCADE,
      type TEXT NOT NULL CHECK(type IN ('expiring_30', 'expiring_15', 'expiring_7', 'expiring_3', 'expiring_today', 'expired', 'low_stock')),
      titleAr TEXT NOT NULL,
      titleEn TEXT NOT NULL,
      messageAr TEXT NOT NULL,
      messageEn TEXT NOT NULL,
      daysLeft INTEGER,
      isRead INTEGER NOT NULL DEFAULT 0,
      dedupeKey TEXT UNIQUE,
      createdAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS AppSettings (
      id INTEGER PRIMARY KEY CHECK(id = 1),
      language TEXT NOT NULL DEFAULT 'ar',
      theme TEXT NOT NULL DEFAULT 'light',
      currency TEXT NOT NULL DEFAULT 'SAR',
      alertDaysJson TEXT NOT NULL DEFAULT '[30,15,7,3,0]',
      notificationsEnabled INTEGER NOT NULL DEFAULT 1,
      soundEnabled INTEGER NOT NULL DEFAULT 1,
      soundStyle TEXT NOT NULL DEFAULT 'chime',
      pushEnabled INTEGER NOT NULL DEFAULT 0,
      emailNotificationsEnabled INTEGER NOT NULL DEFAULT 0,
      notificationEmail TEXT DEFAULT '',
      webhookUrl TEXT DEFAULT '',
      pinEnabled INTEGER NOT NULL DEFAULT 0,
      pinLength INTEGER NOT NULL DEFAULT 4,
      autoLockMinutes INTEGER NOT NULL DEFAULT 5,
      biometricEnabled INTEGER NOT NULL DEFAULT 0,
      preExpiryAlarmEnabled INTEGER NOT NULL DEFAULT 1,
      alarmTime TEXT NOT NULL DEFAULT '09:00',
      alarmLeadDays INTEGER NOT NULL DEFAULT 7,
      alarmLastTriggeredDate TEXT DEFAULT '',
      storeName TEXT NOT NULL DEFAULT 'متجر فريش ستوك',
      updatedAt TEXT NOT NULL
    );
  `);

  // Safe migrations for existing databases
  const cols = db.prepare("PRAGMA table_info('AppSettings')").all() as { name: string }[];
  const colNames = new Set(cols.map((c) => c.name));
  if (!colNames.has('preExpiryAlarmEnabled')) {
    db.exec('ALTER TABLE AppSettings ADD COLUMN preExpiryAlarmEnabled INTEGER NOT NULL DEFAULT 1');
  }
  if (!colNames.has('alarmTime')) {
    db.exec("ALTER TABLE AppSettings ADD COLUMN alarmTime TEXT NOT NULL DEFAULT '09:00'");
  }
  if (!colNames.has('alarmLeadDays')) {
    db.exec('ALTER TABLE AppSettings ADD COLUMN alarmLeadDays INTEGER NOT NULL DEFAULT 7');
  }
  if (!colNames.has('alarmLastTriggeredDate')) {
    db.exec("ALTER TABLE AppSettings ADD COLUMN alarmLastTriggeredDate TEXT DEFAULT ''");
  }
  if (!colNames.has('defaultProductsCleaned')) {
    db.exec('ALTER TABLE AppSettings ADD COLUMN defaultProductsCleaned INTEGER NOT NULL DEFAULT 1');
    db.prepare(
      "DELETE FROM Products WHERE sku IN ('FS-1001', 'FS-1002', 'FS-2001', 'FS-1008', 'FS-3004', 'FS-4002')"
    ).run();
    db.prepare('DELETE FROM Notifications WHERE productId IS NULL OR productId NOT IN (SELECT id FROM Products)').run();
  }

  seedInitialDataIfEmpty();
  syncNotifications();
}

function seedInitialDataIfEmpty() {
  const now = new Date().toISOString();

  const userCount = (db.prepare('SELECT COUNT(*) as c FROM Users').get() as { c: number }).c;
  if (userCount === 0) {
    db.prepare(`
      INSERT INTO Users (name, email, role, pinHash, pinLength, createdAt)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run('مدير المخزون', 'manager@freshstock.local', 'manager', '', 4, now);
  }

  const settingsCount = (db.prepare('SELECT COUNT(*) as c FROM AppSettings').get() as { c: number }).c;
  if (settingsCount === 0) {
    db.prepare(`
      INSERT INTO AppSettings (id, language, theme, currency, alertDaysJson, notificationsEnabled, soundEnabled, soundStyle, pushEnabled, emailNotificationsEnabled, notificationEmail, webhookUrl, pinEnabled, pinLength, autoLockMinutes, biometricEnabled, preExpiryAlarmEnabled, alarmTime, alarmLeadDays, alarmLastTriggeredDate, storeName, updatedAt)
      VALUES (1, 'ar', 'light', 'SAR', '[30,15,7,3,0]', 1, 1, 'chime', 0, 0, '', '', 0, 4, 5, 0, 1, '09:00', 7, '', 'متجر فريش ستوك', ?)
    `).run(now);
  }

  const catCount = (db.prepare('SELECT COUNT(*) as c FROM ProductCategories').get() as { c: number }).c;
  if (catCount === 0) {
    const insertCat = db.prepare(`
      INSERT INTO ProductCategories (nameAr, nameEn, color, icon, createdAt)
      VALUES (?, ?, ?, ?, ?)
    `);
    insertCat.run('الألبان ومشتقاتها', 'Dairy & Chilled', '#2563EB', 'Milk', now);
    insertCat.run('المشروبات والعصائر', 'Beverages & Juices', '#F97316', 'CupSoda', now);
    insertCat.run('المواد الغذائية والزيوت', 'Pantry & Oils', '#0EA5E9', 'ShoppingBasket', now);
    insertCat.run('القهوة والمحمصات', 'Coffee & Roasts', '#EA580C', 'Coffee', now);
    insertCat.run('العناية والصيدلية', 'Health & Pharmacy', '#10B981', 'HeartPulse', now);
  }
}

export interface ProductBatchRow {
  id: number;
  productId: number;
  batchNumber: string;
  quantity: number;
  initialQuantity: number;
  productionDate: string;
  expiryDate: string;
  storageLocation: string;
  notes: string;
  createdAt: string;
}

export function syncNotifications(): number {
  const settings = db.prepare('SELECT * FROM AppSettings WHERE id = 1').get() as any;
  if (!settings || !settings.notificationsEnabled) {
    return 0;
  }

  let alertDays: number[] = [30, 15, 7, 3, 0];
  try {
    const parsed = JSON.parse(settings.alertDaysJson);
    if (Array.isArray(parsed)) {
      alertDays = parsed.map(Number).filter((n) => !Number.isNaN(n)).sort((a, b) => a - b);
    }
  } catch {
    // keep default
  }

  const maxThreshold = alertDays.length > 0 ? Math.max(...alertDays) : 30;
  const products = db.prepare('SELECT * FROM Products').all() as any[];
  const now = new Date().toISOString();

  const insertNotif = db.prepare(`
    INSERT OR IGNORE INTO Notifications (productId, batchId, type, titleAr, titleEn, messageAr, messageEn, daysLeft, isRead, dedupeKey, createdAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
  `);

  let createdCount = 0;

  for (const product of products) {
    if (!product.alertsEnabled) continue;

    const batches = db
      .prepare('SELECT * FROM ProductBatches WHERE productId = ?')
      .all(product.id) as ProductBatchRow[];

    // Remove notifications for depleted batches
    for (const b of batches) {
      if (b.quantity <= 0) {
        db.prepare('DELETE FROM Notifications WHERE batchId = ?').run(b.id);
      }
    }

    const activeBatches = batches.filter((b) => b.quantity > 0);
    const totalQty = activeBatches.reduce((sum, b) => sum + b.quantity, 0);

    // Check low stock
    if (totalQty <= product.minStockThreshold) {
      const dedupeKey = `low_stock:${product.id}:${totalQty <= 0 ? 'zero' : 'low'}`;
      const oppositeKey = `low_stock:${product.id}:${totalQty <= 0 ? 'low' : 'zero'}`;
      db.prepare('DELETE FROM Notifications WHERE dedupeKey = ?').run(oppositeKey);
      const res = insertNotif.run(
        product.id,
        null,
        'low_stock',
        `انخفاض مخزون: ${product.name}`,
        `Low Stock: ${product.nameEn || product.name}`,
        `الكمية الحالية (${totalQty} ${product.unit}) أقل من أو تساوي الحد الأدنى (${product.minStockThreshold}).`,
        `Current stock (${totalQty}) is at or below minimum threshold (${product.minStockThreshold}).`,
        null,
        dedupeKey,
        now
      );
      if (res.changes > 0) createdCount++;
    } else {
      db.prepare("DELETE FROM Notifications WHERE productId = ? AND type = 'low_stock'").run(product.id);
    }

    // Check each active batch expiry
    for (const batch of activeBatches) {
      const daysLeft = diffDaysFromToday(batch.expiryDate);
      let notifType: string | null = null;
      let titleAr = '';
      let titleEn = '';
      let messageAr = '';
      let messageEn = '';

      if (daysLeft < 0) {
        notifType = 'expired';
        titleAr = `منتج منتهي الصلاحية: ${product.name}`;
        titleEn = `Expired Product: ${product.nameEn || product.name}`;
        messageAr = `الدفعة (${batch.batchNumber}) بكمية ${batch.quantity} انتهت صلاحيتها منذ ${Math.abs(daysLeft)} يوم (${batch.expiryDate}).`;
        messageEn = `Batch (${batch.batchNumber}) with ${batch.quantity} units expired ${Math.abs(daysLeft)} day(s) ago (${batch.expiryDate}).`;
      } else if (daysLeft === 0 && alertDays.includes(0)) {
        notifType = 'expiring_today';
        titleAr = `ينتهي اليوم: ${product.name}`;
        titleEn = `Expires Today: ${product.nameEn || product.name}`;
        messageAr = `الدفعة (${batch.batchNumber}) بكمية ${batch.quantity} تنتهي صلاحيتها اليوم (${batch.expiryDate}).`;
        messageEn = `Batch (${batch.batchNumber}) with ${batch.quantity} units expires today (${batch.expiryDate}).`;
      } else if (daysLeft > 0 && daysLeft <= 3 && alertDays.some((d) => d >= 3)) {
        notifType = 'expiring_3';
        titleAr = `تنبيه عاجل (خلال 3 أيام): ${product.name}`;
        titleEn = `Urgent (<=3 days): ${product.nameEn || product.name}`;
        messageAr = `تبقى ${daysLeft} يوم على انتهاء الدفعة (${batch.batchNumber}) - الكمية: ${batch.quantity}.`;
        messageEn = `${daysLeft} day(s) left for batch (${batch.batchNumber}) - Qty: ${batch.quantity}.`;
      } else if (daysLeft > 3 && daysLeft <= 7 && alertDays.some((d) => d >= 7)) {
        notifType = 'expiring_7';
        titleAr = `قريب الانتهاء (خلال 7 أيام): ${product.name}`;
        titleEn = `Expiring in <=7 days: ${product.nameEn || product.name}`;
        messageAr = `تبقى ${daysLeft} أيام على انتهاء الدفعة (${batch.batchNumber}) بتاريخ ${batch.expiryDate}.`;
        messageEn = `${daysLeft} days remaining for batch (${batch.batchNumber}) expiring ${batch.expiryDate}.`;
      } else if (daysLeft > 7 && daysLeft <= 15 && alertDays.some((d) => d >= 15)) {
        notifType = 'expiring_15';
        titleAr = `تنبيه مبكر (خلال 15 يوماً): ${product.name}`;
        titleEn = `Early Alert (<=15 days): ${product.nameEn || product.name}`;
        messageAr = `تبقى ${daysLeft} يوماً على انتهاء الدفعة (${batch.batchNumber}) بتاريخ ${batch.expiryDate}.`;
        messageEn = `${daysLeft} days remaining for batch (${batch.batchNumber}) expiring ${batch.expiryDate}.`;
      } else if (daysLeft > 15 && daysLeft <= maxThreshold && maxThreshold > 15) {
        notifType = 'expiring_30';
        titleAr = `تذكير صلاحية (خلال ${maxThreshold} يوماً): ${product.name}`;
        titleEn = `${maxThreshold}-Day Reminder: ${product.nameEn || product.name}`;
        messageAr = `تبقى ${daysLeft} يوماً على انتهاء الدفعة (${batch.batchNumber}) بتاريخ ${batch.expiryDate}.`;
        messageEn = `${daysLeft} days remaining for batch (${batch.batchNumber}) expiring ${batch.expiryDate}.`;
      }

      if (notifType) {
        const dedupeKey = `${notifType}:${batch.id}:${batch.expiryDate}`;
        const res = insertNotif.run(
          product.id,
          batch.id,
          notifType,
          titleAr,
          titleEn,
          messageAr,
          messageEn,
          daysLeft,
          dedupeKey,
          now
        );
        if (res.changes > 0) createdCount++;
      }
    }
  }

  return createdCount;
}

export function getEnrichedProducts(filters?: { search?: string; status?: string; categoryId?: number }) {
  const settings = db.prepare('SELECT alertDaysJson FROM AppSettings WHERE id = 1').get() as { alertDaysJson: string } | undefined;
  let soonDays = 30;
  try {
    const parsed = JSON.parse(settings?.alertDaysJson || '[30,15,7,3,0]');
    if (Array.isArray(parsed) && parsed.length > 0) {
      soonDays = Math.max(...parsed.map(Number));
    }
  } catch {
    soonDays = 30;
  }

  const products = db
    .prepare(`
      SELECT p.*, c.nameAr as categoryNameAr, c.nameEn as categoryNameEn, c.color as categoryColor, c.icon as categoryIcon,
             s.name as supplierName
      FROM Products p
      LEFT JOIN ProductCategories c ON p.categoryId = c.id
      LEFT JOIN Suppliers s ON p.supplierId = s.id
      ORDER BY p.updatedAt DESC, p.id DESC
    `)
    .all() as any[];

  const allBatches = db
    .prepare('SELECT * FROM ProductBatches ORDER BY expiryDate ASC')
    .all() as ProductBatchRow[];

  const batchesByProduct = new Map<number, ProductBatchRow[]>();
  for (const b of allBatches) {
    const list = batchesByProduct.get(b.productId) || [];
    list.push(b);
    batchesByProduct.set(b.productId, list);
  }

  const enriched = products.map((p) => {
    const batches = (batchesByProduct.get(p.id) || []).map((b) => {
      const daysLeft = diffDaysFromToday(b.expiryDate);
      const batchStatus =
        b.quantity <= 0
          ? 'depleted'
          : daysLeft < 0
          ? 'expired'
          : daysLeft <= soonDays
          ? 'expiring_soon'
          : 'valid';
      return {
        ...b,
        daysLeft,
        status: batchStatus,
      };
    });

    const activeBatches = batches.filter((b) => b.quantity > 0);
    const totalQuantity = activeBatches.reduce((sum, b) => sum + b.quantity, 0);
    const nearestBatch = activeBatches[0] || batches[0] || null;
    const nearestExpiryDate = nearestBatch ? nearestBatch.expiryDate : null;
    const nearestDaysLeft = nearestBatch ? nearestBatch.daysLeft : null;

    let expiryStatus: 'valid' | 'expiring_soon' | 'expired' = 'valid';
    if (activeBatches.some((b) => b.daysLeft < 0)) {
      expiryStatus = 'expired';
    } else if (activeBatches.some((b) => b.daysLeft >= 0 && b.daysLeft <= soonDays)) {
      expiryStatus = 'expiring_soon';
    } else if (batches.length > 0 && activeBatches.length === 0 && batches.some((b) => b.daysLeft < 0)) {
      expiryStatus = 'valid';
    }

    const isLowStock = totalQuantity <= p.minStockThreshold;

    return {
      ...p,
      alertsEnabled: Boolean(p.alertsEnabled),
      totalQuantity,
      nearestExpiryDate,
      nearestDaysLeft,
      expiryStatus,
      isLowStock,
      batchCount: batches.length,
      batches,
    };
  });

  return enriched.filter((item) => {
    if (filters?.categoryId && item.categoryId !== filters.categoryId) return false;
    if (filters?.status && filters.status !== 'all') {
      if (filters.status === 'low_stock') {
        if (!item.isLowStock) return false;
      } else if (item.expiryStatus !== filters.status) {
        return false;
      }
    }
    if (filters?.search && filters.search.trim()) {
      const q = filters.search.trim().toLowerCase();
      const hay = `${item.name} ${item.nameEn} ${item.sku} ${item.barcode} ${item.categoryNameAr || ''} ${item.categoryNameEn || ''} ${item.storageLocation || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}
