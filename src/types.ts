export type Language = 'ar' | 'en';
export type ThemeMode = 'light' | 'dark';

export type ExpiryStatus = 'valid' | 'expiring_soon' | 'expired';
export type BatchStatus = 'valid' | 'expiring_soon' | 'expired' | 'depleted';

export type TransactionType = 'in' | 'sale' | 'consume' | 'damaged' | 'expired_writeoff' | 'adjustment';

export type NotificationType =
  | 'expiring_30'
  | 'expiring_15'
  | 'expiring_7'
  | 'expiring_3'
  | 'expiring_today'
  | 'expired'
  | 'low_stock'
  | 'custom_pre_alert';

export interface UserProfile {
  id: number;
  name: string;
  email: string;
  role: string;
  pinLength: number;
  biometricCredentialId?: string;
  hasPin: boolean;
  createdAt: string;
}

export interface ProductCategory {
  id: number;
  nameAr: string;
  nameEn: string;
  color: string;
  icon: string;
  createdAt: string;
}

export interface Supplier {
  id: number;
  name: string;
  phone: string;
  email: string;
  address: string;
  notes: string;
  createdAt: string;
}

export interface ProductBatch {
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
  daysLeft: number;
  status: BatchStatus;
}

export interface Product {
  id: number;
  name: string;
  nameEn: string;
  sku: string;
  barcode: string;
  categoryId: number | null;
  supplierId: number | null;
  categoryNameAr?: string;
  categoryNameEn?: string;
  categoryColor?: string;
  categoryIcon?: string;
  supplierName?: string;
  imageUrl: string;
  purchasePrice: number;
  sellingPrice: number;
  minStockThreshold: number;
  unit: string;
  storageLocation: string;
  notes: string;
  alertsEnabled: boolean;
  preAlertMonths?: number;
  preAlertDays?: number;
  createdAt: string;
  updatedAt: string;
  totalQuantity: number;
  nearestExpiryDate: string | null;
  nearestDaysLeft: number | null;
  expiryStatus: ExpiryStatus;
  isLowStock: boolean;
  batchCount: number;
  batches: ProductBatch[];
}

export interface InventoryTransaction {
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
  productName?: string;
  productNameEn?: string;
  productSku?: string;
  productUnit?: string;
  productImage?: string;
  batchNumber?: string;
  batchExpiryDate?: string;
}

export interface AppNotification {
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
  createdAt: string;
  productName?: string;
  productNameEn?: string;
  productImage?: string;
  batchNumber?: string;
  expiryDate?: string;
}

export interface AppSettings {
  id: number;
  language: Language;
  theme: ThemeMode;
  currency: string;
  alertDays: number[];
  notificationsEnabled: boolean;
  soundEnabled: boolean;
  soundStyle: 'chime' | 'bell' | 'pulse';
  pushEnabled: boolean;
  emailNotificationsEnabled: boolean;
  notificationEmail: string;
  webhookUrl: string;
  pinEnabled: boolean;
  pinLength: 4 | 6;
  autoLockMinutes: number;
  biometricEnabled: boolean;
  preExpiryAlarmEnabled: boolean;
  alarmTime: string;
  alarmLeadDays: number;
  alarmLastTriggeredDate: string;
  storeName: string;
  updatedAt: string;
}

export interface DashboardData {
  metrics: {
    totalProducts: number;
    validProducts: number;
    expiringSoonProducts: number;
    expiredProducts: number;
    lowStockProducts: number;
    totalInventoryCost: number;
    totalInventoryRetail: number;
    totalUnits: number;
  };
  categorySummary: Array<{
    id: number;
    nameAr: string;
    nameEn: string;
    color: string;
    productCount: number;
    totalUnits: number;
  }>;
  recentTransactions: InventoryTransaction[];
  products: Product[];
}

export interface AuthStatus {
  pinEnabled: boolean;
  pinLength: 4 | 6;
  autoLockMinutes: number;
  biometricEnabled: boolean;
  hasPin: boolean;
  userName: string;
  biometricCredentialId: string;
}
