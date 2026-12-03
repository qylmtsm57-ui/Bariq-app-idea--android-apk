import { AppSettings } from '../types';
import { localDb } from './localDb';

export const api = {
  bootstrap: () => localDb.bootstrap(),
  getDashboard: () => localDb.getDashboard(),
  getProducts: (params?: { search?: string; status?: string; categoryId?: number }) => localDb.getProducts(params),
  getProductDetail: (id: number) => localDb.getProductDetail(id),
  createProduct: (payload: any) => localDb.createProduct(payload),
  updateProduct: (id: number, payload: any) => localDb.updateProduct(id, payload),
  deleteProduct: (id: number) => localDb.deleteProduct(id),

  addBatch: (productId: number, payload: any) => localDb.addBatch(productId, payload),
  updateBatch: (batchId: number, payload: any) => localDb.updateBatch(batchId, payload),
  deleteBatch: (batchId: number) => localDb.deleteBatch(batchId),

  getCategories: () => localDb.getCategories(),
  createCategory: (payload: any) => localDb.createCategory(payload),
  deleteCategory: (id: number) => localDb.deleteCategory(id),

  getSuppliers: () => localDb.getSuppliers(),
  createSupplier: (payload: any) => localDb.createSupplier(payload),
  deleteSupplier: (id: number) => localDb.deleteSupplier(id),

  getTransactions: (params?: { type?: string; productId?: number }) => localDb.getTransactions(params),
  createTransaction: (payload: any) => localDb.createTransaction(payload),

  getNotifications: () => localDb.getNotifications(),
  syncNotifications: () => localDb.syncNotifications(),
  markNotificationRead: (id: number) => localDb.markNotificationRead(id),
  markAllNotificationsRead: () => localDb.markAllNotificationsRead(),
  deleteNotification: (id: number) => localDb.deleteNotification(id),
  clearNotifications: (mode: 'read' | 'all' = 'read') => localDb.clearNotifications(mode),

  getReports: () => localDb.getReports(),

  getSettings: () => localDb.getSettings(),
  updateSettings: (payload: Partial<AppSettings>) => localDb.updateSettings(payload),

  getAuthStatus: () => localDb.getAuthStatus(),
  verifyPin: (pin: string) => localDb.verifyPin(pin),
  setPin: (payload: { currentPin?: string; newPin?: string; pinLength?: number; enable: boolean }) =>
    localDb.setPin(payload),
  setBiometric: (payload: { credentialId: string; enabled: boolean }) => localDb.setBiometric(payload),

  exportBackup: () => localDb.exportBackup(),
  restoreBackup: (snapshot: any) => localDb.restoreBackup(snapshot),
  importProducts: (rows: any[]) => localDb.importProducts(rows),
};

