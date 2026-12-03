import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Package,
  PackageMinus,
  Plus,
  ScanBarcode,
  Search,
  Wallet,
  XCircle,
} from 'lucide-react';
import { BarcodeScannerModal } from '../components/BarcodeScannerModal';
import { ProductImage } from '../components/ProductImage';
import { StatusLabel } from '../components/StatusLabel';
import { getDict } from '../i18n';
import { DashboardData, Language, Product } from '../types';

interface DashboardPageProps {
  data: DashboardData | null;
  loading: boolean;
  lang: Language;
  currency: string;
  onAddProduct: () => void;
  onSelectProduct: (id: number) => void;
  onGoToProducts: () => void;
}

type FilterKey = 'all' | 'valid' | 'expiring_soon' | 'expired' | 'low_stock';

export const DashboardPage: React.FC<DashboardPageProps> = ({
  data,
  loading,
  lang,
  currency,
  onAddProduct,
  onSelectProduct,
  onGoToProducts,
}) => {
  const t = getDict(lang);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterKey>('all');
  const [scannerOpen, setScannerOpen] = useState(false);

  const filteredProducts = useMemo(() => {
    if (!data?.products) return [];
    return data.products.filter((p) => {
      if (filter === 'low_stock' && !p.isLowStock) return false;
      if (filter !== 'all' && filter !== 'low_stock' && p.expiryStatus !== filter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hay = `${p.name} ${p.nameEn} ${p.sku} ${p.barcode} ${p.storageLocation}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data, filter, search]);

  if (loading || !data) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-24 rounded-2xl bg-slate-200 dark:bg-slate-800" />
          ))}
        </div>
        <div className="h-56 rounded-2xl bg-slate-200 dark:bg-slate-800" />
      </div>
    );
  }

  const { metrics, categorySummary } = data;
  const totalForRing = Math.max(1, metrics.validProducts + metrics.expiringSoonProducts + metrics.expiredProducts);
  const validPct = Math.round((metrics.validProducts / totalForRing) * 100);
  const soonPct = Math.round((metrics.expiringSoonProducts / totalForRing) * 100);
  const expiredPct = Math.max(0, 100 - validPct - soonPct);

  const circumference = 2 * Math.PI * 44;
  const validDash = (metrics.validProducts / totalForRing) * circumference;
  const soonDash = (metrics.expiringSoonProducts / totalForRing) * circumference;
  const expiredDash = (metrics.expiredProducts / totalForRing) * circumference;

  const maxCategoryUnits = Math.max(1, ...categorySummary.map((c) => c.totalUnits));

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">{t.dashboard.title}</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">{t.dashboard.welcome}</p>
        </div>
        <button
          type="button"
          onClick={onAddProduct}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-bold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>{t.dashboard.addProduct}</span>
        </button>
      </div>

      {/* 5 KPI Cards + Inventory Value */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <button
          type="button"
          onClick={() => setFilter('all')}
          className={`text-start p-4 rounded-2xl bg-white dark:bg-slate-900 border transition-colors ${
            filter === 'all'
              ? 'border-blue-600 ring-1 ring-blue-600'
              : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-2">
            <span className="text-xs font-semibold">{t.dashboard.totalProducts}</span>
            <Package className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
            {metrics.totalProducts}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setFilter('valid')}
          className={`text-start p-4 rounded-2xl bg-white dark:bg-slate-900 border transition-colors ${
            filter === 'valid'
              ? 'border-emerald-600 ring-1 ring-emerald-600'
              : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-2">
            <span className="text-xs font-semibold">{t.dashboard.validProducts}</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
            {metrics.validProducts}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setFilter('expiring_soon')}
          className={`text-start p-4 rounded-2xl bg-white dark:bg-slate-900 border transition-colors ${
            filter === 'expiring_soon'
              ? 'border-orange-600 ring-1 ring-orange-600'
              : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-2">
            <span className="text-xs font-semibold">{t.dashboard.expiringSoon}</span>
            <Clock className="w-4 h-4 text-orange-600" />
          </div>
          <div className="text-2xl font-extrabold text-orange-600 dark:text-orange-400 tabular-nums">
            {metrics.expiringSoonProducts}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setFilter('expired')}
          className={`text-start p-4 rounded-2xl bg-white dark:bg-slate-900 border transition-colors ${
            filter === 'expired'
              ? 'border-red-600 ring-1 ring-red-600'
              : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-2">
            <span className="text-xs font-semibold">{t.dashboard.expired}</span>
            <XCircle className="w-4 h-4 text-red-600" />
          </div>
          <div className="text-2xl font-extrabold text-red-600 dark:text-red-400 tabular-nums">
            {metrics.expiredProducts}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setFilter('low_stock')}
          className={`text-start p-4 rounded-2xl bg-white dark:bg-slate-900 border transition-colors ${
            filter === 'low_stock'
              ? 'border-amber-600 ring-1 ring-amber-600'
              : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-2">
            <span className="text-xs font-semibold">{t.dashboard.lowStock}</span>
            <PackageMinus className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-extrabold text-amber-700 dark:text-amber-400 tabular-nums">
            {metrics.lowStockProducts}
          </div>
        </button>

        <div className="p-4 rounded-2xl bg-blue-600 text-white border border-blue-700">
          <div className="flex items-center justify-between text-blue-100 mb-2">
            <span className="text-xs font-semibold">{t.dashboard.inventoryValue}</span>
            <Wallet className="w-4 h-4 text-white" />
          </div>
          <div className="text-xl font-extrabold tabular-nums">
            {metrics.totalInventoryRetail.toLocaleString()} {currency}
          </div>
          <div className="text-[11px] text-blue-100 mt-0.5 tabular-nums">
            {metrics.totalUnits} {lang === 'ar' ? 'وحدة' : 'units'}
          </div>
        </div>
      </div>

      {/* Visual Summary: Expiry Donut + Category Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-4">
            {t.dashboard.expiryOverview}
          </h2>
          <div className="flex flex-wrap items-center gap-6">
            <div className="relative w-28 h-28 shrink-0">
              <svg viewBox="0 0 112 112" className="w-28 h-28 -rotate-90">
                <circle
                  cx="56"
                  cy="56"
                  r="44"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="14"
                  className="text-slate-100 dark:text-slate-800"
                />
                {metrics.validProducts > 0 && (
                  <circle
                    cx="56"
                    cy="56"
                    r="44"
                    fill="none"
                    stroke="#16A34A"
                    strokeWidth="14"
                    strokeDasharray={`${validDash} ${circumference}`}
                    strokeDashoffset={0}
                  />
                )}
                {metrics.expiringSoonProducts > 0 && (
                  <circle
                    cx="56"
                    cy="56"
                    r="44"
                    fill="none"
                    stroke="#EA580C"
                    strokeWidth="14"
                    strokeDasharray={`${soonDash} ${circumference}`}
                    strokeDashoffset={-validDash}
                  />
                )}
                {metrics.expiredProducts > 0 && (
                  <circle
                    cx="56"
                    cy="56"
                    r="44"
                    fill="none"
                    stroke="#DC2626"
                    strokeWidth="14"
                    strokeDasharray={`${expiredDash} ${circumference}`}
                    strokeDashoffset={-(validDash + soonDash)}
                  />
                )}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-lg font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
                  {metrics.totalProducts}
                </span>
                <span className="text-[10px] text-slate-500">{lang === 'ar' ? 'منتج' : 'items'}</span>
              </div>
            </div>

            <div className="flex-1 min-w-[180px] space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-300">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  {t.dashboard.validProducts}
                </span>
                <span className="font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  {metrics.validProducts} ({validPct}%)
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-300">
                  <Clock className="w-3.5 h-3.5 text-orange-600" />
                  {t.dashboard.expiringSoon}
                </span>
                <span className="font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  {metrics.expiringSoonProducts} ({soonPct}%)
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-300">
                  <AlertTriangle className="w-3.5 h-3.5 text-red-600" />
                  {t.dashboard.expired}
                </span>
                <span className="font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  {metrics.expiredProducts} ({expiredPct}%)
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {t.dashboard.categoryDist}
            </h2>
            <button
              type="button"
              onClick={onGoToProducts}
              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
            >
              {t.dashboard.viewAll}
            </button>
          </div>
          <div className="space-y-3">
            {categorySummary.slice(0, 4).map((cat) => {
              const pct = Math.round((cat.totalUnits / maxCategoryUnits) * 100);
              return (
                <div key={cat.id} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700 dark:text-slate-300 truncate">
                      {lang === 'ar' ? cat.nameAr : cat.nameEn}
                    </span>
                    <span className="tabular-nums text-slate-500 dark:text-slate-400 font-medium">
                      {cat.totalUnits} {lang === 'ar' ? 'وحدة' : 'units'} · {cat.productCount}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{ width: `${cat.totalUnits > 0 ? Math.max(4, pct) : 0}%`, backgroundColor: cat.color || '#2563EB' }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Quick Search & Filter Bar */}
      <div className="space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-1 max-w-md">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t.dashboard.quickSearch}
                className="w-full min-h-[44px] ps-10 pe-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 focus:outline-2 focus:outline-blue-600"
              />
            </div>
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              aria-label={t.products.scanBarcode}
              className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-blue-500 inline-flex items-center justify-center shrink-0"
            >
              <ScanBarcode className="w-4 h-4 text-blue-600" />
            </button>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto no-scrollbar">
            {(['all', 'valid', 'expiring_soon', 'expired', 'low_stock'] as FilterKey[]).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  filter === key
                    ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {t.filters[key]}
              </button>
            ))}
          </div>
        </div>

        {/* Product List Grid */}
        {data.products.length === 0 ? (
          <div className="p-10 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center space-y-3">
            <Package className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-600" />
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">{t.products.emptyTitle}</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">{t.products.emptyDesc}</p>
            <button
              type="button"
              onClick={onAddProduct}
              className="min-h-[42px] px-5 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>{t.dashboard.addProduct}</span>
            </button>
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="p-10 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center space-y-3">
            <Package className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-600" />
            <p className="text-sm text-slate-600 dark:text-slate-400">{t.dashboard.noResults}</p>
            <button
              type="button"
              onClick={() => {
                setFilter('all');
                setSearch('');
              }}
              className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold"
            >
              {t.dashboard.resetFilters}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {filteredProducts.map((product: Product) => (
              <button
                key={product.id}
                type="button"
                onClick={() => onSelectProduct(product.id)}
                className="text-start p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-500 dark:hover:border-blue-500 transition-colors flex items-start gap-3.5"
              >
                <ProductImage
                  src={product.imageUrl}
                  alt={product.name}
                  className="w-16 h-16 rounded-xl"
                  accentColor={product.categoryColor}
                />
                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                      {lang === 'ar' ? product.name : product.nameEn || product.name}
                    </h3>
                    <span className="text-xs font-extrabold text-slate-900 dark:text-slate-100 tabular-nums shrink-0">
                      {product.totalQuantity} {product.unit}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                    {(product.categoryNameAr || product.categoryNameEn) && (
                      <>
                        <span>{lang === 'ar' ? product.categoryNameAr : product.categoryNameEn}</span>
                        <span aria-hidden="true">·</span>
                      </>
                    )}
                    <span className="tabular-nums">
                      {product.nearestExpiryDate || '—'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{t.dashboard.batchesCount.replace('{count}', String(product.batchCount))}</span>
                  </div>

                  <StatusLabel
                    status={product.expiryStatus}
                    daysLeft={product.nearestDaysLeft}
                    isLowStock={product.isLowStock}
                    lang={lang}
                  />
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      <BarcodeScannerModal
        open={scannerOpen}
        lang={lang}
        onDetected={(code) => setSearch(code)}
        onClose={() => setScannerOpen(false)}
      />
    </div>
  );
};
