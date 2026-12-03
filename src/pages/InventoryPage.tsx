import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Calculator,
  PackageMinus,
  Plus,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { NumericKeypadModal } from '../components/NumericKeypadModal';
import { ProductImage } from '../components/ProductImage';
import { getDict } from '../i18n';
import { InventoryTransaction, Language, Product, TransactionType } from '../types';
import { api } from '../utils/api';

interface InventoryPageProps {
  products: Product[];
  lang: Language;
  currency: string;
  onRefresh: () => void;
  onSelectProduct: (id: number) => void;
  onToast: (msg: string) => void;
}

export const InventoryPage: React.FC<InventoryPageProps> = ({
  products,
  lang,
  currency,
  onRefresh,
  onSelectProduct,
  onToast,
}) => {
  const t = getDict(lang);
  const [allTransactions, setAllTransactions] = useState<InventoryTransaction[]>([]);
  const [filterType, setFilterType] = useState<string>('all');
  const [loadingTx, setLoadingTx] = useState(true);

  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [selectedBatchId, setSelectedBatchId] = useState<string>('');
  const [txType, setTxType] = useState<TransactionType>('sale');
  const [quantity, setQuantity] = useState(1);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [keypadOpen, setKeypadOpen] = useState(false);

  const loadTransactions = async () => {
    setLoadingTx(true);
    try {
      const rows = await api.getTransactions();
      setAllTransactions(rows);
    } catch (err: any) {
      onToast(err.message);
    } finally {
      setLoadingTx(false);
    }
  };

  useEffect(() => {
    loadTransactions();
  }, [products.length]);

  useEffect(() => {
    if (products.length === 0) {
      if (selectedProductId) setSelectedProductId('');
      if (selectedBatchId) setSelectedBatchId('');
      return;
    }
    if (!products.some((p) => String(p.id) === selectedProductId)) {
      setSelectedProductId(String(products[0].id));
      setSelectedBatchId('');
    }
  }, [products, selectedProductId, selectedBatchId]);

  const transactions = useMemo(() => {
    if (filterType === 'all') return allTransactions;
    return allTransactions.filter((tx) => tx.type === filterType);
  }, [allTransactions, filterType]);

  const activeProduct = useMemo(
    () => products.find((p) => String(p.id) === selectedProductId) || null,
    [products, selectedProductId]
  );

  const valuations = useMemo(() => {
    let cost = 0;
    let retail = 0;
    for (const p of products) {
      cost += p.totalQuantity * p.purchasePrice;
      retail += p.totalQuantity * p.sellingPrice;
    }
    return {
      cost: Number(cost.toFixed(2)),
      retail: Number(retail.toFixed(2)),
      profit: Number((retail - cost).toFixed(2)),
    };
  }, [products]);

  const lowStockList = useMemo(() => products.filter((p) => p.isLowStock), [products]);

  const topConsumed = useMemo(() => {
    const map = new Map<number, { name: string; qty: number; unit: string }>();
    for (const tx of allTransactions) {
      if (tx.type === 'sale' || tx.type === 'consume') {
        const cur = map.get(tx.productId) || {
          name: (lang === 'ar' ? tx.productName : tx.productNameEn || tx.productName) || '',
          qty: 0,
          unit: tx.productUnit || '',
        };
        cur.qty += tx.quantity;
        map.set(tx.productId, cur);
      }
    }
    return Array.from(map.entries())
      .map(([id, v]) => ({ id, ...v }))
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 5);
  }, [allTransactions, lang]);

  const handleRecordMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProductId || quantity <= 0) return;
    setSubmitting(true);
    try {
      await api.createTransaction({
        productId: Number(selectedProductId),
        batchId: selectedBatchId ? Number(selectedBatchId) : null,
        type: txType,
        quantity,
        notes,
      });
      setNotes('');
      setQuantity(1);
      onToast(t.inventory.movementSuccess);
      await loadTransactions();
      onRefresh();
    } catch (err: any) {
      onToast(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const quickRestock = async (product: Product) => {
    try {
      await api.createTransaction({
        productId: product.id,
        type: 'in',
        quantity: 10,
        notes: lang === 'ar' ? 'إعادة تعبئة سريعة للمخزون المنخفض' : 'Quick low-stock restock',
      });
      onToast(t.inventory.movementSuccess);
      await loadTransactions();
      onRefresh();
    } catch (err: any) {
      onToast(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">{t.inventory.title}</h1>
      </div>

      {/* Valuation Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 mb-1">
            <span>{t.inventory.totalCostValue}</span>
            <Wallet className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
            {valuations.cost.toLocaleString()} {currency}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 mb-1">
            <span>{t.inventory.totalRetailValue}</span>
            <TrendingUp className="w-4 h-4 text-orange-600" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
            {valuations.retail.toLocaleString()} {currency}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 mb-1">
            <span>{t.inventory.potentialProfit}</span>
            <ArrowUpRight className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
            {valuations.profit.toLocaleString()} {currency}
          </div>
        </div>
      </div>

      {/* Record Movement Form + Low Stock + Top Consumed */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <form
          onSubmit={handleRecordMovement}
          className="lg:col-span-2 p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4"
        >
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">{t.inventory.recordMovement}</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {t.inventory.selectProduct}
              </label>
              <select
                value={selectedProductId}
                onChange={(e) => {
                  setSelectedProductId(e.target.value);
                  setSelectedBatchId('');
                }}
                disabled={products.length === 0}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm disabled:opacity-60"
              >
                {products.length === 0 ? (
                  <option value="">{lang === 'ar' ? 'لا توجد منتجات مسجلة بعد' : 'No products registered yet'}</option>
                ) : (
                  products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {lang === 'ar' ? p.name : p.nameEn || p.name} ({p.totalQuantity} {p.unit})
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {t.inventory.selectBatch}
              </label>
              <select
                value={selectedBatchId}
                onChange={(e) => setSelectedBatchId(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              >
                <option value="">{t.inventory.autoFefo}</option>
                {activeProduct?.batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.batchNumber} · {b.expiryDate} ({b.quantity})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {t.inventory.movementType}
              </label>
              <select
                value={txType}
                onChange={(e) => setTxType(e.target.value as TransactionType)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              >
                <option value="sale">{t.inventory.sale}</option>
                <option value="consume">{t.inventory.consume}</option>
                <option value="in">{t.inventory.in}</option>
                <option value="damaged">{t.inventory.damaged}</option>
                <option value="expired_writeoff">{t.inventory.expired_writeoff}</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {t.inventory.qty}
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min="1"
                  required
                  value={quantity}
                  onChange={(e) => setQuantity(Math.max(1, Number(e.target.value) || 1))}
                  className="flex-1 min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-bold tabular-nums"
                />
                <button
                  type="button"
                  onClick={() => setKeypadOpen(true)}
                  className="min-h-[44px] px-3 rounded-xl bg-orange-50 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300"
                >
                  <Calculator className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              {t.inventory.notes}
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={lang === 'ar' ? 'سبب الحركة أو رقم الفاتورة...' : 'Reason or reference note...'}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={submitting || !selectedProductId}
            className="min-h-[44px] px-6 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-bold transition-colors"
          >
            {submitting ? t.common.loading : t.inventory.submitMovement}
          </button>
        </form>

        <div className="space-y-4">
          {/* Low stock alerts */}
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
              <PackageMinus className="w-4 h-4 text-amber-600" />
              <span>{t.inventory.lowStockSection} ({lowStockList.length})</span>
            </div>
            {lowStockList.length === 0 ? (
              <p className="text-xs text-slate-500">
                {lang === 'ar' ? 'جميع المنتجات فوق الحد الأدنى.' : 'All products are above minimum stock.'}
              </p>
            ) : (
              <div className="space-y-2">
                {lowStockList.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-2 py-2 border-b last:border-b-0 border-slate-100 dark:border-slate-800"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectProduct(p.id)}
                      className="text-start min-w-0 flex-1"
                    >
                      <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                        {lang === 'ar' ? p.name : p.nameEn || p.name}
                      </div>
                      <div className="text-[11px] text-amber-700 dark:text-amber-400 tabular-nums">
                        {p.totalQuantity} / {p.minStockThreshold} {p.unit}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => quickRestock(p)}
                      className="px-2.5 py-1.5 rounded-lg bg-orange-50 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300 text-xs font-bold inline-flex items-center gap-1 shrink-0"
                    >
                      <Plus className="w-3 h-3" />
                      <span>+10</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Top Consumed */}
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{t.inventory.topConsumed}</h3>
            {topConsumed.length === 0 ? (
              <p className="text-xs text-slate-500">—</p>
            ) : (
              <div className="space-y-2">
                {topConsumed.map((item) => (
                  <div key={item.id} className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700 dark:text-slate-300 truncate">{item.name}</span>
                    <span className="font-bold text-blue-600 dark:text-blue-400 tabular-nums shrink-0">
                      {item.qty} {item.unit}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Transaction Ledger */}
      <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">{t.inventory.ledger}</h2>
          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 overflow-x-auto no-scrollbar">
            {(['all', 'in', 'sale', 'consume', 'damaged', 'expired_writeoff'] as const).map((typeKey) => (
              <button
                key={typeKey}
                type="button"
                onClick={() => setFilterType(typeKey)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
                  filterType === typeKey
                    ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {typeKey === 'all' ? t.filters.all : t.inventory[typeKey]}
              </button>
            ))}
          </div>
        </div>

        {loadingTx ? (
          <div className="py-8 text-center text-xs text-slate-500">{t.common.loading}</div>
        ) : transactions.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500">—</div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {transactions.map((tx) => {
              const isInbound = tx.type === 'in';
              return (
                <div key={tx.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <ProductImage src={tx.productImage} alt={tx.productName || ''} className="w-11 h-11 rounded-xl" />
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onSelectProduct(tx.productId)}
                        className="text-sm font-bold text-slate-900 dark:text-slate-100 hover:text-blue-600 truncate block"
                      >
                        {lang === 'ar' ? tx.productName : tx.productNameEn || tx.productName}
                      </button>
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-semibold text-slate-700 dark:text-slate-300">
                          {t.inventory[tx.type]}
                        </span>
                        {tx.batchNumber && (
                          <>
                            <span>·</span>
                            <span className="font-mono-code">{tx.batchNumber}</span>
                          </>
                        )}
                        {tx.notes && (
                          <>
                            <span>·</span>
                            <span>{tx.notes}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="text-end shrink-0 tabular-nums">
                    <div
                      className={`inline-flex items-center gap-1 text-sm font-bold ${
                        isInbound ? 'text-emerald-600 dark:text-emerald-400' : 'text-orange-600 dark:text-orange-400'
                      }`}
                    >
                      {isInbound ? <ArrowDownLeft className="w-3.5 h-3.5" /> : <ArrowUpRight className="w-3.5 h-3.5" />}
                      <span>
                        {isInbound ? '+' : '-'}{tx.quantity} {tx.productUnit}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400">{tx.createdAt.slice(0, 10)}</div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <NumericKeypadModal
        open={keypadOpen}
        initialValue={quantity}
        title={t.inventory.qty}
        lang={lang}
        onConfirm={(val) => setQuantity(Math.max(1, val))}
        onClose={() => setKeypadOpen(false)}
      />
    </div>
  );
};
