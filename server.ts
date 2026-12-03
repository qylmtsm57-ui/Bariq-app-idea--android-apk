import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { db, diffDaysFromToday, getEnrichedProducts, hashPin, initDatabase, syncNotifications } from './server/db.ts';

initDatabase();

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '12mb' }));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'FreshStock API' });
});

// Bootstrap data
app.get('/api/bootstrap', (_req, res) => {
  syncNotifications();
  const settings = db.prepare('SELECT * FROM AppSettings WHERE id = 1').get() as any;
  const categories = db.prepare('SELECT * FROM ProductCategories ORDER BY id ASC').all();
  const suppliers = db.prepare('SELECT * FROM Suppliers ORDER BY id ASC').all();
  const user = db.prepare('SELECT id, name, email, role, pinLength, biometricCredentialId, createdAt FROM Users LIMIT 1').get() as any;
  const unreadRow = db.prepare('SELECT COUNT(*) as c FROM Notifications WHERE isRead = 0').get() as { c: number };

  res.json({
    settings: settings
      ? {
          ...settings,
          alertDays: JSON.parse(settings.alertDaysJson || '[30,15,7,3,0]'),
          notificationsEnabled: Boolean(settings.notificationsEnabled),
          soundEnabled: Boolean(settings.soundEnabled),
          pushEnabled: Boolean(settings.pushEnabled),
          emailNotificationsEnabled: Boolean(settings.emailNotificationsEnabled),
          pinEnabled: Boolean(settings.pinEnabled),
          biometricEnabled: Boolean(settings.biometricEnabled),
          preExpiryAlarmEnabled: Boolean(settings.preExpiryAlarmEnabled ?? 1),
          alarmTime: settings.alarmTime || '09:00',
          alarmLeadDays: Number(settings.alarmLeadDays ?? 7),
          alarmLastTriggeredDate: settings.alarmLastTriggeredDate || '',
        }
      : null,
    categories,
    suppliers,
    user: user
      ? {
          ...user,
          hasPin: Boolean(db.prepare('SELECT pinHash FROM Users WHERE id = ?').get(user.id) && (db.prepare('SELECT pinHash FROM Users WHERE id = ?').get(user.id) as any).pinHash),
        }
      : null,
    unreadNotificationsCount: unreadRow.c,
  });
});

// Dashboard summary
app.get('/api/dashboard', (_req, res) => {
  syncNotifications();
  const products = getEnrichedProducts();

  let totalProducts = products.length;
  let validProducts = 0;
  let expiringSoonProducts = 0;
  let expiredProducts = 0;
  let lowStockProducts = 0;
  let totalInventoryCost = 0;
  let totalInventoryRetail = 0;
  let totalUnits = 0;

  for (const p of products) {
    if (p.expiryStatus === 'valid') validProducts++;
    else if (p.expiryStatus === 'expiring_soon') expiringSoonProducts++;
    else if (p.expiryStatus === 'expired') expiredProducts++;

    if (p.isLowStock) lowStockProducts++;

    totalUnits += p.totalQuantity;
    totalInventoryCost += p.totalQuantity * p.purchasePrice;
    totalInventoryRetail += p.totalQuantity * p.sellingPrice;
  }

  const categorySummary = db
    .prepare(`
      SELECT c.id, c.nameAr, c.nameEn, c.color,
             COUNT(DISTINCT p.id) as productCount,
             COALESCE(SUM(b.quantity), 0) as totalUnits
      FROM ProductCategories c
      LEFT JOIN Products p ON p.categoryId = c.id
      LEFT JOIN ProductBatches b ON b.productId = p.id
      GROUP BY c.id
      ORDER BY totalUnits DESC
    `)
    .all();

  const recentTransactions = db
    .prepare(`
      SELECT t.*, p.name as productName, p.nameEn as productNameEn, p.unit as productUnit, b.batchNumber
      FROM InventoryTransactions t
      JOIN Products p ON t.productId = p.id
      LEFT JOIN ProductBatches b ON t.batchId = b.id
      ORDER BY t.createdAt DESC, t.id DESC
      LIMIT 8
    `)
    .all();

  res.json({
    metrics: {
      totalProducts,
      validProducts,
      expiringSoonProducts,
      expiredProducts,
      lowStockProducts,
      totalInventoryCost: Number(totalInventoryCost.toFixed(2)),
      totalInventoryRetail: Number(totalInventoryRetail.toFixed(2)),
      totalUnits,
    },
    categorySummary,
    recentTransactions,
    products,
  });
});

// Products CRUD
app.get('/api/products', (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search : '';
  const status = typeof req.query.status === 'string' ? req.query.status : 'all';
  const categoryId = req.query.categoryId ? Number(req.query.categoryId) : undefined;
  const products = getEnrichedProducts({ search, status, categoryId });
  res.json(products);
});

app.get('/api/products/:id', (req, res) => {
  const id = Number(req.params.id);
  const all = getEnrichedProducts();
  const product = all.find((p) => p.id === id);
  if (!product) return res.status(404).json({ error: 'Product not found' });

  const transactions = db
    .prepare(`
      SELECT t.*, b.batchNumber
      FROM InventoryTransactions t
      LEFT JOIN ProductBatches b ON t.batchId = b.id
      WHERE t.productId = ?
      ORDER BY t.createdAt DESC, t.id DESC
    `)
    .all(id);

  res.json({ ...product, transactions });
});

app.post('/api/products', (req, res) => {
  const {
    name,
    nameEn = '',
    sku,
    barcode = '',
    categoryId = null,
    supplierId = null,
    imageUrl = '',
    purchasePrice = 0,
    sellingPrice = 0,
    minStockThreshold = 5,
    unit = 'قطعة',
    storageLocation = '',
    notes = '',
    alertsEnabled = true,
    initialBatch,
  } = req.body;

  if (!name || !String(name).trim()) {
    return res.status(400).json({ error: 'Product name is required' });
  }
  if (!initialBatch?.expiryDate) {
    return res.status(400).json({ error: 'Expiry date is required' });
  }

  const now = new Date().toISOString();
  const finalSku = sku && String(sku).trim() ? String(sku).trim() : `FS-${Date.now().toString().slice(-6)}`;

  const tx = db.transaction(() => {
    const info = db
      .prepare(`
        INSERT INTO Products (name, nameEn, sku, barcode, categoryId, supplierId, imageUrl, purchasePrice, sellingPrice, minStockThreshold, unit, storageLocation, notes, alertsEnabled, createdAt, updatedAt)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        String(name).trim(),
        String(nameEn || '').trim(),
        finalSku,
        String(barcode || '').trim(),
        categoryId ? Number(categoryId) : null,
        supplierId ? Number(supplierId) : null,
        imageUrl || '',
        Number(purchasePrice) || 0,
        Number(sellingPrice) || 0,
        Number(minStockThreshold) || 0,
        unit || 'قطعة',
        storageLocation || '',
        notes || '',
        alertsEnabled ? 1 : 0,
        now,
        now
      );

    const productId = Number(info.lastInsertRowid);
    const qty = Math.max(0, Number(initialBatch.quantity) || 0);
    const batchNumber = initialBatch.batchNumber?.trim() || `B-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}`;

    const batchInfo = db
      .prepare(`
        INSERT INTO ProductBatches (productId, batchNumber, quantity, initialQuantity, productionDate, expiryDate, storageLocation, notes, createdAt)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        productId,
        batchNumber,
        qty,
        qty,
        initialBatch.productionDate || '',
        initialBatch.expiryDate,
        initialBatch.storageLocation || storageLocation || '',
        initialBatch.notes || '',
        now
      );

    if (qty > 0) {
      db.prepare(`
        INSERT INTO InventoryTransactions (productId, batchId, type, quantity, unitCost, unitPrice, notes, createdBy, createdAt)
        VALUES (?, ?, 'in', ?, ?, ?, ?, 'مدير المخزون', ?)
      `).run(
        productId,
        Number(batchInfo.lastInsertRowid),
        qty,
        Number(purchasePrice) || 0,
        Number(sellingPrice) || 0,
        'إضافة مخزون أولي للمنتج',
        now
      );
    }

    return productId;
  });

  try {
    const productId = tx();
    syncNotifications();
    const created = getEnrichedProducts().find((p) => p.id === productId);
    res.status(201).json(created);
  } catch (err: any) {
    if (String(err.message || '').includes('UNIQUE constraint failed')) {
      return res.status(400).json({ error: 'Product SKU already exists' });
    }
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/products/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM Products WHERE id = ?').get(id) as any;
  if (!existing) return res.status(404).json({ error: 'Product not found' });

  const {
    name = existing.name,
    nameEn = existing.nameEn,
    sku = existing.sku,
    barcode = existing.barcode,
    categoryId = existing.categoryId,
    supplierId = existing.supplierId,
    imageUrl = existing.imageUrl,
    purchasePrice = existing.purchasePrice,
    sellingPrice = existing.sellingPrice,
    minStockThreshold = existing.minStockThreshold,
    unit = existing.unit,
    storageLocation = existing.storageLocation,
    notes = existing.notes,
    alertsEnabled = Boolean(existing.alertsEnabled),
  } = req.body;

  const now = new Date().toISOString();
  const finalSku = String(sku || '').trim() || existing.sku;
  try {
    db.prepare(`
      UPDATE Products
      SET name = ?, nameEn = ?, sku = ?, barcode = ?, categoryId = ?, supplierId = ?, imageUrl = ?,
          purchasePrice = ?, sellingPrice = ?, minStockThreshold = ?, unit = ?, storageLocation = ?,
          notes = ?, alertsEnabled = ?, updatedAt = ?
      WHERE id = ?
    `).run(
      String(name).trim() || existing.name,
      String(nameEn || '').trim(),
      finalSku,
      String(barcode || '').trim(),
      categoryId ? Number(categoryId) : null,
      supplierId ? Number(supplierId) : null,
      imageUrl || '',
      Number(purchasePrice) || 0,
      Number(sellingPrice) || 0,
      Number(minStockThreshold) || 0,
      unit || 'قطعة',
      storageLocation || '',
      notes || '',
      alertsEnabled ? 1 : 0,
      now,
      id
    );

    if (!alertsEnabled) {
      db.prepare('DELETE FROM Notifications WHERE productId = ?').run(id);
    }
    syncNotifications();
    const updated = getEnrichedProducts().find((p) => p.id === id);
    res.json(updated);
  } catch (err: any) {
    if (String(err.message || '').includes('UNIQUE constraint failed')) {
      return res.status(400).json({ error: 'Product SKU already exists' });
    }
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/products/:id', (req, res) => {
  const id = Number(req.params.id);
  const info = db.prepare('DELETE FROM Products WHERE id = ?').run(id);
  if (info.changes === 0) return res.status(404).json({ error: 'Product not found' });
  res.json({ ok: true });
});

// Product Batches CRUD
app.post('/api/products/:id/batches', (req, res) => {
  const productId = Number(req.params.id);
  const product = db.prepare('SELECT * FROM Products WHERE id = ?').get(productId) as any;
  if (!product) return res.status(404).json({ error: 'Product not found' });

  const { batchNumber, quantity, productionDate = '', expiryDate, storageLocation = '', notes = '' } = req.body;
  if (!expiryDate) return res.status(400).json({ error: 'Expiry date is required' });

  const now = new Date().toISOString();
  const qty = Math.max(0, Number(quantity) || 0);
  const finalBatchNo = batchNumber?.trim() || `B-${Date.now().toString().slice(-5)}`;

  const tx = db.transaction(() => {
    const info = db
      .prepare(`
        INSERT INTO ProductBatches (productId, batchNumber, quantity, initialQuantity, productionDate, expiryDate, storageLocation, notes, createdAt)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(productId, finalBatchNo, qty, qty, productionDate, expiryDate, storageLocation || product.storageLocation || '', notes, now);

    const batchId = Number(info.lastInsertRowid);
    if (qty > 0) {
      db.prepare(`
        INSERT INTO InventoryTransactions (productId, batchId, type, quantity, unitCost, unitPrice, notes, createdBy, createdAt)
        VALUES (?, ?, 'in', ?, ?, ?, ?, 'مدير المخزون', ?)
      `).run(productId, batchId, qty, product.purchasePrice, product.sellingPrice, `إضافة دفعة جديدة (${finalBatchNo})`, now);
    }

    db.prepare('UPDATE Products SET updatedAt = ? WHERE id = ?').run(now, productId);
    return batchId;
  });

  const batchId = tx();
  syncNotifications();
  const updated = getEnrichedProducts().find((p) => p.id === productId);
  res.status(201).json({ batchId, product: updated });
});

app.put('/api/batches/:batchId', (req, res) => {
  const batchId = Number(req.params.batchId);
  const existing = db.prepare('SELECT * FROM ProductBatches WHERE id = ?').get(batchId) as any;
  if (!existing) return res.status(404).json({ error: 'Batch not found' });

  const {
    batchNumber = existing.batchNumber,
    quantity = existing.quantity,
    productionDate = existing.productionDate,
    expiryDate = existing.expiryDate,
    storageLocation = existing.storageLocation,
    notes = existing.notes,
  } = req.body;

  const newQty = Math.max(0, Number(quantity));
  const diff = newQty - existing.quantity;
  const now = new Date().toISOString();

  db.transaction(() => {
    db.prepare(`
      UPDATE ProductBatches
      SET batchNumber = ?, quantity = ?, productionDate = ?, expiryDate = ?, storageLocation = ?, notes = ?
      WHERE id = ?
    `).run(batchNumber, newQty, productionDate, expiryDate, storageLocation, notes, batchId);

    if (diff !== 0) {
      const product = db.prepare('SELECT purchasePrice, sellingPrice FROM Products WHERE id = ?').get(existing.productId) as any;
      db.prepare(`
        INSERT INTO InventoryTransactions (productId, batchId, type, quantity, unitCost, unitPrice, notes, createdBy, createdAt)
        VALUES (?, ?, 'adjustment', ?, ?, ?, ?, 'مدير المخزون', ?)
      `).run(
        existing.productId,
        batchId,
        Math.abs(diff),
        product?.purchasePrice || 0,
        product?.sellingPrice || 0,
        diff > 0 ? `تعديل زيادة كمية (+${diff})` : `تعديل نقص كمية (-${Math.abs(diff)})`,
        now
      );
    }
    db.prepare('UPDATE Products SET updatedAt = ? WHERE id = ?').run(now, existing.productId);
  })();

  // Clean old expiry notifications for this batch if date changed
  if (expiryDate !== existing.expiryDate || newQty === 0) {
    db.prepare('DELETE FROM Notifications WHERE batchId = ?').run(batchId);
  }
  syncNotifications();

  const updated = getEnrichedProducts().find((p) => p.id === existing.productId);
  res.json(updated);
});

app.delete('/api/batches/:batchId', (req, res) => {
  const batchId = Number(req.params.batchId);
  const existing = db.prepare('SELECT productId FROM ProductBatches WHERE id = ?').get(batchId) as { productId: number } | undefined;
  if (!existing) return res.status(404).json({ error: 'Batch not found' });

  db.prepare('DELETE FROM ProductBatches WHERE id = ?').run(batchId);
  syncNotifications();
  const updated = getEnrichedProducts().find((p) => p.id === existing.productId);
  res.json({ ok: true, product: updated });
});

// Categories CRUD
app.get('/api/categories', (_req, res) => {
  res.json(db.prepare('SELECT * FROM ProductCategories ORDER BY id ASC').all());
});

app.post('/api/categories', (req, res) => {
  const { nameAr, nameEn, color = '#2563EB', icon = 'Package' } = req.body;
  if (!nameAr && !nameEn) return res.status(400).json({ error: 'Category name is required' });
  const now = new Date().toISOString();
  const info = db
    .prepare('INSERT INTO ProductCategories (nameAr, nameEn, color, icon, createdAt) VALUES (?, ?, ?, ?, ?)')
    .run(nameAr || nameEn, nameEn || nameAr, color, icon, now);
  res.status(201).json(db.prepare('SELECT * FROM ProductCategories WHERE id = ?').get(info.lastInsertRowid));
});

app.put('/api/categories/:id', (req, res) => {
  const id = Number(req.params.id);
  const { nameAr, nameEn, color, icon } = req.body;
  db.prepare('UPDATE ProductCategories SET nameAr = ?, nameEn = ?, color = ?, icon = ? WHERE id = ?').run(nameAr, nameEn, color, icon, id);
  res.json(db.prepare('SELECT * FROM ProductCategories WHERE id = ?').get(id));
});

app.delete('/api/categories/:id', (req, res) => {
  db.prepare('DELETE FROM ProductCategories WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

// Suppliers CRUD
app.get('/api/suppliers', (_req, res) => {
  res.json(db.prepare('SELECT * FROM Suppliers ORDER BY id ASC').all());
});

app.post('/api/suppliers', (req, res) => {
  const { name, phone = '', email = '', address = '', notes = '' } = req.body;
  if (!name) return res.status(400).json({ error: 'Supplier name is required' });
  const now = new Date().toISOString();
  const info = db
    .prepare('INSERT INTO Suppliers (name, phone, email, address, notes, createdAt) VALUES (?, ?, ?, ?, ?, ?)')
    .run(name, phone, email, address, notes, now);
  res.status(201).json(db.prepare('SELECT * FROM Suppliers WHERE id = ?').get(info.lastInsertRowid));
});

app.delete('/api/suppliers/:id', (req, res) => {
  db.prepare('DELETE FROM Suppliers WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

// Inventory Transactions
app.get('/api/transactions', (req, res) => {
  const type = typeof req.query.type === 'string' ? req.query.type : 'all';
  const productId = req.query.productId ? Number(req.query.productId) : null;

  let query = `
    SELECT t.*, p.name as productName, p.nameEn as productNameEn, p.sku as productSku, p.unit as productUnit, p.imageUrl as productImage,
           b.batchNumber, b.expiryDate as batchExpiryDate
    FROM InventoryTransactions t
    JOIN Products p ON t.productId = p.id
    LEFT JOIN ProductBatches b ON t.batchId = b.id
    WHERE 1=1
  `;
  const params: any[] = [];
  if (type && type !== 'all') {
    query += ' AND t.type = ?';
    params.push(type);
  }
  if (productId) {
    query += ' AND t.productId = ?';
    params.push(productId);
  }
  query += ' ORDER BY t.createdAt DESC, t.id DESC LIMIT 200';

  res.json(db.prepare(query).all(...params));
});

app.post('/api/transactions', (req, res) => {
  const { productId, batchId, type, quantity, notes = '', createdBy = 'مدير المخزون' } = req.body;
  const qty = Math.max(1, Number(quantity) || 0);
  if (!productId || !type || qty <= 0) {
    return res.status(400).json({ error: 'Valid productId, type, and positive quantity are required' });
  }

  const product = db.prepare('SELECT * FROM Products WHERE id = ?').get(Number(productId)) as any;
  if (!product) return res.status(404).json({ error: 'Product not found' });

  const now = new Date().toISOString();

  try {
    const result = db.transaction(() => {
      let targetBatch: any = null;
      if (batchId) {
        targetBatch = db.prepare('SELECT * FROM ProductBatches WHERE id = ? AND productId = ?').get(Number(batchId), product.id);
      } else if (type === 'in') {
        // Restock into the latest-expiring batch
        targetBatch = db.prepare('SELECT * FROM ProductBatches WHERE productId = ? ORDER BY expiryDate DESC, id DESC LIMIT 1').get(product.id);
      } else {
        // FEFO (First Expired, First Out) for outbound stock
        targetBatch = db
          .prepare('SELECT * FROM ProductBatches WHERE productId = ? AND quantity > 0 ORDER BY expiryDate ASC, id ASC LIMIT 1')
          .get(product.id);
        if (!targetBatch) {
          const anyBatch = db.prepare('SELECT * FROM ProductBatches WHERE productId = ? LIMIT 1').get(product.id);
          if (anyBatch) {
            throw new Error('INSUFFICIENT_STOCK');
          }
        }
      }

      if (!targetBatch) {
        throw new Error('NO_BATCH');
      }

      if (type === 'in') {
        db.prepare('UPDATE ProductBatches SET quantity = quantity + ? WHERE id = ?').run(qty, targetBatch.id);
      } else {
        if (targetBatch.quantity < qty) {
          throw new Error('INSUFFICIENT_STOCK');
        }
        db.prepare('UPDATE ProductBatches SET quantity = quantity - ? WHERE id = ?').run(qty, targetBatch.id);
      }

      const txInfo = db
        .prepare(`
          INSERT INTO InventoryTransactions (productId, batchId, type, quantity, unitCost, unitPrice, notes, createdBy, createdAt)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `)
        .run(product.id, targetBatch.id, type, qty, product.purchasePrice, product.sellingPrice, notes, createdBy, now);

      db.prepare('UPDATE Products SET updatedAt = ? WHERE id = ?').run(now, product.id);
      return Number(txInfo.lastInsertRowid);
    })();

    syncNotifications();
    const createdTx = db
      .prepare(`
        SELECT t.*, p.name as productName, p.nameEn as productNameEn, p.unit as productUnit, b.batchNumber
        FROM InventoryTransactions t
        JOIN Products p ON t.productId = p.id
        LEFT JOIN ProductBatches b ON t.batchId = b.id
        WHERE t.id = ?
      `)
      .get(result);
    res.status(201).json(createdTx);
  } catch (err: any) {
    if (err.message === 'INSUFFICIENT_STOCK') {
      return res.status(400).json({ error: 'Insufficient batch quantity for this transaction' });
    }
    if (err.message === 'NO_BATCH') {
      return res.status(400).json({ error: 'No batch available for this product' });
    }
    res.status(500).json({ error: err.message });
  }
});

// Notifications
app.get('/api/notifications', (_req, res) => {
  syncNotifications();
  const rows = db
    .prepare(`
      SELECT n.*, p.name as productName, p.nameEn as productNameEn, p.imageUrl as productImage, b.batchNumber, b.expiryDate
      FROM Notifications n
      LEFT JOIN Products p ON n.productId = p.id
      LEFT JOIN ProductBatches b ON n.batchId = b.id
      ORDER BY n.isRead ASC, n.createdAt DESC, n.id DESC
    `)
    .all();
  res.json(
    rows.map((r: any) => ({
      ...r,
      isRead: Boolean(r.isRead),
    }))
  );
});

app.post('/api/notifications/sync', (_req, res) => {
  const newCount = syncNotifications();
  res.json({ ok: true, newCount });
});

app.patch('/api/notifications/:id/read', (req, res) => {
  db.prepare('UPDATE Notifications SET isRead = 1 WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

app.post('/api/notifications/read-all', (_req, res) => {
  db.prepare('UPDATE Notifications SET isRead = 1').run();
  res.json({ ok: true });
});

app.delete('/api/notifications/:id', (req, res) => {
  db.prepare('DELETE FROM Notifications WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

app.delete('/api/notifications', (req, res) => {
  const mode = req.query.mode;
  if (mode === 'read') {
    db.prepare('DELETE FROM Notifications WHERE isRead = 1').run();
  } else {
    db.prepare('DELETE FROM Notifications').run();
  }
  res.json({ ok: true });
});

// Reports & Analytics
app.get('/api/reports', (_req, res) => {
  const products = getEnrichedProducts();

  const expiryReport = {
    valid: products.filter((p) => p.expiryStatus === 'valid'),
    expiringSoon: products.filter((p) => p.expiryStatus === 'expiring_soon'),
    expired: products.filter((p) => p.expiryStatus === 'expired'),
    lowStock: products.filter((p) => p.isLowStock),
  };

  // Expiry & damage losses
  const expiredBatches = db
    .prepare(`
      SELECT b.*, p.name as productName, p.nameEn as productNameEn, p.sku, p.purchasePrice, p.sellingPrice, p.unit,
             c.nameAr as categoryNameAr, c.nameEn as categoryNameEn
      FROM ProductBatches b
      JOIN Products p ON b.productId = p.id
      LEFT JOIN ProductCategories c ON p.categoryId = c.id
      WHERE b.quantity > 0
    `)
    .all() as any[];

  const expiredItems = expiredBatches
    .map((b) => ({ ...b, daysLeft: diffDaysFromToday(b.expiryDate) }))
    .filter((b) => b.daysLeft < 0);

  const damagedOrWriteoffTxs = db
    .prepare(`
      SELECT t.*, p.name as productName, p.nameEn as productNameEn, p.unit
      FROM InventoryTransactions t
      JOIN Products p ON t.productId = p.id
      WHERE t.type IN ('damaged', 'expired_writeoff')
      ORDER BY t.createdAt DESC
    `)
    .all() as any[];

  const activeExpiredLossCost = expiredItems.reduce((s, b) => s + b.quantity * b.purchasePrice, 0);
  const activeExpiredLossRetail = expiredItems.reduce((s, b) => s + b.quantity * b.sellingPrice, 0);
  const writeoffLossCost = damagedOrWriteoffTxs.reduce((s, t) => s + t.quantity * t.unitCost, 0);

  // Top consumed / sold products
  const topConsumed = db
    .prepare(`
      SELECT p.id, p.name, p.nameEn, p.unit, p.imageUrl,
             SUM(CASE WHEN t.type IN ('sale', 'consume') THEN t.quantity ELSE 0 END) as consumedQty,
             SUM(CASE WHEN t.type = 'sale' THEN t.quantity * t.unitPrice ELSE 0 END) as salesRevenue
      FROM Products p
      LEFT JOIN InventoryTransactions t ON t.productId = p.id
      GROUP BY p.id
      HAVING consumedQty > 0
      ORDER BY consumedQty DESC
      LIMIT 8
    `)
    .all();

  // Movement summary by type
  const movementByType = db
    .prepare(`
      SELECT type, COUNT(*) as count, SUM(quantity) as totalQty, SUM(quantity * unitCost) as totalCost
      FROM InventoryTransactions
      GROUP BY type
    `)
    .all();

  const recentMovements = db
    .prepare(`
      SELECT t.*, p.name as productName, p.nameEn as productNameEn, p.unit, b.batchNumber
      FROM InventoryTransactions t
      JOIN Products p ON t.productId = p.id
      LEFT JOIN ProductBatches b ON t.batchId = b.id
      ORDER BY t.createdAt DESC
      LIMIT 100
    `)
    .all();

  res.json({
    expiryBreakdown: [
      { key: 'valid', count: expiryReport.valid.length },
      { key: 'expiring_soon', count: expiryReport.expiringSoon.length },
      { key: 'expired', count: expiryReport.expired.length },
    ],
    expiryReport,
    losses: {
      activeExpiredLossCost: Number(activeExpiredLossCost.toFixed(2)),
      activeExpiredLossRetail: Number(activeExpiredLossRetail.toFixed(2)),
      writeoffLossCost: Number(writeoffLossCost.toFixed(2)),
      totalLossCost: Number((activeExpiredLossCost + writeoffLossCost).toFixed(2)),
      expiredBatches: expiredItems,
      writeoffTransactions: damagedOrWriteoffTxs,
    },
    topConsumed,
    movementByType,
    recentMovements,
  });
});

// Settings
app.get('/api/settings', (_req, res) => {
  const settings = db.prepare('SELECT * FROM AppSettings WHERE id = 1').get() as any;
  res.json({
    ...settings,
    alertDays: JSON.parse(settings.alertDaysJson || '[30,15,7,3,0]'),
    notificationsEnabled: Boolean(settings.notificationsEnabled),
    soundEnabled: Boolean(settings.soundEnabled),
    pushEnabled: Boolean(settings.pushEnabled),
    emailNotificationsEnabled: Boolean(settings.emailNotificationsEnabled),
    pinEnabled: Boolean(settings.pinEnabled),
    biometricEnabled: Boolean(settings.biometricEnabled),
    preExpiryAlarmEnabled: Boolean(settings.preExpiryAlarmEnabled ?? 1),
    alarmTime: settings.alarmTime || '09:00',
    alarmLeadDays: Number(settings.alarmLeadDays ?? 7),
    alarmLastTriggeredDate: settings.alarmLastTriggeredDate || '',
  });
});

app.put('/api/settings', (req, res) => {
  const cur = db.prepare('SELECT * FROM AppSettings WHERE id = 1').get() as any;
  const {
    language = cur.language,
    theme = cur.theme,
    currency = cur.currency,
    alertDays,
    notificationsEnabled = Boolean(cur.notificationsEnabled),
    soundEnabled = Boolean(cur.soundEnabled),
    soundStyle = cur.soundStyle,
    pushEnabled = Boolean(cur.pushEnabled),
    emailNotificationsEnabled = Boolean(cur.emailNotificationsEnabled),
    notificationEmail = cur.notificationEmail,
    webhookUrl = cur.webhookUrl,
    pinEnabled = Boolean(cur.pinEnabled),
    pinLength = cur.pinLength,
    autoLockMinutes = cur.autoLockMinutes,
    biometricEnabled = Boolean(cur.biometricEnabled),
    preExpiryAlarmEnabled = Boolean(cur.preExpiryAlarmEnabled ?? 1),
    alarmTime = cur.alarmTime || '09:00',
    alarmLeadDays = cur.alarmLeadDays ?? 7,
    alarmLastTriggeredDate = cur.alarmLastTriggeredDate || '',
    storeName = cur.storeName,
  } = req.body;

  const alertDaysJson = Array.isArray(alertDays) ? JSON.stringify(alertDays.map(Number)) : cur.alertDaysJson;
  const now = new Date().toISOString();

  db.prepare(`
    UPDATE AppSettings
    SET language = ?, theme = ?, currency = ?, alertDaysJson = ?, notificationsEnabled = ?,
        soundEnabled = ?, soundStyle = ?, pushEnabled = ?, emailNotificationsEnabled = ?,
        notificationEmail = ?, webhookUrl = ?, pinEnabled = ?, pinLength = ?,
        autoLockMinutes = ?, biometricEnabled = ?, preExpiryAlarmEnabled = ?,
        alarmTime = ?, alarmLeadDays = ?, alarmLastTriggeredDate = ?, storeName = ?, updatedAt = ?
    WHERE id = 1
  `).run(
    language,
    theme,
    currency,
    alertDaysJson,
    notificationsEnabled ? 1 : 0,
    soundEnabled ? 1 : 0,
    soundStyle,
    pushEnabled ? 1 : 0,
    emailNotificationsEnabled ? 1 : 0,
    notificationEmail || '',
    webhookUrl || '',
    pinEnabled ? 1 : 0,
    Number(pinLength) === 6 ? 6 : 4,
    Number(autoLockMinutes) || 0,
    biometricEnabled ? 1 : 0,
    preExpiryAlarmEnabled ? 1 : 0,
    String(alarmTime || '09:00'),
    Math.max(0, Number(alarmLeadDays) || 0),
    String(alarmLastTriggeredDate || ''),
    storeName || 'متجر فريش ستوك',
    now
  );

  syncNotifications();
  const updated = db.prepare('SELECT * FROM AppSettings WHERE id = 1').get() as any;
  res.json({
    ...updated,
    alertDays: JSON.parse(updated.alertDaysJson),
    notificationsEnabled: Boolean(updated.notificationsEnabled),
    soundEnabled: Boolean(updated.soundEnabled),
    pushEnabled: Boolean(updated.pushEnabled),
    emailNotificationsEnabled: Boolean(updated.emailNotificationsEnabled),
    pinEnabled: Boolean(updated.pinEnabled),
    biometricEnabled: Boolean(updated.biometricEnabled),
    preExpiryAlarmEnabled: Boolean(updated.preExpiryAlarmEnabled ?? 1),
    alarmTime: updated.alarmTime || '09:00',
    alarmLeadDays: Number(updated.alarmLeadDays ?? 7),
    alarmLastTriggeredDate: updated.alarmLastTriggeredDate || '',
  });
});

// Security & PIN Authentication
app.get('/api/auth/status', (_req, res) => {
  const settings = db.prepare('SELECT pinEnabled, pinLength, autoLockMinutes, biometricEnabled FROM AppSettings WHERE id = 1').get() as any;
  const user = db.prepare('SELECT id, name, pinHash, pinLength, biometricCredentialId FROM Users LIMIT 1').get() as any;
  res.json({
    pinEnabled: Boolean(settings?.pinEnabled) && Boolean(user?.pinHash),
    pinLength: settings?.pinLength || user?.pinLength || 4,
    autoLockMinutes: settings?.autoLockMinutes ?? 5,
    biometricEnabled: Boolean(settings?.biometricEnabled) && Boolean(user?.biometricCredentialId),
    hasPin: Boolean(user?.pinHash),
    userName: user?.name || 'مدير المخزون',
    biometricCredentialId: user?.biometricCredentialId || '',
  });
});

app.post('/api/auth/verify-pin', (req, res) => {
  const { pin } = req.body;
  const user = db.prepare('SELECT id, pinHash FROM Users LIMIT 1').get() as any;
  if (!user || !user.pinHash) {
    return res.json({ valid: true });
  }
  if (!pin || hashPin(String(pin)) !== user.pinHash) {
    return res.status(401).json({ valid: false, error: 'Invalid PIN' });
  }
  res.json({ valid: true });
});

app.post('/api/auth/set-pin', (req, res) => {
  const { currentPin, newPin, pinLength = 4, enable = true } = req.body;
  const user = db.prepare('SELECT id, pinHash FROM Users LIMIT 1').get() as any;
  if (!user) return res.status(404).json({ error: 'User not found' });

  if (user.pinHash && enable) {
    if (!currentPin || hashPin(String(currentPin)) !== user.pinHash) {
      return res.status(401).json({ error: 'Current PIN is incorrect' });
    }
  }

  if (!enable) {
    if (user.pinHash && (!currentPin || hashPin(String(currentPin)) !== user.pinHash)) {
      return res.status(401).json({ error: 'Current PIN is required to disable PIN lock' });
    }
    db.prepare('UPDATE AppSettings SET pinEnabled = 0 WHERE id = 1').run();
    db.prepare('UPDATE Users SET pinHash = ? WHERE id = ?').run('', user.id);
    return res.json({ ok: true, pinEnabled: false, hasPin: false });
  }

  const cleanPin = String(newPin || '').replace(/\D/g, '');
  const len = Number(pinLength) === 6 ? 6 : 4;
  if (cleanPin.length !== len) {
    return res.status(400).json({ error: `PIN must be ${len} digits` });
  }

  db.prepare('UPDATE Users SET pinHash = ?, pinLength = ? WHERE id = ?').run(hashPin(cleanPin), len, user.id);
  db.prepare('UPDATE AppSettings SET pinEnabled = 1, pinLength = ? WHERE id = 1').run(len);
  res.json({ ok: true, pinEnabled: true, pinLength: len, hasPin: true });
});

app.post('/api/auth/biometric', (req, res) => {
  const { credentialId = '', enabled = false } = req.body;
  const user = db.prepare('SELECT id FROM Users LIMIT 1').get() as any;
  if (!user) return res.status(404).json({ error: 'User not found' });

  db.prepare('UPDATE Users SET biometricCredentialId = ? WHERE id = ?').run(credentialId, user.id);
  db.prepare('UPDATE AppSettings SET biometricEnabled = ? WHERE id = 1').run(enabled ? 1 : 0);
  res.json({ ok: true, biometricEnabled: Boolean(enabled) });
});

// Backup & Restore + Bulk Import
app.get('/api/backup/export', (_req, res) => {
  const snapshot = {
    exportedAt: new Date().toISOString(),
    version: '2.4.0',
    tables: {
      Users: db.prepare('SELECT id, name, email, role, pinLength, createdAt FROM Users').all(),
      ProductCategories: db.prepare('SELECT * FROM ProductCategories').all(),
      Suppliers: db.prepare('SELECT * FROM Suppliers').all(),
      Products: db.prepare('SELECT * FROM Products').all(),
      ProductBatches: db.prepare('SELECT * FROM ProductBatches').all(),
      InventoryTransactions: db.prepare('SELECT * FROM InventoryTransactions').all(),
      Notifications: db.prepare('SELECT * FROM Notifications').all(),
      AppSettings: db.prepare('SELECT * FROM AppSettings').all(),
    },
  };
  res.json(snapshot);
});

app.post('/api/backup/restore', (req, res) => {
  const { tables } = req.body;
  if (!tables || !Array.isArray(tables.Products) || !Array.isArray(tables.ProductBatches)) {
    return res.status(400).json({ error: 'Invalid backup file format' });
  }

  try {
    db.transaction(() => {
      db.pragma('foreign_keys = OFF');
      db.exec(`
        DELETE FROM Notifications;
        DELETE FROM InventoryTransactions;
        DELETE FROM ProductBatches;
        DELETE FROM Products;
        DELETE FROM Suppliers;
        DELETE FROM ProductCategories;
      `);

      if (Array.isArray(tables.ProductCategories)) {
        const stmt = db.prepare('INSERT INTO ProductCategories (id, nameAr, nameEn, color, icon, createdAt) VALUES (?, ?, ?, ?, ?, ?)');
        for (const c of tables.ProductCategories) {
          stmt.run(c.id, c.nameAr, c.nameEn, c.color || '#2563EB', c.icon || 'Package', c.createdAt || new Date().toISOString());
        }
      }
      if (Array.isArray(tables.Suppliers)) {
        const stmt = db.prepare('INSERT INTO Suppliers (id, name, phone, email, address, notes, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?)');
        for (const s of tables.Suppliers) {
          stmt.run(s.id, s.name, s.phone || '', s.email || '', s.address || '', s.notes || '', s.createdAt || new Date().toISOString());
        }
      }
      for (const p of tables.Products) {
        db.prepare(`
          INSERT INTO Products (id, name, nameEn, sku, barcode, categoryId, supplierId, imageUrl, purchasePrice, sellingPrice, minStockThreshold, unit, storageLocation, notes, alertsEnabled, createdAt, updatedAt)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          p.id, p.name, p.nameEn || '', p.sku, p.barcode || '', p.categoryId || null, p.supplierId || null,
          p.imageUrl || '', p.purchasePrice || 0, p.sellingPrice || 0, p.minStockThreshold ?? 5,
          p.unit || 'قطعة', p.storageLocation || '', p.notes || '', p.alertsEnabled ?? 1,
          p.createdAt || new Date().toISOString(), p.updatedAt || new Date().toISOString()
        );
      }
      for (const b of tables.ProductBatches) {
        db.prepare(`
          INSERT INTO ProductBatches (id, productId, batchNumber, quantity, initialQuantity, productionDate, expiryDate, storageLocation, notes, createdAt)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          b.id, b.productId, b.batchNumber, b.quantity || 0, b.initialQuantity || b.quantity || 0,
          b.productionDate || '', b.expiryDate, b.storageLocation || '', b.notes || '', b.createdAt || new Date().toISOString()
        );
      }
      if (Array.isArray(tables.InventoryTransactions)) {
        const stmt = db.prepare(`
          INSERT INTO InventoryTransactions (id, productId, batchId, type, quantity, unitCost, unitPrice, notes, createdBy, createdAt)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        for (const t of tables.InventoryTransactions) {
          stmt.run(t.id, t.productId, t.batchId || null, t.type, t.quantity, t.unitCost || 0, t.unitPrice || 0, t.notes || '', t.createdBy || 'System', t.createdAt || new Date().toISOString());
        }
      }
      db.pragma('foreign_keys = ON');
    })();

    syncNotifications();
    res.json({ ok: true });
  } catch (err: any) {
    db.pragma('foreign_keys = ON');
    res.status(500).json({ error: err.message });
  }
});

function normalizeImportDate(val: unknown): string {
  if (val === null || val === undefined || val === '') return '';
  if (typeof val === 'number' && Number.isFinite(val)) {
    // Excel serial date (days since 1899-12-30)
    const utcMs = Math.round((val - 25569) * 86400 * 1000);
    const d = new Date(utcMs);
    if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  }
  const str = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10);
  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
  return '';
}

app.post('/api/products/import', (req, res) => {
  const { rows } = req.body;
  if (!Array.isArray(rows) || rows.length === 0) {
    return res.status(400).json({ error: 'No rows provided for import' });
  }

  const now = new Date().toISOString();
  let imported = 0;

  db.transaction(() => {
    for (const r of rows) {
      const name = r.name || r['اسم المنتج'] || r.Name;
      const rawExpiry = r.expiryDate || r['تاريخ الانتهاء'] || r.ExpiryDate;
      const expiryDate = normalizeImportDate(rawExpiry);
      if (!name || !expiryDate) continue;

      const qty = Math.max(0, Number(r.quantity ?? r['الكمية'] ?? r.Quantity ?? 10));
      let sku = String(r.sku || r['رقم المنتج'] || r.SKU || `IMP-${Date.now().toString().slice(-5)}-${imported}`).trim();
      const existsSku = db.prepare('SELECT id FROM Products WHERE sku = ?').get(sku);
      if (existsSku) {
        sku = `${sku}-${Date.now().toString().slice(-4)}-${imported}`;
      }

      const info = db
        .prepare(`
          INSERT INTO Products (name, nameEn, sku, barcode, purchasePrice, sellingPrice, minStockThreshold, unit, storageLocation, notes, alertsEnabled, createdAt, updatedAt)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
        `)
        .run(
          String(name).trim(),
          String(r.nameEn || '').trim(),
          sku,
          String(r.barcode || r['الباركود'] || '').trim(),
          Number(r.purchasePrice ?? r['سعر الشراء'] ?? 0) || 0,
          Number(r.sellingPrice ?? r['سعر البيع'] ?? 0) || 0,
          Number.isFinite(Number(r.minStockThreshold)) ? Math.max(0, Number(r.minStockThreshold)) : 5,
          String(r.unit || r['الوحدة'] || 'قطعة'),
          String(r.storageLocation || r['مكان التخزين'] || ''),
          String(r.notes || ''),
          now,
          now
        );
      const productId = Number(info.lastInsertRowid);
      const prodDate = normalizeImportDate(r.productionDate || r['تاريخ الإنتاج'] || '');
      db.prepare(`
        INSERT INTO ProductBatches (productId, batchNumber, quantity, initialQuantity, productionDate, expiryDate, storageLocation, createdAt)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(productId, String(r.batchNumber || `B-IMP-${imported + 1}`), qty, qty, prodDate, expiryDate, String(r.storageLocation || ''), now);
      imported++;
    }
  })();

  syncNotifications();
  res.json({ ok: true, imported });
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FreshStock server listening on http://localhost:${PORT}`);
  });
}

startServer();
