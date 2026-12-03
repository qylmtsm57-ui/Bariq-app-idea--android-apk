import React, { useMemo, useState } from 'react';
import { Edit3, Eye, Layers, MapPin, Plus, ScanBarcode, Search, Trash2 } from 'lucide-react';
import { BarcodeScannerModal } from '../components/BarcodeScannerModal';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ProductImage } from '../components/ProductImage';
import { StatusLabel } from '../components/StatusLabel';
import { getDict } from '../i18n';
import { Language, Product, ProductCategory } from '../types';
import { api } from '../utils/api';

interface ProductsPageProps {
  products: Product[];
  categories: ProductCategory[];
  loading: boolean;
  lang: Language;
  currency: string;
  onAddProduct: () => void;
  onEditProduct: (product: Product) => void;
  onSelectProduct: (id: number) => void;
  onRefresh: () => void;
  onToast: (msg: string) => void;
}

export const ProductsPage: React.FC<ProductsPageProps> = ({
  products,
  categories,
  loading,
  lang,
  currency,
  onAddProduct,
  onEditProduct,
  onSelectProduct,
  onRefresh,
  onToast,
}) => {
  const t = getDict(lang);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [productToDelete, setProductToDelete] = useState<Product | null>(null);

  const filtered = useMemo(() => {
    return products.filter((p) => {
      if (categoryFilter !== 'all' && String(p.categoryId) !== categoryFilter) return false;
      if (statusFilter === 'low_stock' && !p.isLowStock) return false;
      if (statusFilter !== 'all' && statusFilter !== 'low_stock' && p.expiryStatus !== statusFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hay = `${p.name} ${p.nameEn} ${p.sku} ${p.barcode} ${p.storageLocation} ${p.supplierName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [products, categoryFilter, statusFilter, search]);

  const confirmDelete = async () => {
    if (!productToDelete) return;
    try {
      await api.deleteProduct(productToDelete.id);
      setProductToDelete(null);
      onToast(t.products.deletedSuccess);
      onRefresh();
    } catch (err: any) {
      onToast(err.message);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">{t.products.title}</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            {filtered.length} / {products.length} {lang === 'ar' ? 'منتج مسجل' : 'registered products'}
          </p>
        </div>
        <button
          type="button"
          onClick={onAddProduct}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-bold inline-flex items-center gap-2 whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>{t.dashboard.addProduct}</span>
        </button>
      </div>

      {/* Filters Toolbar */}
      <div className="flex flex-col lg:flex-row gap-3">
        <div className="flex items-center gap-2 flex-1">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.dashboard.quickSearch}
              className="w-full min-h-[44px] ps-10 pe-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm"
            />
          </div>
          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-blue-500 inline-flex items-center gap-1.5 text-xs font-bold shrink-0"
          >
            <ScanBarcode className="w-4 h-4 text-blue-600" />
            <span className="hidden sm:inline">{t.products.scanBarcode}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-semibold"
          >
            <option value="all">{lang === 'ar' ? 'كل التصنيفات' : 'All Categories'}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {lang === 'ar' ? c.nameAr : c.nameEn}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-semibold"
          >
            <option value="all">{t.filters.all}</option>
            <option value="valid">{t.filters.valid}</option>
            <option value="expiring_soon">{t.filters.expiring_soon}</option>
            <option value="expired">{t.filters.expired}</option>
            <option value="low_stock">{t.filters.low_stock}</option>
          </select>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 animate-pulse">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-32 rounded-2xl bg-slate-200 dark:bg-slate-800" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="p-12 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center space-y-3">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">{t.products.emptyTitle}</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">{t.products.emptyDesc}</p>
          <button
            type="button"
            onClick={onAddProduct}
            className="min-h-[44px] px-5 rounded-xl bg-orange-600 text-white text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>{t.dashboard.addProduct}</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((product) => (
            <div
              key={product.id}
              className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-4"
            >
              <div className="flex items-start gap-3.5">
                <ProductImage
                  src={product.imageUrl}
                  alt={product.name}
                  className="w-20 h-20 rounded-2xl"
                  accentColor={product.categoryColor}
                />
                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectProduct(product.id)}
                      className="text-start text-base font-bold text-slate-900 dark:text-slate-100 hover:text-blue-600 dark:hover:text-blue-400 truncate"
                    >
                      {lang === 'ar' ? product.name : product.nameEn || product.name}
                    </button>
                    <span className="text-sm font-extrabold text-blue-600 dark:text-blue-400 tabular-nums shrink-0">
                      {product.totalQuantity} {product.unit}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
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
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                    <span>
                      {t.products.purchasePrice}: <strong>{product.purchasePrice} {currency}</strong>
                    </span>
                    <span>·</span>
                    <span>
                      {t.products.sellingPrice}: <strong>{product.sellingPrice} {currency}</strong>
                    </span>
                    {product.storageLocation && (
                      <>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3 h-3 text-slate-400" />
                          {product.storageLocation}
                        </span>
                      </>
                    )}
                  </div>

                  <StatusLabel
                    status={product.expiryStatus}
                    daysLeft={product.nearestDaysLeft}
                    isLowStock={product.isLowStock}
                    lang={lang}
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                  <Layers className="w-3.5 h-3.5 text-orange-600" />
                  <span>
                    {t.dashboard.batchesCount.replace('{count}', String(product.batchCount))} ·{' '}
                    {product.nearestExpiryDate || '—'}
                  </span>
                </span>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onSelectProduct(product.id)}
                    className="min-h-[36px] px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>{lang === 'ar' ? 'الدفعات' : 'Batches'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onEditProduct(product)}
                    className="min-h-[36px] px-3 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 hover:bg-blue-100 text-xs font-semibold inline-flex items-center gap-1"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setProductToDelete(product)}
                    className="min-h-[36px] px-3 rounded-xl bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400 hover:bg-red-100 text-xs font-semibold inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <BarcodeScannerModal
        open={scannerOpen}
        lang={lang}
        onDetected={(code) => setSearch(code)}
        onClose={() => setScannerOpen(false)}
      />

      <ConfirmDialog
        open={Boolean(productToDelete)}
        title={t.products.deleteConfirmTitle}
        message={t.products.deleteConfirmBody}
        confirmLabel={t.products.confirmDelete}
        cancelLabel={t.products.cancel}
        onConfirm={confirmDelete}
        onCancel={() => setProductToDelete(null)}
      />
    </div>
  );
};
