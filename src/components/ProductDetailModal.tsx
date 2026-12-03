import React, { useEffect, useState } from 'react';
import {
  Bell,
  BellOff,
  Calculator,
  Calendar,
  Edit3,
  Layers,
  MapPin,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { getDict } from '../i18n';
import { InventoryTransaction, Language, Product, ProductBatch } from '../types';
import { api } from '../utils/api';
import { ConfirmDialog } from './ConfirmDialog';
import { InteractiveCalendar } from './InteractiveCalendar';
import { NumericKeypadModal } from './NumericKeypadModal';
import { ProductImage } from './ProductImage';
import { StatusLabel } from './StatusLabel';

interface ProductDetailModalProps {
  productId: number | null;
  lang: Language;
  currency: string;
  onEditProduct: (product: Product) => void;
  onDeletedProduct: (id: number) => void;
  onRefresh: () => void;
  onClose: () => void;
  onToast: (msg: string) => void;
}

export const ProductDetailModal: React.FC<ProductDetailModalProps> = ({
  productId,
  lang,
  currency,
  onEditProduct,
  onDeletedProduct,
  onRefresh,
  onClose,
  onToast,
}) => {
  const t = getDict(lang);
  const [product, setProduct] = useState<(Product & { transactions: InventoryTransaction[] }) | null>(null);
  const [loading, setLoading] = useState(false);

  // Add batch form state
  const [showAddBatch, setShowAddBatch] = useState(false);
  const [batchNumber, setBatchNumber] = useState('');
  const [batchQty, setBatchQty] = useState(10);
  const [prodDate, setProdDate] = useState('');
  const [expDate, setExpDate] = useState('');
  const [batchLocation, setBatchLocation] = useState('');
  const [keypadOpen, setKeypadOpen] = useState(false);

  // Confirmations
  const [confirmDeleteProd, setConfirmDeleteProd] = useState(false);
  const [batchToDelete, setBatchToDelete] = useState<ProductBatch | null>(null);

  const loadDetail = async (id: number, silent = false) => {
    if (!silent) setLoading(true);
    try {
      const data = await api.getProductDetail(id);
      setProduct(data);
    } catch (err: any) {
      onToast(err.message);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    if (productId) {
      loadDetail(productId);
      setShowAddBatch(false);
    } else {
      setProduct(null);
    }
  }, [productId]);

  if (!productId) return null;

  const openBatchForm = () => {
    const today = new Date();
    const plus30 = new Date(today.getTime() + 30 * 24 * 60 * 60 * 1000);
    const localToday = today.toLocaleDateString('en-CA');
    const localPlus30 = plus30.toLocaleDateString('en-CA');
    setBatchNumber(`B-${localToday.slice(2).replace(/-/g, '')}-${Math.floor(10 + Math.random() * 89)}`);
    setBatchQty(10);
    setProdDate(localToday);
    setExpDate(localPlus30);
    setBatchLocation(product?.storageLocation || '');
    setShowAddBatch(true);
  };

  const handleAddBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!product || !expDate) return;
    try {
      await api.addBatch(product.id, {
        batchNumber,
        quantity: batchQty,
        productionDate: prodDate,
        expiryDate: expDate,
        storageLocation: batchLocation,
      });
      setShowAddBatch(false);
      onToast(t.products.batchAddedSuccess);
      await loadDetail(product.id, true);
      onRefresh();
    } catch (err: any) {
      onToast(err.message);
    }
  };

  const handleToggleAlerts = async () => {
    if (!product) return;
    try {
      await api.updateProduct(product.id, { alertsEnabled: !product.alertsEnabled });
      await loadDetail(product.id, true);
      onRefresh();
    } catch (err: any) {
      onToast(err.message);
    }
  };

  const handleDeleteProduct = async () => {
    if (!product) return;
    try {
      await api.deleteProduct(product.id);
      setConfirmDeleteProd(false);
      onDeletedProduct(product.id);
      onClose();
    } catch (err: any) {
      onToast(err.message);
    }
  };

  const handleDeleteBatch = async () => {
    if (!batchToDelete || !product) return;
    try {
      await api.deleteBatch(batchToDelete.id);
      setBatchToDelete(null);
      await loadDetail(product.id, true);
      onRefresh();
    } catch (err: any) {
      onToast(err.message);
    }
  };

  const handleAdjustBatchQty = async (batch: ProductBatch, delta: number) => {
    if (!product) return;
    const nextQty = Math.max(0, batch.quantity + delta);
    try {
      await api.updateBatch(batch.id, { quantity: nextQty });
      await loadDetail(product.id, true);
      onRefresh();
    } catch (err: any) {
      onToast(err.message);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto">
      <div className="w-full sm:max-w-3xl max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">{t.products.detailsTitle}</h2>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto p-5 space-y-6">
          {(loading && !product) || !product ? (
            <div className="py-12 text-center text-sm text-slate-500">{t.common.loading}</div>
          ) : (
            <>
              {/* Header summary */}
              <div className="flex flex-col sm:flex-row gap-4 items-start">
                <ProductImage
                  src={product.imageUrl}
                  alt={product.name}
                  className="w-24 h-24 rounded-2xl"
                  accentColor={product.categoryColor}
                />
                <div className="flex-1 min-w-0 space-y-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                        {lang === 'ar' ? product.name : product.nameEn || product.name}
                      </h3>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mt-1">
                        <span className="font-mono-code">{product.sku}</span>
                        {product.barcode && (
                          <>
                            <span>·</span>
                            <span className="font-mono-code">{product.barcode}</span>
                          </>
                        )}
                        {(product.categoryNameAr || product.categoryNameEn) && (
                          <>
                            <span>·</span>
                            <span>{lang === 'ar' ? product.categoryNameAr : product.categoryNameEn}</span>
                          </>
                        )}
                        {product.supplierName && (
                          <>
                            <span>·</span>
                            <span>{product.supplierName}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleToggleAlerts}
                        className={`min-h-[38px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                          product.alertsEnabled
                            ? 'border-orange-200 dark:border-orange-800 bg-orange-50 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300'
                            : 'border-slate-200 dark:border-slate-700 text-slate-500'
                        }`}
                      >
                        {product.alertsEnabled ? <Bell className="w-3.5 h-3.5" /> : <BellOff className="w-3.5 h-3.5" />}
                        <span>{product.alertsEnabled ? (lang === 'ar' ? 'التنبيهات مفعلة' : 'Alerts On') : (lang === 'ar' ? 'التنبيهات متوقفة' : 'Alerts Off')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onEditProduct(product);
                        }}
                        className="min-h-[38px] px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>{t.common.edit}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteProd(true)}
                        className="min-h-[38px] px-3 rounded-xl bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400 hover:bg-red-100 text-xs font-bold inline-flex items-center gap-1.5"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <StatusLabel
                    status={product.expiryStatus}
                    daysLeft={product.nearestDaysLeft}
                    isLowStock={product.isLowStock}
                    lang={lang}
                  />

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
                    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">{t.products.quantity}</div>
                      <div className="text-base font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                        {product.totalQuantity} {product.unit}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">{t.products.purchasePrice}</div>
                      <div className="text-base font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                        {product.purchasePrice} {currency}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">{t.products.sellingPrice}</div>
                      <div className="text-base font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                        {product.sellingPrice} {currency}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">{t.products.minStock}</div>
                      <div className="text-base font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                        {product.minStockThreshold} {product.unit}
                      </div>
                    </div>
                  </div>

                  {(product.storageLocation || product.notes || Number(product.preAlertMonths) > 0 || Number(product.preAlertDays) > 0) && (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-300 pt-1">
                      {product.storageLocation && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-blue-600" />
                          <span>{product.storageLocation}</span>
                        </span>
                      )}
                      {(Number(product.preAlertMonths) > 0 || Number(product.preAlertDays) > 0) && (
                        <span className="text-orange-700 dark:text-orange-300 font-semibold">
                          {lang === 'ar'
                            ? `منبه مسبق: ${Number(product.preAlertMonths) || 0} شهر و ${Number(product.preAlertDays) || 0} يوم`
                            : `Pre-alert: ${Number(product.preAlertMonths) || 0}mo ${Number(product.preAlertDays) || 0}d`}
                        </span>
                      )}
                      {product.notes && <span>· {product.notes}</span>}
                    </div>
                  )}
                </div>
              </div>

              {/* Batches section */}
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                    <Layers className="w-4 h-4 text-orange-600" />
                    <span>{t.products.batchesTitle} ({product.batches.length})</span>
                  </div>
                  <button
                    type="button"
                    onClick={openBatchForm}
                    className="min-h-[38px] px-3 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t.products.addBatch}</span>
                  </button>
                </div>

                {showAddBatch && (
                  <form
                    onSubmit={handleAddBatch}
                    className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-3"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          {t.products.batchNumber}
                        </label>
                        <input
                          type="text"
                          required
                          value={batchNumber}
                          onChange={(e) => setBatchNumber(e.target.value)}
                          className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono-code"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          {t.products.quantity}
                        </label>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min="1"
                            required
                            value={batchQty}
                            onChange={(e) => setBatchQty(Math.max(0, Number(e.target.value) || 0))}
                            className="flex-1 min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm tabular-nums"
                          />
                          <button
                            type="button"
                            onClick={() => setKeypadOpen(true)}
                            className="min-h-[42px] px-2.5 rounded-xl bg-orange-100 dark:bg-orange-950/50 text-orange-700 dark:text-orange-300"
                          >
                            <Calculator className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                      <InteractiveCalendar
                        label={t.products.productionDate}
                        value={prodDate}
                        onChange={setProdDate}
                        lang={lang}
                        showPresets={false}
                      />
                      <InteractiveCalendar
                        label={t.products.expiryDate}
                        value={expDate}
                        onChange={setExpDate}
                        lang={lang}
                        required
                        showPresets
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowAddBatch(false)}
                        className="px-3 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                      >
                        {t.common.cancel}
                      </button>
                      <button
                        type="submit"
                        className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold"
                      >
                        {t.common.save}
                      </button>
                    </div>
                  </form>
                )}

                {product.batches.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4">{t.products.noBatches}</p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
                    {product.batches.map((b) => (
                      <div key={b.id} className="p-3.5 flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                            <span className="font-mono-code">{b.batchNumber}</span>
                            <span className="text-slate-400">·</span>
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300 tabular-nums">
                              <Calendar className="w-3.5 h-3.5 text-blue-600" />
                              {b.expiryDate}
                            </span>
                          </div>
                          <StatusLabel
                            status={b.status === 'depleted' ? 'valid' : b.status}
                            daysLeft={b.daysLeft}
                            lang={lang}
                          />
                        </div>

                        <div className="flex items-center gap-2">
                          <div className="flex items-center rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
                            <button
                              type="button"
                              onClick={() => handleAdjustBatchQty(b, -1)}
                              className="w-8 h-8 flex items-center justify-center text-sm font-bold hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              -
                            </button>
                            <span className="px-2.5 text-xs font-bold tabular-nums">{b.quantity}</span>
                            <button
                              type="button"
                              onClick={() => handleAdjustBatchQty(b, 1)}
                              className="w-8 h-8 flex items-center justify-center text-sm font-bold hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              +
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => setBatchToDelete(b)}
                            className="w-8 h-8 rounded-lg flex items-center justify-center text-red-500 hover:bg-red-50 dark:hover:bg-red-950/50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Product movement history */}
              {product.transactions && product.transactions.length > 0 && (
                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {t.products.stockHistory}
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
                    {product.transactions.slice(0, 8).map((tx) => (
                      <div key={tx.id} className="px-3.5 py-2.5 flex items-center justify-between text-xs">
                        <div className="space-y-0.5">
                          <div className="font-semibold text-slate-800 dark:text-slate-200">
                            {t.inventory[tx.type]} {tx.batchNumber ? `· ${tx.batchNumber}` : ''}
                          </div>
                          {tx.notes && <div className="text-slate-500">{tx.notes}</div>}
                        </div>
                        <div className="text-end tabular-nums">
                          <div className={`font-bold ${tx.type === 'in' ? 'text-emerald-600' : 'text-orange-600'}`}>
                            {tx.type === 'in' ? '+' : '-'}{tx.quantity} {product.unit}
                          </div>
                          <div className="text-[11px] text-slate-400">{tx.createdAt.slice(0, 10)}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      <NumericKeypadModal
        open={keypadOpen}
        initialValue={batchQty}
        title={t.products.quantity}
        lang={lang}
        onConfirm={(val) => setBatchQty(val)}
        onClose={() => setKeypadOpen(false)}
      />

      <ConfirmDialog
        open={confirmDeleteProd}
        title={t.products.deleteConfirmTitle}
        message={t.products.deleteConfirmBody}
        confirmLabel={t.products.confirmDelete}
        cancelLabel={t.products.cancel}
        onConfirm={handleDeleteProduct}
        onCancel={() => setConfirmDeleteProd(false)}
      />

      <ConfirmDialog
        open={Boolean(batchToDelete)}
        title={t.products.deleteConfirmTitle}
        message={lang === 'ar' ? `هل تريد حذف الدفعة (${batchToDelete?.batchNumber})؟` : `Delete batch (${batchToDelete?.batchNumber})?`}
        confirmLabel={t.products.confirmDelete}
        cancelLabel={t.products.cancel}
        onConfirm={handleDeleteBatch}
        onCancel={() => setBatchToDelete(null)}
      />
    </div>
  );
};
