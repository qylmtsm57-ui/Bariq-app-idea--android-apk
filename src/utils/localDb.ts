import {
  AppNotification,
  AppSettings,
  AuthStatus,
  DashboardData,
  InventoryTransaction,
  NotificationType,
  Product,
  ProductBatch,
  ProductCategory,
  Supplier,
  TransactionType,
  UserProfile,
} from '../types';

interface LocalUserRecord {
  id: number;
  name: string;
  email: string;
  role: string;
  pinHash: string;
  pinSalt: string;
  pinLength: 4 | 6;
  biometricCredentialId: string;
  createdAt: string;
}

interface LocalProductRecord {
  id: number;
  name: string;
  nameEn: string;
  sku: string;
  barcode: string;
  categoryId: number | null;
  supplierId: number | null;
  imageUrl: string;
  purchasePrice: number;
  sellingPrice: number;
  minStockThreshold: number;
  unit: string;
  storageLocation: string;
  notes: string;
  alertsEnabled: boolean;
  preAlertMonths: number;
  preAlertDays: number;
  createdAt: string;
  updatedAt: string;
}

interface LocalBatchRecord {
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

interface LocalTransactionRecord {
  id: number;
  productId: number;
  batchId: number | null;
  type: TransactionType;
  quantity: number;
  unitCost: number;
  unitPrice: number;
  notes: string;
  createdBy: string;
  createdAt: string;
}

interface LocalNotificationRecord {
  id: number;
  productId: number | null;
  batchId: number | null;
  type: NotificationType;
  titleAr: string;
  titleEn: string;
  messageAr: string;
  messageEn: string;
  daysLeft: number | null;
  isRead: boolean;
  dedupeKey: string;
  createdAt: string;
}

interface LocalDbState {
  version: number;
  nextIds: {
    users: number;
    categories: number;
    suppliers: number;
    products: number;
    batches: number;
    transactions: number;
    notifications: number;
  };
  users: LocalUserRecord[];
  categories: ProductCategory[];
  suppliers: Supplier[];
  products: LocalProductRecord[];
  batches: LocalBatchRecord[];
  transactions: LocalTransactionRecord[];
  notifications: LocalNotificationRecord[];
  settings: AppSettings;
}

const IDB_NAME = 'freshstock_local_db';
const IDB_VERSION = 1;
const IDB_STORE = 'state';
const IDB_KEY = 'main';
const LS_FALLBACK_KEY = 'freshstock_local_state_v1';

let cachedState: LocalDbState | null = null;
let loadPromise: Promise<LocalDbState> | null = null;
let writeQueue: Promise<void> = Promise.resolve();

function cloneState<T>(obj: T): T {
  if (typeof structuredClone === 'function') {
    return structuredClone(obj);
  }
  return JSON.parse(JSON.stringify(obj));
}

export function diffDaysFromToday(dateStr: string): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const [y, m, d] = String(dateStr || '').split('-').map(Number);
  if (!y || !m || !d) return 9999;
  const target = new Date(y, m - 1, d);
  target.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function calcPreAlertLeadDays(expiryDate: string, months: number, days: number): number {
  const mCount = Math.max(0, Math.floor(Number(months) || 0));
  const dCount = Math.max(0, Math.floor(Number(days) || 0));
  if (mCount === 0 && dCount === 0) return 0;
  const [y, m, d] = String(expiryDate || '').split('-').map(Number);
  if (!y || !m || !d) return mCount * 30 + dCount;
  const exp = new Date(y, m - 1, d);
  exp.setHours(0, 0, 0, 0);
  const trigger = new Date(y, m - 1, d);
  trigger.setHours(0, 0, 0, 0);
  if (mCount > 0) trigger.setMonth(trigger.getMonth() - mCount);
  if (dCount > 0) trigger.setDate(trigger.getDate() - dCount);
  return Math.max(0, Math.round((exp.getTime() - trigger.getTime()) / (1000 * 60 * 60 * 24)));
}

// Compact pure-JS SHA-256 fallback when crypto.subtle is unavailable (e.g. non-HTTPS LAN URL)
function sha256Fallback(ascii: string): string {
  const rightRotate = (value: number, amount: number) => (value >>> amount) | (value << (32 - amount));
  const mathPow = Math.pow;
  const maxWord = mathPow(2, 32);
  let result = '';
  const words: number[] = [];
  const asciiBitLength = ascii.length * 8;

  const hash: number[] = [];
  const k: number[] = [];
  let primeCounter = 0;
  const isComposite: Record<number, boolean> = {};
  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (let i = 0; i < 313; i += candidate) {
        isComposite[i] = true;
      }
      hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
    }
  }

  ascii += '\x80';
  while ((ascii.length % 64) - 56) ascii += '\x00';
  for (let i = 0; i < ascii.length; i++) {
    const j = ascii.charCodeAt(i);
    words[i >> 2] |= j << (((3 - i) % 4) * 8);
  }
  words[words.length] = (asciiBitLength / maxWord) | 0;
  words[words.length] = asciiBitLength;

  for (let j = 0; j < words.length; ) {
    const w = words.slice(j, (j += 16));
    const oldHash = hash.slice(0);
    for (let i = 0; i < 64; i++) {
      const w15 = w[i - 15];
      const w2 = w[i - 2];
      const a = hash[0];
      const e = hash[4];
      const temp1 =
        hash[7] +
        (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
        ((e & hash[5]) ^ (~e & hash[6])) +
        k[i] +
        (w[i] =
          i < 16
            ? w[i]
            : (w[i - 16] +
                (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                w[i - 7] +
                (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
              0);
      const temp2 =
        (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
        ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
      hash[7] = hash[6];
      hash[6] = hash[5];
      hash[5] = hash[4];
      hash[4] = (hash[3] + temp1) | 0;
      hash[3] = hash[2];
      hash[2] = hash[1];
      hash[1] = hash[0];
      hash[0] = (temp1 + temp2) | 0;
    }
    for (let i = 0; i < 8; i++) {
      hash[i] = (hash[i] + oldHash[i]) | 0;
    }
  }

  for (let i = 0; i < 8; i++) {
    for (let j = 3; j + 1; j--) {
      const b = (hash[i] >> (j * 8)) & 255;
      result += (b < 16 ? '0' : '') + b.toString(16);
    }
  }
  return result;
}

async function sha256Hex(input: string): Promise<string> {
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    const bytes = new TextEncoder().encode(input);
    const digest = await window.crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  const utf8 = unescape(encodeURIComponent(input));
  return sha256Fallback(utf8);
}

function generateSalt(): string {
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    const arr = new Uint8Array(16);
    window.crypto.getRandomValues(arr);
    return Array.from(arr)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return `${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`;
}

function createInitialState(): LocalDbState {
  const now = new Date().toISOString();
  return {
    version: 1,
    nextIds: {
      users: 2,
      categories: 6,
      suppliers: 1,
      products: 1,
      batches: 1,
      transactions: 1,
      notifications: 1,
    },
    users: [
      {
        id: 1,
        name: 'مدير المخزون',
        email: 'manager@freshstock.local',
        role: 'manager',
        pinHash: '',
        pinSalt: '',
        pinLength: 4,
        biometricCredentialId: '',
        createdAt: now,
      },
    ],
    categories: [
      { id: 1, nameAr: 'الألبان ومشتقاتها', nameEn: 'Dairy & Chilled', color: '#2563EB', icon: 'Milk', createdAt: now },
      { id: 2, nameAr: 'المشروبات والعصائر', nameEn: 'Beverages & Juices', color: '#F97316', icon: 'CupSoda', createdAt: now },
      { id: 3, nameAr: 'المواد الغذائية والزيوت', nameEn: 'Pantry & Oils', color: '#0EA5E9', icon: 'ShoppingBasket', createdAt: now },
      { id: 4, nameAr: 'القهوة والمحمصات', nameEn: 'Coffee & Roasts', color: '#EA580C', icon: 'Coffee', createdAt: now },
      { id: 5, nameAr: 'العناية والصيدلية', nameEn: 'Health & Pharmacy', color: '#10B981', icon: 'HeartPulse', createdAt: now },
    ],
    suppliers: [],
    products: [],
    batches: [],
    transactions: [],
    notifications: [],
    settings: {
      id: 1,
      language: 'ar',
      theme: 'light',
      currency: 'SAR',
      alertDays: [30, 15, 7, 3, 0],
      notificationsEnabled: true,
      soundEnabled: true,
      soundStyle: 'chime',
      pushEnabled: false,
      emailNotificationsEnabled: false,
      notificationEmail: '',
      webhookUrl: '',
      pinEnabled: false,
      pinLength: 4,
      autoLockMinutes: 5,
      biometricEnabled: false,
      preExpiryAlarmEnabled: true,
      alarmTime: '09:00',
      alarmLeadDays: 7,
      alarmLastTriggeredDate: '',
      storeName: 'متجر فريش ستوك',
      updatedAt: now,
    },
  };
}

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = window.indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

async function readFromIdb(): Promise<LocalDbState | null> {
  const db = await openIdb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readonly');
    const store = tx.objectStore(IDB_STORE);
    const req = store.get(IDB_KEY);
    req.onsuccess = () => {
      db.close();
      resolve((req.result as LocalDbState | undefined) || null);
    };
    req.onerror = () => {
      db.close();
      reject(req.error || new Error('Failed to read IndexedDB'));
    };
  });
}

async function writeToIdb(state: LocalDbState): Promise<void> {
  const db = await openIdb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    const store = tx.objectStore(IDB_STORE);
    const req = store.put(state, IDB_KEY);
    req.onsuccess = () => {
      db.close();
      resolve();
    };
    req.onerror = () => {
      db.close();
      reject(req.error || new Error('Failed to write IndexedDB'));
    };
  });
}

function normalizeLoadedState(raw: any): LocalDbState {
  const fallback = createInitialState();
  if (!raw || typeof raw !== 'object') return fallback;

  const state: LocalDbState = {
    version: 1,
    nextIds: {
      users: Math.max(2, Number(raw.nextIds?.users) || 2),
      categories: Math.max(1, Number(raw.nextIds?.categories) || 1),
      suppliers: Math.max(1, Number(raw.nextIds?.suppliers) || 1),
      products: Math.max(1, Number(raw.nextIds?.products) || 1),
      batches: Math.max(1, Number(raw.nextIds?.batches) || 1),
      transactions: Math.max(1, Number(raw.nextIds?.transactions) || 1),
      notifications: Math.max(1, Number(raw.nextIds?.notifications) || 1),
    },
    users: Array.isArray(raw.users) && raw.users.length > 0 ? raw.users : fallback.users,
    categories: Array.isArray(raw.categories) ? raw.categories : fallback.categories,
    suppliers: Array.isArray(raw.suppliers) ? raw.suppliers : [],
    products: Array.isArray(raw.products) ? raw.products : [],
    batches: Array.isArray(raw.batches) ? raw.batches : [],
    transactions: Array.isArray(raw.transactions) ? raw.transactions : [],
    notifications: Array.isArray(raw.notifications) ? raw.notifications : [],
    settings: {
      ...fallback.settings,
      ...(raw.settings || {}),
      alertDays: Array.isArray(raw.settings?.alertDays)
        ? raw.settings.alertDays.map(Number).filter((n: number) => !Number.isNaN(n))
        : fallback.settings.alertDays,
      pinLength: Number(raw.settings?.pinLength) === 6 ? 6 : 4,
    },
  };
  return state;
}

async function persistState(state: LocalDbState): Promise<void> {
  const snapshot = cloneState(state);
  cachedState = snapshot;
  writeQueue = writeQueue.then(async () => {
    let savedToIdb = false;
    try {
      await writeToIdb(snapshot);
      savedToIdb = true;
    } catch {
      // Fallback to localStorage below
    }
    if (!savedToIdb && typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(snapshot));
      } catch {
        // Ignore storage quota errors if both are restricted
      }
    }
  });
  await writeQueue;
}

async function getState(): Promise<LocalDbState> {
  if (cachedState) return cachedState;
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    let loaded: LocalDbState | null = null;
    try {
      const idbVal = await readFromIdb();
      if (idbVal) loaded = normalizeLoadedState(idbVal);
    } catch {
      // Try localStorage
    }

    if (!loaded && typeof window !== 'undefined' && window.localStorage) {
      try {
        const lsRaw = window.localStorage.getItem(LS_FALLBACK_KEY);
        if (lsRaw) {
          loaded = normalizeLoadedState(JSON.parse(lsRaw));
        }
      } catch {
        // Ignore corrupt localStorage
      }
    }

    const state = loaded || createInitialState();
    syncNotificationsOnState(state);
    await persistState(state);
    return state;
  })();

  try {
    return await loadPromise;
  } finally {
    loadPromise = null;
  }
}

export function syncNotificationsOnState(state: LocalDbState): number {
  if (!state.settings.notificationsEnabled) {
    return 0;
  }

  const alertDays = Array.isArray(state.settings.alertDays)
    ? [...state.settings.alertDays].map(Number).filter((n) => !Number.isNaN(n)).sort((a, b) => a - b)
    : [30, 15, 7, 3, 0];

  const maxThreshold = alertDays.length > 0 ? Math.max(...alertDays) : 30;
  const now = new Date().toISOString();

  const existingKeys = new Set(state.notifications.map((n) => n.dedupeKey));
  let createdCount = 0;

  for (const product of state.products) {
    if (!product.alertsEnabled) continue;

    const batches = state.batches.filter((b) => b.productId === product.id);
    const depletedIds = new Set(batches.filter((b) => b.quantity <= 0).map((b) => b.id));
    if (depletedIds.size > 0) {
      state.notifications = state.notifications.filter((n) => n.batchId === null || !depletedIds.has(n.batchId));
    }

    const activeBatches = batches.filter((b) => b.quantity > 0);
    const totalQty = activeBatches.reduce((sum, b) => sum + b.quantity, 0);

    // Rebuild existingKeys after potential deletions
    existingKeys.clear();
    for (const n of state.notifications) existingKeys.add(n.dedupeKey);

    if (totalQty <= product.minStockThreshold) {
      const dedupeKey = `low_stock:${product.id}:${totalQty <= 0 ? 'zero' : 'low'}`;
      const oppositeKey = `low_stock:${product.id}:${totalQty <= 0 ? 'low' : 'zero'}`;
      state.notifications = state.notifications.filter((n) => n.dedupeKey !== oppositeKey);
      if (!existingKeys.has(dedupeKey)) {
        state.notifications.push({
          id: state.nextIds.notifications++,
          productId: product.id,
          batchId: null,
          type: 'low_stock',
          titleAr: `انخفاض مخزون: ${product.name}`,
          titleEn: `Low Stock: ${product.nameEn || product.name}`,
          messageAr: `الكمية الحالية (${totalQty} ${product.unit}) أقل من أو تساوي الحد الأدنى (${product.minStockThreshold}).`,
          messageEn: `Current stock (${totalQty}) is at or below minimum threshold (${product.minStockThreshold}).`,
          daysLeft: null,
          isRead: false,
          dedupeKey,
          createdAt: now,
        });
        existingKeys.add(dedupeKey);
        createdCount++;
      }
    } else {
      state.notifications = state.notifications.filter((n) => !(n.productId === product.id && n.type === 'low_stock'));
    }

    for (const batch of activeBatches) {
      const daysLeft = diffDaysFromToday(batch.expiryDate);
      let notifType: NotificationType | null = null;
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
        if (!existingKeys.has(dedupeKey)) {
          state.notifications.push({
            id: state.nextIds.notifications++,
            productId: product.id,
            batchId: batch.id,
            type: notifType,
            titleAr,
            titleEn,
            messageAr,
            messageEn,
            daysLeft,
            isRead: false,
            dedupeKey,
            createdAt: now,
          });
          existingKeys.add(dedupeKey);
          createdCount++;
        }
      } else {
        const preMonths = Math.max(0, Math.floor(Number(product.preAlertMonths) || 0));
        const preDays = Math.max(0, Math.floor(Number(product.preAlertDays) || 0));
        if (preMonths > 0 || preDays > 0) {
          const customLead = calcPreAlertLeadDays(batch.expiryDate, preMonths, preDays);
          if (daysLeft >= 0 && daysLeft <= customLead) {
            const customKey = `custom_pre_alert:${batch.id}:${batch.expiryDate}:${preMonths}m${preDays}d`;
            if (!existingKeys.has(customKey)) {
              const partsAr: string[] = [];
              if (preMonths > 0) partsAr.push(`${preMonths} شهر`);
              if (preDays > 0) partsAr.push(`${preDays} يوم`);
              const partsEn: string[] = [];
              if (preMonths > 0) partsEn.push(`${preMonths}mo`);
              if (preDays > 0) partsEn.push(`${preDays}d`);
              state.notifications.push({
                id: state.nextIds.notifications++,
                productId: product.id,
                batchId: batch.id,
                type: 'custom_pre_alert',
                titleAr: `منبه الصلاحية المسبق (${partsAr.join(' و ')}): ${product.name}`,
                titleEn: `Pre-Expiry Alarm (${partsEn.join(' ')}): ${product.nameEn || product.name}`,
                messageAr: `تبقى ${daysLeft} يوم على انتهاء الدفعة (${batch.batchNumber}) بتاريخ ${batch.expiryDate} حسب التنبيه المسبق المحدد للمنتج.`,
                messageEn: `${daysLeft} day(s) remaining for batch (${batch.batchNumber}) expiring ${batch.expiryDate} per product pre-alert.`,
                daysLeft,
                isRead: false,
                dedupeKey: customKey,
                createdAt: now,
              });
              existingKeys.add(customKey);
              createdCount++;
            }
          }
        }
      }
    }
  }

  return createdCount;
}

function getEnrichedProductsFromState(
  state: LocalDbState,
  filters?: { search?: string; status?: string; categoryId?: number }
): Product[] {
  const alertDays = state.settings.alertDays || [30, 15, 7, 3, 0];
  const soonDays = alertDays.length > 0 ? Math.max(...alertDays.map(Number)) : 30;

  const catMap = new Map(state.categories.map((c) => [c.id, c]));
  const supMap = new Map(state.suppliers.map((s) => [s.id, s]));

  const sortedProducts = [...state.products].sort((a, b) => {
    const cmp = b.updatedAt.localeCompare(a.updatedAt);
    return cmp !== 0 ? cmp : b.id - a.id;
  });

  const enriched: Product[] = sortedProducts.map((p) => {
    const cat = p.categoryId ? catMap.get(p.categoryId) : undefined;
    const sup = p.supplierId ? supMap.get(p.supplierId) : undefined;

    const rawBatches = state.batches
      .filter((b) => b.productId === p.id)
      .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));

    const preMonths = Math.max(0, Math.floor(Number(p.preAlertMonths) || 0));
    const preDays = Math.max(0, Math.floor(Number(p.preAlertDays) || 0));
    const customSoonDays = preMonths * 30 + preDays;
    const effectiveSoonDays = p.alertsEnabled && customSoonDays > 0 ? Math.max(soonDays, customSoonDays) : soonDays;

    const batches: ProductBatch[] = rawBatches.map((b) => {
      const daysLeft = diffDaysFromToday(b.expiryDate);
      const batchCustomSoon =
        p.alertsEnabled && (preMonths > 0 || preDays > 0)
          ? Math.max(soonDays, calcPreAlertLeadDays(b.expiryDate, preMonths, preDays))
          : effectiveSoonDays;
      const status =
        b.quantity <= 0
          ? 'depleted'
          : daysLeft < 0
          ? 'expired'
          : daysLeft <= batchCustomSoon
          ? 'expiring_soon'
          : 'valid';
      return { ...b, daysLeft, status };
    });

    const activeBatches = batches.filter((b) => b.quantity > 0);
    const totalQuantity = activeBatches.reduce((sum, b) => sum + b.quantity, 0);
    const nearestBatch = activeBatches[0] || batches[0] || null;
    const nearestExpiryDate = nearestBatch ? nearestBatch.expiryDate : null;
    const nearestDaysLeft = nearestBatch ? nearestBatch.daysLeft : null;

    let expiryStatus: 'valid' | 'expiring_soon' | 'expired' = 'valid';
    if (activeBatches.some((b) => b.daysLeft < 0)) {
      expiryStatus = 'expired';
    } else if (activeBatches.some((b) => b.status === 'expiring_soon')) {
      expiryStatus = 'expiring_soon';
    } else if (batches.length > 0 && activeBatches.length === 0 && batches.some((b) => b.daysLeft < 0)) {
      expiryStatus = 'valid';
    }

    const isLowStock = totalQuantity <= p.minStockThreshold;

    return {
      ...p,
      categoryNameAr: cat?.nameAr,
      categoryNameEn: cat?.nameEn,
      categoryColor: cat?.color,
      categoryIcon: cat?.icon,
      supplierName: sup?.name,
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
      const hay = `${item.name} ${item.nameEn} ${item.sku} ${item.barcode} ${item.categoryNameAr || ''} ${
        item.categoryNameEn || ''
      } ${item.storageLocation || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function enrichTransaction(state: LocalDbState, t: LocalTransactionRecord): InventoryTransaction {
  const prod = state.products.find((p) => p.id === t.productId);
  const batch = t.batchId ? state.batches.find((b) => b.id === t.batchId) : undefined;
  return {
    ...t,
    productName: prod?.name,
    productNameEn: prod?.nameEn,
    productSku: prod?.sku,
    productUnit: prod?.unit,
    productImage: prod?.imageUrl,
    batchNumber: batch?.batchNumber,
    batchExpiryDate: batch?.expiryDate,
  };
}

function normalizeImportDate(val: unknown): string {
  if (val === null || val === undefined || val === '') return '';
  if (typeof val === 'number' && Number.isFinite(val)) {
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

export const localDb = {
  async bootstrap(): Promise<{
    settings: AppSettings;
    categories: ProductCategory[];
    suppliers: Supplier[];
    user: UserProfile;
    unreadNotificationsCount: number;
  }> {
    const state = await getState();
    const newCount = syncNotificationsOnState(state);
    if (newCount > 0) await persistState(state);

    const user = state.users[0];
    const unreadNotificationsCount = state.notifications.filter((n) => !n.isRead).length;

    return {
      settings: cloneState(state.settings),
      categories: cloneState([...state.categories].sort((a, b) => a.id - b.id)),
      suppliers: cloneState([...state.suppliers].sort((a, b) => a.id - b.id)),
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        pinLength: user.pinLength,
        biometricCredentialId: user.biometricCredentialId,
        hasPin: Boolean(user.pinHash),
        createdAt: user.createdAt,
      },
      unreadNotificationsCount,
    };
  },

  async getDashboard(): Promise<DashboardData> {
    const state = await getState();
    const newCount = syncNotificationsOnState(state);
    if (newCount > 0) await persistState(state);

    const products = getEnrichedProductsFromState(state);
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

    const categorySummary = state.categories
      .map((c) => {
        const catProducts = products.filter((p) => p.categoryId === c.id);
        const catUnits = catProducts.reduce((sum, p) => sum + p.totalQuantity, 0);
        return {
          id: c.id,
          nameAr: c.nameAr,
          nameEn: c.nameEn,
          color: c.color,
          productCount: catProducts.length,
          totalUnits: catUnits,
        };
      })
      .sort((a, b) => b.totalUnits - a.totalUnits);

    const recentTransactions = [...state.transactions]
      .sort((a, b) => {
        const cmp = b.createdAt.localeCompare(a.createdAt);
        return cmp !== 0 ? cmp : b.id - a.id;
      })
      .slice(0, 8)
      .map((t) => enrichTransaction(state, t));

    return {
      metrics: {
        totalProducts: products.length,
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
    };
  },

  async getProducts(params?: { search?: string; status?: string; categoryId?: number }): Promise<Product[]> {
    const state = await getState();
    return getEnrichedProductsFromState(state, params);
  },

  async getProductDetail(id: number): Promise<Product & { transactions: InventoryTransaction[] }> {
    const state = await getState();
    const product = getEnrichedProductsFromState(state).find((p) => p.id === id);
    if (!product) throw new Error('Product not found');

    const transactions = state.transactions
      .filter((t) => t.productId === id)
      .sort((a, b) => {
        const cmp = b.createdAt.localeCompare(a.createdAt);
        return cmp !== 0 ? cmp : b.id - a.id;
      })
      .map((t) => enrichTransaction(state, t));

    return { ...product, transactions };
  },

  async createProduct(payload: any): Promise<Product> {
    const state = await getState();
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
      preAlertMonths = 0,
      preAlertDays = 0,
      initialBatch,
    } = payload || {};

    if (!name || !String(name).trim()) throw new Error('Product name is required');
    if (!initialBatch?.expiryDate) throw new Error('Expiry date is required');

    const now = new Date().toISOString();
    const finalSku = sku && String(sku).trim() ? String(sku).trim() : `FS-${Date.now().toString().slice(-6)}`;
    if (state.products.some((p) => p.sku === finalSku)) {
      throw new Error('Product SKU already exists');
    }

    const productId = state.nextIds.products++;
    const newProduct: LocalProductRecord = {
      id: productId,
      name: String(name).trim(),
      nameEn: String(nameEn || '').trim(),
      sku: finalSku,
      barcode: String(barcode || '').trim(),
      categoryId: categoryId ? Number(categoryId) : null,
      supplierId: supplierId ? Number(supplierId) : null,
      imageUrl: imageUrl || '',
      purchasePrice: Number(purchasePrice) || 0,
      sellingPrice: Number(sellingPrice) || 0,
      minStockThreshold: Number(minStockThreshold) || 0,
      unit: unit || 'قطعة',
      storageLocation: storageLocation || '',
      notes: notes || '',
      alertsEnabled: Boolean(alertsEnabled),
      preAlertMonths: Math.max(0, Math.floor(Number(preAlertMonths) || 0)),
      preAlertDays: Math.max(0, Math.floor(Number(preAlertDays) || 0)),
      createdAt: now,
      updatedAt: now,
    };
    state.products.push(newProduct);

    const qty = Math.max(0, Number(initialBatch.quantity) || 0);
    const batchNumber =
      initialBatch.batchNumber?.trim() || `B-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}`;
    const batchId = state.nextIds.batches++;
    state.batches.push({
      id: batchId,
      productId,
      batchNumber,
      quantity: qty,
      initialQuantity: qty,
      productionDate: initialBatch.productionDate || '',
      expiryDate: initialBatch.expiryDate,
      storageLocation: initialBatch.storageLocation || storageLocation || '',
      notes: initialBatch.notes || '',
      createdAt: now,
    });

    if (qty > 0) {
      state.transactions.push({
        id: state.nextIds.transactions++,
        productId,
        batchId,
        type: 'in',
        quantity: qty,
        unitCost: newProduct.purchasePrice,
        unitPrice: newProduct.sellingPrice,
        notes: 'إضافة مخزون أولي للمنتج',
        createdBy: 'مدير المخزون',
        createdAt: now,
      });
    }

    syncNotificationsOnState(state);
    await persistState(state);
    return getEnrichedProductsFromState(state).find((p) => p.id === productId)!;
  },

  async updateProduct(id: number, payload: any): Promise<Product> {
    const state = await getState();
    const existing = state.products.find((p) => p.id === id);
    if (!existing) throw new Error('Product not found');

    const finalSku = String(payload?.sku ?? existing.sku).trim() || existing.sku;
    if (finalSku !== existing.sku && state.products.some((p) => p.id !== id && p.sku === finalSku)) {
      throw new Error('Product SKU already exists');
    }

    const alertsEnabled =
      payload?.alertsEnabled !== undefined ? Boolean(payload.alertsEnabled) : existing.alertsEnabled;

    existing.name = String(payload?.name ?? existing.name).trim() || existing.name;
    existing.nameEn = String(payload?.nameEn ?? existing.nameEn).trim();
    existing.sku = finalSku;
    existing.barcode = String(payload?.barcode ?? existing.barcode).trim();
    existing.categoryId = payload?.categoryId !== undefined ? (payload.categoryId ? Number(payload.categoryId) : null) : existing.categoryId;
    existing.supplierId = payload?.supplierId !== undefined ? (payload.supplierId ? Number(payload.supplierId) : null) : existing.supplierId;
    existing.imageUrl = payload?.imageUrl !== undefined ? payload.imageUrl || '' : existing.imageUrl;
    existing.purchasePrice = payload?.purchasePrice !== undefined ? Number(payload.purchasePrice) || 0 : existing.purchasePrice;
    existing.sellingPrice = payload?.sellingPrice !== undefined ? Number(payload.sellingPrice) || 0 : existing.sellingPrice;
    existing.minStockThreshold =
      payload?.minStockThreshold !== undefined ? Number(payload.minStockThreshold) || 0 : existing.minStockThreshold;
    existing.unit = payload?.unit !== undefined ? payload.unit || 'قطعة' : existing.unit;
    existing.storageLocation = payload?.storageLocation !== undefined ? payload.storageLocation || '' : existing.storageLocation;
    existing.notes = payload?.notes !== undefined ? payload.notes || '' : existing.notes;
    existing.alertsEnabled = alertsEnabled;
    if (payload?.preAlertMonths !== undefined) {
      existing.preAlertMonths = Math.max(0, Math.floor(Number(payload.preAlertMonths) || 0));
    }
    if (payload?.preAlertDays !== undefined) {
      existing.preAlertDays = Math.max(0, Math.floor(Number(payload.preAlertDays) || 0));
    }
    existing.updatedAt = new Date().toISOString();

    state.notifications = state.notifications.filter(
      (n) => !(n.productId === id && (n.type === 'custom_pre_alert' || !alertsEnabled))
    );

    syncNotificationsOnState(state);
    await persistState(state);
    return getEnrichedProductsFromState(state).find((p) => p.id === id)!;
  },

  async deleteProduct(id: number): Promise<{ ok: boolean }> {
    const state = await getState();
    const idx = state.products.findIndex((p) => p.id === id);
    if (idx === -1) throw new Error('Product not found');
    state.products.splice(idx, 1);
    state.batches = state.batches.filter((b) => b.productId !== id);
    state.transactions = state.transactions.filter((t) => t.productId !== id);
    state.notifications = state.notifications.filter((n) => n.productId !== id);
    await persistState(state);
    return { ok: true };
  },

  async addBatch(productId: number, payload: any): Promise<{ batchId: number; product: Product }> {
    const state = await getState();
    const product = state.products.find((p) => p.id === productId);
    if (!product) throw new Error('Product not found');

    const { batchNumber, quantity, productionDate = '', expiryDate, storageLocation = '', notes = '' } = payload || {};
    if (!expiryDate) throw new Error('Expiry date is required');

    const now = new Date().toISOString();
    const qty = Math.max(0, Number(quantity) || 0);
    const finalBatchNo = batchNumber?.trim() || `B-${Date.now().toString().slice(-5)}`;
    const batchId = state.nextIds.batches++;

    state.batches.push({
      id: batchId,
      productId,
      batchNumber: finalBatchNo,
      quantity: qty,
      initialQuantity: qty,
      productionDate,
      expiryDate,
      storageLocation: storageLocation || product.storageLocation || '',
      notes,
      createdAt: now,
    });

    if (qty > 0) {
      state.transactions.push({
        id: state.nextIds.transactions++,
        productId,
        batchId,
        type: 'in',
        quantity: qty,
        unitCost: product.purchasePrice,
        unitPrice: product.sellingPrice,
        notes: `إضافة دفعة جديدة (${finalBatchNo})`,
        createdBy: 'مدير المخزون',
        createdAt: now,
      });
    }

    product.updatedAt = now;
    syncNotificationsOnState(state);
    await persistState(state);
    return {
      batchId,
      product: getEnrichedProductsFromState(state).find((p) => p.id === productId)!,
    };
  },

  async updateBatch(batchId: number, payload: any): Promise<Product> {
    const state = await getState();
    const existing = state.batches.find((b) => b.id === batchId);
    if (!existing) throw new Error('Batch not found');

    const prevExpiry = existing.expiryDate;
    const prevQty = existing.quantity;
    const newQty = Math.max(0, Number(payload?.quantity ?? existing.quantity));
    const diff = newQty - prevQty;
    const now = new Date().toISOString();

    existing.batchNumber = payload?.batchNumber ?? existing.batchNumber;
    existing.quantity = newQty;
    existing.productionDate = payload?.productionDate ?? existing.productionDate;
    existing.expiryDate = payload?.expiryDate ?? existing.expiryDate;
    existing.storageLocation = payload?.storageLocation ?? existing.storageLocation;
    existing.notes = payload?.notes ?? existing.notes;

    const product = state.products.find((p) => p.id === existing.productId);
    if (diff !== 0) {
      state.transactions.push({
        id: state.nextIds.transactions++,
        productId: existing.productId,
        batchId,
        type: 'adjustment',
        quantity: Math.abs(diff),
        unitCost: product?.purchasePrice || 0,
        unitPrice: product?.sellingPrice || 0,
        notes: diff > 0 ? `تعديل زيادة كمية (+${diff})` : `تعديل نقص كمية (-${Math.abs(diff)})`,
        createdBy: 'مدير المخزون',
        createdAt: now,
      });
    }

    if (product) product.updatedAt = now;
    if (existing.expiryDate !== prevExpiry || newQty === 0) {
      state.notifications = state.notifications.filter((n) => n.batchId !== batchId);
    }

    syncNotificationsOnState(state);
    await persistState(state);
    return getEnrichedProductsFromState(state).find((p) => p.id === existing.productId)!;
  },

  async deleteBatch(batchId: number): Promise<{ ok: boolean; product: Product }> {
    const state = await getState();
    const existing = state.batches.find((b) => b.id === batchId);
    if (!existing) throw new Error('Batch not found');
    const productId = existing.productId;

    state.batches = state.batches.filter((b) => b.id !== batchId);
    state.notifications = state.notifications.filter((n) => n.batchId !== batchId);
    for (const tx of state.transactions) {
      if (tx.batchId === batchId) tx.batchId = null;
    }

    syncNotificationsOnState(state);
    await persistState(state);
    return {
      ok: true,
      product: getEnrichedProductsFromState(state).find((p) => p.id === productId)!,
    };
  },

  async getCategories(): Promise<ProductCategory[]> {
    const state = await getState();
    return cloneState([...state.categories].sort((a, b) => a.id - b.id));
  },

  async createCategory(payload: any): Promise<ProductCategory> {
    const state = await getState();
    const { nameAr, nameEn, color = '#2563EB', icon = 'Package' } = payload || {};
    if (!nameAr && !nameEn) throw new Error('Category name is required');
    const now = new Date().toISOString();
    const created: ProductCategory = {
      id: state.nextIds.categories++,
      nameAr: nameAr || nameEn,
      nameEn: nameEn || nameAr,
      color,
      icon,
      createdAt: now,
    };
    state.categories.push(created);
    await persistState(state);
    return cloneState(created);
  },

  async deleteCategory(id: number): Promise<{ ok: boolean }> {
    const state = await getState();
    state.categories = state.categories.filter((c) => c.id !== id);
    for (const p of state.products) {
      if (p.categoryId === id) p.categoryId = null;
    }
    await persistState(state);
    return { ok: true };
  },

  async getSuppliers(): Promise<Supplier[]> {
    const state = await getState();
    return cloneState([...state.suppliers].sort((a, b) => a.id - b.id));
  },

  async createSupplier(payload: any): Promise<Supplier> {
    const state = await getState();
    const { name, phone = '', email = '', address = '', notes = '' } = payload || {};
    if (!name) throw new Error('Supplier name is required');
    const now = new Date().toISOString();
    const created: Supplier = {
      id: state.nextIds.suppliers++,
      name,
      phone,
      email,
      address,
      notes,
      createdAt: now,
    };
    state.suppliers.push(created);
    await persistState(state);
    return cloneState(created);
  },

  async deleteSupplier(id: number): Promise<{ ok: boolean }> {
    const state = await getState();
    state.suppliers = state.suppliers.filter((s) => s.id !== id);
    for (const p of state.products) {
      if (p.supplierId === id) p.supplierId = null;
    }
    await persistState(state);
    return { ok: true };
  },

  async getTransactions(params?: { type?: string; productId?: number }): Promise<InventoryTransaction[]> {
    const state = await getState();
    const type = params?.type || 'all';
    const productId = params?.productId || null;

    return state.transactions
      .filter((t) => {
        if (type && type !== 'all' && t.type !== type) return false;
        if (productId && t.productId !== productId) return false;
        return true;
      })
      .sort((a, b) => {
        const cmp = b.createdAt.localeCompare(a.createdAt);
        return cmp !== 0 ? cmp : b.id - a.id;
      })
      .slice(0, 200)
      .map((t) => enrichTransaction(state, t));
  },

  async createTransaction(payload: any): Promise<InventoryTransaction> {
    const state = await getState();
    const { productId, batchId, type, quantity, notes = '', createdBy = 'مدير المخزون' } = payload || {};
    const qty = Math.max(1, Number(quantity) || 0);
    if (!productId || !type || qty <= 0) {
      throw new Error('Valid productId, type, and positive quantity are required');
    }

    const product = state.products.find((p) => p.id === Number(productId));
    if (!product) throw new Error('Product not found');

    const productBatches = state.batches.filter((b) => b.productId === product.id);
    let targetBatch: LocalBatchRecord | undefined;

    if (batchId) {
      targetBatch = productBatches.find((b) => b.id === Number(batchId));
    } else if (type === 'in') {
      targetBatch = [...productBatches].sort((a, b) => {
        const cmp = b.expiryDate.localeCompare(a.expiryDate);
        return cmp !== 0 ? cmp : b.id - a.id;
      })[0];
    } else {
      targetBatch = [...productBatches]
        .filter((b) => b.quantity > 0)
        .sort((a, b) => {
          const cmp = a.expiryDate.localeCompare(b.expiryDate);
          return cmp !== 0 ? cmp : a.id - b.id;
        })[0];
      if (!targetBatch && productBatches.length > 0) {
        throw new Error('Insufficient batch quantity for this transaction');
      }
    }

    if (!targetBatch) {
      throw new Error('No batch available for this product');
    }

    if (type === 'in') {
      targetBatch.quantity += qty;
    } else {
      if (targetBatch.quantity < qty) {
        throw new Error('Insufficient batch quantity for this transaction');
      }
      targetBatch.quantity -= qty;
    }

    const now = new Date().toISOString();
    const txRecord: LocalTransactionRecord = {
      id: state.nextIds.transactions++,
      productId: product.id,
      batchId: targetBatch.id,
      type,
      quantity: qty,
      unitCost: product.purchasePrice,
      unitPrice: product.sellingPrice,
      notes,
      createdBy,
      createdAt: now,
    };
    state.transactions.push(txRecord);
    product.updatedAt = now;

    syncNotificationsOnState(state);
    await persistState(state);
    return enrichTransaction(state, txRecord);
  },

  async getNotifications(): Promise<AppNotification[]> {
    const state = await getState();
    const newCount = syncNotificationsOnState(state);
    if (newCount > 0) await persistState(state);

    return [...state.notifications]
      .sort((a, b) => {
        if (a.isRead !== b.isRead) return a.isRead ? 1 : -1;
        const cmp = b.createdAt.localeCompare(a.createdAt);
        return cmp !== 0 ? cmp : b.id - a.id;
      })
      .map((n) => {
        const prod = n.productId ? state.products.find((p) => p.id === n.productId) : undefined;
        const batch = n.batchId ? state.batches.find((b) => b.id === n.batchId) : undefined;
        return {
          id: n.id,
          productId: n.productId,
          batchId: n.batchId,
          type: n.type,
          titleAr: n.titleAr,
          titleEn: n.titleEn,
          messageAr: n.messageAr,
          messageEn: n.messageEn,
          daysLeft: n.daysLeft,
          isRead: n.isRead,
          createdAt: n.createdAt,
          productName: prod?.name,
          productNameEn: prod?.nameEn,
          productImage: prod?.imageUrl,
          batchNumber: batch?.batchNumber,
          expiryDate: batch?.expiryDate,
        };
      });
  },

  async syncNotifications(): Promise<{ ok: boolean; newCount: number }> {
    const state = await getState();
    const newCount = syncNotificationsOnState(state);
    await persistState(state);
    return { ok: true, newCount };
  },

  async markNotificationRead(id: number): Promise<{ ok: boolean }> {
    const state = await getState();
    const item = state.notifications.find((n) => n.id === id);
    if (item) {
      item.isRead = true;
      await persistState(state);
    }
    return { ok: true };
  },

  async markAllNotificationsRead(): Promise<{ ok: boolean }> {
    const state = await getState();
    for (const n of state.notifications) n.isRead = true;
    await persistState(state);
    return { ok: true };
  },

  async deleteNotification(id: number): Promise<{ ok: boolean }> {
    const state = await getState();
    state.notifications = state.notifications.filter((n) => n.id !== id);
    await persistState(state);
    return { ok: true };
  },

  async clearNotifications(mode: 'read' | 'all' = 'read'): Promise<{ ok: boolean }> {
    const state = await getState();
    if (mode === 'read') {
      state.notifications = state.notifications.filter((n) => !n.isRead);
    } else {
      state.notifications = [];
    }
    await persistState(state);
    return { ok: true };
  },

  async getReports(): Promise<any> {
    const state = await getState();
    const products = getEnrichedProductsFromState(state);

    const expiryReport = {
      valid: products.filter((p) => p.expiryStatus === 'valid'),
      expiringSoon: products.filter((p) => p.expiryStatus === 'expiring_soon'),
      expired: products.filter((p) => p.expiryStatus === 'expired'),
      lowStock: products.filter((p) => p.isLowStock),
    };

    const expiredItems = state.batches
      .filter((b) => b.quantity > 0)
      .map((b) => {
        const prod = state.products.find((p) => p.id === b.productId);
        const cat = prod?.categoryId ? state.categories.find((c) => c.id === prod.categoryId) : undefined;
        return {
          ...b,
          productName: prod?.name || '',
          productNameEn: prod?.nameEn || '',
          sku: prod?.sku || '',
          purchasePrice: prod?.purchasePrice || 0,
          sellingPrice: prod?.sellingPrice || 0,
          unit: prod?.unit || 'قطعة',
          categoryNameAr: cat?.nameAr,
          categoryNameEn: cat?.nameEn,
          daysLeft: diffDaysFromToday(b.expiryDate),
        };
      })
      .filter((b) => b.daysLeft < 0);

    const damagedOrWriteoffTxs = state.transactions
      .filter((t) => t.type === 'damaged' || t.type === 'expired_writeoff')
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((t) => {
        const prod = state.products.find((p) => p.id === t.productId);
        return {
          ...t,
          productName: prod?.name || '',
          productNameEn: prod?.nameEn || '',
          unit: prod?.unit || 'قطعة',
        };
      });

    const activeExpiredLossCost = expiredItems.reduce((s, b) => s + b.quantity * b.purchasePrice, 0);
    const activeExpiredLossRetail = expiredItems.reduce((s, b) => s + b.quantity * b.sellingPrice, 0);
    const writeoffLossCost = damagedOrWriteoffTxs.reduce((s, t) => s + t.quantity * t.unitCost, 0);

    const topConsumed = state.products
      .map((p) => {
        const txs = state.transactions.filter((t) => t.productId === p.id);
        const consumedQty = txs
          .filter((t) => t.type === 'sale' || t.type === 'consume')
          .reduce((s, t) => s + t.quantity, 0);
        const salesRevenue = txs
          .filter((t) => t.type === 'sale')
          .reduce((s, t) => s + t.quantity * t.unitPrice, 0);
        return {
          id: p.id,
          name: p.name,
          nameEn: p.nameEn,
          unit: p.unit,
          imageUrl: p.imageUrl,
          consumedQty,
          salesRevenue,
        };
      })
      .filter((c) => c.consumedQty > 0)
      .sort((a, b) => b.consumedQty - a.consumedQty)
      .slice(0, 8);

    const movementMap = new Map<string, { type: string; count: number; totalQty: number; totalCost: number }>();
    for (const t of state.transactions) {
      const entry = movementMap.get(t.type) || { type: t.type, count: 0, totalQty: 0, totalCost: 0 };
      entry.count += 1;
      entry.totalQty += t.quantity;
      entry.totalCost += t.quantity * t.unitCost;
      movementMap.set(t.type, entry);
    }

    const recentMovements = [...state.transactions]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 100)
      .map((t) => {
        const prod = state.products.find((p) => p.id === t.productId);
        const batch = t.batchId ? state.batches.find((b) => b.id === t.batchId) : undefined;
        return {
          ...t,
          productName: prod?.name || '',
          productNameEn: prod?.nameEn || '',
          unit: prod?.unit || 'قطعة',
          batchNumber: batch?.batchNumber,
        };
      });

    return {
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
      movementByType: Array.from(movementMap.values()),
      recentMovements,
    };
  },

  async getSettings(): Promise<AppSettings> {
    const state = await getState();
    return cloneState(state.settings);
  },

  async updateSettings(payload: Partial<AppSettings>): Promise<AppSettings> {
    const state = await getState();
    const cur = state.settings;
    state.settings = {
      ...cur,
      ...payload,
      id: 1,
      alertDays: Array.isArray(payload.alertDays)
        ? payload.alertDays.map(Number).filter((n) => !Number.isNaN(n))
        : cur.alertDays,
      pinLength: Number(payload.pinLength ?? cur.pinLength) === 6 ? 6 : 4,
      autoLockMinutes: Math.max(0, Number(payload.autoLockMinutes ?? cur.autoLockMinutes) || 0),
      alarmLeadDays: Math.max(0, Number(payload.alarmLeadDays ?? cur.alarmLeadDays) || 0),
      storeName: payload.storeName !== undefined ? payload.storeName || 'متجر فريش ستوك' : cur.storeName,
      updatedAt: new Date().toISOString(),
    };

    syncNotificationsOnState(state);
    await persistState(state);
    return cloneState(state.settings);
  },

  async getAuthStatus(): Promise<AuthStatus> {
    const state = await getState();
    const user = state.users[0];
    return {
      pinEnabled: Boolean(state.settings.pinEnabled) && Boolean(user?.pinHash),
      pinLength: state.settings.pinLength || user?.pinLength || 4,
      autoLockMinutes: state.settings.autoLockMinutes ?? 5,
      biometricEnabled: Boolean(state.settings.biometricEnabled) && Boolean(user?.biometricCredentialId),
      hasPin: Boolean(user?.pinHash),
      userName: user?.name || 'مدير المخزون',
      biometricCredentialId: user?.biometricCredentialId || '',
    };
  },

  async verifyPin(pin: string): Promise<{ valid: boolean }> {
    const state = await getState();
    const user = state.users[0];
    if (!user || !user.pinHash) return { valid: true };
    const candidateHash = await sha256Hex(`${user.pinSalt || ''}:${String(pin || '')}`);
    if (candidateHash !== user.pinHash) {
      throw new Error('Invalid PIN');
    }
    return { valid: true };
  },

  async setPin(payload: {
    currentPin?: string;
    newPin?: string;
    pinLength?: number;
    enable: boolean;
  }): Promise<{ ok: boolean; pinEnabled: boolean; pinLength?: number; hasPin: boolean }> {
    const state = await getState();
    const user = state.users[0];
    if (!user) throw new Error('User not found');

    if (user.pinHash) {
      const candidateHash = await sha256Hex(`${user.pinSalt || ''}:${String(payload.currentPin || '')}`);
      if (!payload.currentPin || candidateHash !== user.pinHash) {
        throw new Error(payload.enable ? 'Current PIN is incorrect' : 'Current PIN is required to disable PIN lock');
      }
    }

    if (!payload.enable) {
      user.pinHash = '';
      user.pinSalt = '';
      state.settings.pinEnabled = false;
      await persistState(state);
      return { ok: true, pinEnabled: false, hasPin: false };
    }

    const cleanPin = String(payload.newPin || '').replace(/\D/g, '');
    const len: 4 | 6 = Number(payload.pinLength) === 6 ? 6 : 4;
    if (cleanPin.length !== len) {
      throw new Error(`PIN must be ${len} digits`);
    }

    const salt = generateSalt();
    user.pinSalt = salt;
    user.pinHash = await sha256Hex(`${salt}:${cleanPin}`);
    user.pinLength = len;
    state.settings.pinEnabled = true;
    state.settings.pinLength = len;
    await persistState(state);

    return { ok: true, pinEnabled: true, pinLength: len, hasPin: true };
  },

  async setBiometric(payload: {
    credentialId: string;
    enabled: boolean;
  }): Promise<{ ok: boolean; biometricEnabled: boolean }> {
    const state = await getState();
    const user = state.users[0];
    if (!user) throw new Error('User not found');

    user.biometricCredentialId = payload.credentialId || '';
    state.settings.biometricEnabled = Boolean(payload.enabled);
    await persistState(state);
    return { ok: true, biometricEnabled: Boolean(payload.enabled) };
  },

  async exportBackup(): Promise<any> {
    const state = await getState();
    return {
      exportedAt: new Date().toISOString(),
      version: '2.4.0',
      storage: 'local-browser',
      tables: {
        Users: state.users.map((u) => ({
          id: u.id,
          name: u.name,
          email: u.email,
          role: u.role,
          pinLength: u.pinLength,
          createdAt: u.createdAt,
        })),
        ProductCategories: cloneState(state.categories),
        Suppliers: cloneState(state.suppliers),
        Products: cloneState(state.products),
        ProductBatches: cloneState(state.batches),
        InventoryTransactions: cloneState(state.transactions),
        Notifications: cloneState(state.notifications),
        AppSettings: [cloneState(state.settings)],
      },
    };
  },

  async restoreBackup(snapshot: any): Promise<{ ok: boolean }> {
    const tables = snapshot?.tables;
    if (!tables || !Array.isArray(tables.Products) || !Array.isArray(tables.ProductBatches)) {
      throw new Error('Invalid backup file format');
    }

    const state = await getState();
    const now = new Date().toISOString();

    if (Array.isArray(tables.ProductCategories)) {
      state.categories = tables.ProductCategories.map((c: any) => ({
        id: Number(c.id),
        nameAr: c.nameAr || '',
        nameEn: c.nameEn || '',
        color: c.color || '#2563EB',
        icon: c.icon || 'Package',
        createdAt: c.createdAt || now,
      }));
    } else {
      state.categories = [];
    }

    if (Array.isArray(tables.Suppliers)) {
      state.suppliers = tables.Suppliers.map((s: any) => ({
        id: Number(s.id),
        name: s.name || '',
        phone: s.phone || '',
        email: s.email || '',
        address: s.address || '',
        notes: s.notes || '',
        createdAt: s.createdAt || now,
      }));
    } else {
      state.suppliers = [];
    }

    state.products = tables.Products.map((p: any) => ({
      id: Number(p.id),
      name: p.name || '',
      nameEn: p.nameEn || '',
      sku: p.sku || `FS-${p.id}`,
      barcode: p.barcode || '',
      categoryId: p.categoryId ? Number(p.categoryId) : null,
      supplierId: p.supplierId ? Number(p.supplierId) : null,
      imageUrl: p.imageUrl || '',
      purchasePrice: Number(p.purchasePrice) || 0,
      sellingPrice: Number(p.sellingPrice) || 0,
      minStockThreshold: p.minStockThreshold ?? 5,
      unit: p.unit || 'قطعة',
      storageLocation: p.storageLocation || '',
      notes: p.notes || '',
      alertsEnabled: p.alertsEnabled !== undefined ? Boolean(p.alertsEnabled) : true,
      preAlertMonths: Math.max(0, Math.floor(Number(p.preAlertMonths) || 0)),
      preAlertDays: Math.max(0, Math.floor(Number(p.preAlertDays) || 0)),
      createdAt: p.createdAt || now,
      updatedAt: p.updatedAt || now,
    }));

    state.batches = tables.ProductBatches.map((b: any) => ({
      id: Number(b.id),
      productId: Number(b.productId),
      batchNumber: b.batchNumber || `B-${b.id}`,
      quantity: Number(b.quantity) || 0,
      initialQuantity: Number(b.initialQuantity ?? b.quantity) || 0,
      productionDate: b.productionDate || '',
      expiryDate: b.expiryDate,
      storageLocation: b.storageLocation || '',
      notes: b.notes || '',
      createdAt: b.createdAt || now,
    }));

    if (Array.isArray(tables.InventoryTransactions)) {
      state.transactions = tables.InventoryTransactions.map((t: any) => ({
        id: Number(t.id),
        productId: Number(t.productId),
        batchId: t.batchId ? Number(t.batchId) : null,
        type: t.type,
        quantity: Number(t.quantity) || 0,
        unitCost: Number(t.unitCost) || 0,
        unitPrice: Number(t.unitPrice) || 0,
        notes: t.notes || '',
        createdBy: t.createdBy || 'System',
        createdAt: t.createdAt || now,
      }));
    } else {
      state.transactions = [];
    }

    state.notifications = [];

    const maxId = (arr: Array<{ id: number }>) => arr.reduce((m, x) => Math.max(m, Number(x.id) || 0), 0) + 1;
    state.nextIds = {
      users: Math.max(state.nextIds.users, maxId(state.users)),
      categories: maxId(state.categories),
      suppliers: maxId(state.suppliers),
      products: maxId(state.products),
      batches: maxId(state.batches),
      transactions: maxId(state.transactions),
      notifications: 1,
    };

    syncNotificationsOnState(state);
    await persistState(state);
    return { ok: true };
  },

  async importProducts(rows: any[]): Promise<{ ok: boolean; imported: number }> {
    if (!Array.isArray(rows) || rows.length === 0) {
      throw new Error('No rows provided for import');
    }

    const state = await getState();
    const now = new Date().toISOString();
    let imported = 0;

    for (const r of rows) {
      const name = r.name || r['اسم المنتج'] || r.Name;
      const rawExpiry = r.expiryDate || r['تاريخ الانتهاء'] || r.ExpiryDate;
      const expiryDate = normalizeImportDate(rawExpiry);
      if (!name || !expiryDate) continue;

      const qty = Math.max(0, Number(r.quantity ?? r['الكمية'] ?? r.Quantity ?? 10));
      let sku = String(r.sku || r['رقم المنتج'] || r.SKU || `IMP-${Date.now().toString().slice(-5)}-${imported}`).trim();
      if (state.products.some((p) => p.sku === sku)) {
        sku = `${sku}-${Date.now().toString().slice(-4)}-${imported}`;
      }

      const productId = state.nextIds.products++;
      state.products.push({
        id: productId,
        name: String(name).trim(),
        nameEn: String(r.nameEn || '').trim(),
        sku,
        barcode: String(r.barcode || r['الباركود'] || '').trim(),
        categoryId: null,
        supplierId: null,
        imageUrl: '',
        purchasePrice: Number(r.purchasePrice ?? r['سعر الشراء'] ?? 0) || 0,
        sellingPrice: Number(r.sellingPrice ?? r['سعر البيع'] ?? 0) || 0,
        minStockThreshold: Number.isFinite(Number(r.minStockThreshold)) ? Math.max(0, Number(r.minStockThreshold)) : 5,
        unit: String(r.unit || r['الوحدة'] || 'قطعة'),
        storageLocation: String(r.storageLocation || r['مكان التخزين'] || ''),
        notes: String(r.notes || ''),
        alertsEnabled: true,
        preAlertMonths: 0,
        preAlertDays: 0,
        createdAt: now,
        updatedAt: now,
      });

      const prodDate = normalizeImportDate(r.productionDate || r['تاريخ الإنتاج'] || '');
      state.batches.push({
        id: state.nextIds.batches++,
        productId,
        batchNumber: String(r.batchNumber || `B-IMP-${imported + 1}`),
        quantity: qty,
        initialQuantity: qty,
        productionDate: prodDate,
        expiryDate,
        storageLocation: String(r.storageLocation || ''),
        notes: '',
        createdAt: now,
      });

      imported++;
    }

    syncNotificationsOnState(state);
    await persistState(state);
    return { ok: true, imported };
  },
};
