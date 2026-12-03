import React, { useEffect, useState } from 'react';
import { FileSpreadsheet, Printer, TrendingDown } from 'lucide-react';
import * as XLSX from 'xlsx';
import { StatusLabel } from '../components/StatusLabel';
import { getDict } from '../i18n';
import { Language, Product } from '../types';
import { api } from '../utils/api';

interface ReportsPageProps {
  lang: Language;
  currency: string;
  onSelectProduct: (id: number) => void;
}

type ReportTab = 'validity' | 'expired' | 'expiring' | 'movements' | 'losses';

export const ReportsPage: React.FC<ReportsPageProps> = ({ lang, currency, onSelectProduct }) => {
  const t = getDict(lang);
  const [report, setReport] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<ReportTab>('validity');

  useEffect(() => {
    setLoading(true);
    api
      .getReports()
      .then((res) => setReport(res))
      .catch(() => setReport(null))
      .finally(() => setLoading(false));
  }, []);

  const exportExcel = () => {
    if (!report) return;
    const wb = XLSX.utils.book_new();

    const allProducts = [
      ...report.expiryReport.valid,
      ...report.expiryReport.expiringSoon,
      ...report.expiryReport.expired,
    ].map((p: Product) => ({
      SKU: p.sku,
      Name_AR: p.name,
      Name_EN: p.nameEn,
      Quantity: p.totalQuantity,
      Unit: p.unit,
      PurchasePrice: p.purchasePrice,
      SellingPrice: p.sellingPrice,
      NearestExpiry: p.nearestExpiryDate || '',
      Status: p.expiryStatus,
      LowStock: p.isLowStock ? 'Yes' : 'No',
    }));

    const ws1 = XLSX.utils.json_to_sheet(allProducts);
    XLSX.utils.book_append_sheet(wb, ws1, 'Products_Validity');

    const lossesRows = (report.losses.expiredBatches || []).map((b: any) => ({
      Product: b.productName,
      Batch: b.batchNumber,
      Quantity: b.quantity,
      ExpiryDate: b.expiryDate,
      LossCost: b.quantity * b.purchasePrice,
      LossRetail: b.quantity * b.sellingPrice,
    }));
    const ws2 = XLSX.utils.json_to_sheet(lossesRows);
    XLSX.utils.book_append_sheet(wb, ws2, 'Expiry_Losses');

    const movRows = (report.recentMovements || []).map((m: any) => ({
      Date: m.createdAt.slice(0, 10),
      Product: m.productName,
      Type: m.type,
      Quantity: m.quantity,
      Batch: m.batchNumber || '',
      Notes: m.notes || '',
    }));
    const ws3 = XLSX.utils.json_to_sheet(movRows);
    XLSX.utils.book_append_sheet(wb, ws3, 'Inventory_Movements');

    XLSX.writeFile(wb, `FreshStock_Report_${new Date().toLocaleDateString('en-CA')}.xlsx`);
  };

  const exportPdf = () => {
    window.print();
  };

  if (loading) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-12 rounded-xl bg-slate-200 dark:bg-slate-800" />
        <div className="h-64 rounded-2xl bg-slate-200 dark:bg-slate-800" />
      </div>
    );
  }

  if (!report) {
    return (
      <div className="p-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-sm text-slate-500">
        {lang === 'ar' ? 'تعذر تحميل بيانات التقارير حالياً.' : 'Unable to load reports at the moment.'}
      </div>
    );
  }

  const maxConsumedQty = Math.max(1, ...(report.topConsumed || []).map((c: any) => c.consumedQty));

  const renderProductTable = (list: Product[]) => (
    <div className="overflow-x-auto">
      <table className="w-full text-sm text-start">
        <thead>
          <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
            <th className="py-3 px-3 text-start font-semibold">{lang === 'ar' ? 'المنتج' : 'Product'}</th>
            <th className="py-3 px-3 text-start font-semibold">{t.products.sku}</th>
            <th className="py-3 px-3 text-start font-semibold">{t.products.quantity}</th>
            <th className="py-3 px-3 text-start font-semibold">{t.products.expiryDate}</th>
            <th className="py-3 px-3 text-start font-semibold">{lang === 'ar' ? 'الحالة' : 'Status'}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
          {list.length === 0 ? (
            <tr>
              <td colSpan={5} className="py-8 text-center text-xs text-slate-500">
                {lang === 'ar' ? 'لا توجد عناصر في هذا التقرير' : 'No items in this report'}
              </td>
            </tr>
          ) : (
            list.map((p) => (
              <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                <td className="py-3 px-3 font-semibold text-slate-900 dark:text-slate-100">
                  <button type="button" onClick={() => onSelectProduct(p.id)} className="hover:text-blue-600 text-start">
                    {lang === 'ar' ? p.name : p.nameEn || p.name}
                  </button>
                </td>
                <td className="py-3 px-3 font-mono-code text-xs text-slate-500">{p.sku}</td>
                <td className="py-3 px-3 tabular-nums font-bold">
                  {p.totalQuantity} {p.unit}
                </td>
                <td className="py-3 px-3 tabular-nums text-xs">{p.nearestExpiryDate || '—'}</td>
                <td className="py-3 px-3">
                  <StatusLabel status={p.expiryStatus} daysLeft={p.nearestDaysLeft} isLowStock={p.isLowStock} lang={lang} />
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className="space-y-6 print-container">
      <div className="hidden print:flex items-center justify-between pb-3 border-b border-slate-300">
        <div>
          <div className="text-lg font-extrabold text-slate-900">FreshStock – Goods Expiry Manager</div>
          <div className="text-xs text-slate-600">{t.reports.tabs[activeTab]}</div>
        </div>
        <div className="text-xs text-slate-600 tabular-nums">{new Date().toLocaleDateString('en-CA')}</div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">{t.reports.title}</h1>
        </div>
        <div className="flex items-center gap-2 no-print">
          <button
            type="button"
            onClick={exportExcel}
            className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>{t.reports.exportExcel}</span>
          </button>
          <button
            type="button"
            onClick={exportPdf}
            className="min-h-[42px] px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Printer className="w-4 h-4" />
            <span>{t.reports.exportPdf}</span>
          </button>
        </div>
      </div>

      {/* Interactive Analytics Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">{t.reports.chartValidity}</h2>
          <div className="grid grid-cols-3 gap-3 items-end h-36 pt-4">
            {[
              {
                label: t.filters.valid,
                val: report.expiryReport.valid.length,
                color: 'bg-emerald-600',
              },
              {
                label: t.filters.expiring_soon,
                val: report.expiryReport.expiringSoon.length,
                color: 'bg-orange-500',
              },
              {
                label: t.filters.expired,
                val: report.expiryReport.expired.length,
                color: 'bg-red-600',
              },
            ].map((bar) => {
              const maxVal = Math.max(
                1,
                report.expiryReport.valid.length,
                report.expiryReport.expiringSoon.length,
                report.expiryReport.expired.length
              );
              const pct = Math.max(12, Math.round((bar.val / maxVal) * 100));
              return (
                <div key={bar.label} className="flex flex-col items-center gap-2 h-full justify-end">
                  <span className="text-sm font-extrabold tabular-nums text-slate-900 dark:text-slate-100">
                    {bar.val}
                  </span>
                  <div className="w-full max-w-[60px] flex-1 flex items-end bg-slate-100 dark:bg-slate-800 rounded-xl overflow-hidden">
                    <div className={`w-full ${bar.color} rounded-t-xl transition-all`} style={{ height: `${pct}%` }} />
                  </div>
                  <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 text-center">
                    {bar.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">{t.reports.chartTopConsumed}</h2>
          <div className="space-y-3">
            {(report.topConsumed || []).length === 0 ? (
              <p className="text-xs text-slate-500">—</p>
            ) : (
              report.topConsumed.slice(0, 4).map((item: any) => {
                const pct = Math.round((item.consumedQty / maxConsumedQty) * 100);
                return (
                  <div key={item.id} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-700 dark:text-slate-300 truncate">
                        {lang === 'ar' ? item.name : item.nameEn || item.name}
                      </span>
                      <span className="font-bold text-blue-600 dark:text-blue-400 tabular-nums">
                        {item.consumedQty} {item.unit}
                      </span>
                    </div>
                    <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div className="h-full rounded-full bg-blue-600" style={{ width: `${Math.max(6, pct)}%` }} />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Report Tabs */}
      <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto no-scrollbar no-print">
        {(['validity', 'expired', 'expiring', 'movements', 'losses'] as ReportTab[]).map((tabKey) => (
          <button
            key={tabKey}
            type="button"
            onClick={() => setActiveTab(tabKey)}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap ${
              activeTab === tabKey
                ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {t.reports.tabs[tabKey]}
          </button>
        ))}
      </div>

      {/* Active Report Content */}
      <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        {activeTab === 'validity' &&
          renderProductTable([
            ...report.expiryReport.expired,
            ...report.expiryReport.expiringSoon,
            ...report.expiryReport.valid,
          ])}
        {activeTab === 'expired' && renderProductTable(report.expiryReport.expired)}
        {activeTab === 'expiring' && renderProductTable(report.expiryReport.expiringSoon)}

        {activeTab === 'movements' && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-start">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                  <th className="py-3 px-3 text-start font-semibold">{lang === 'ar' ? 'التاريخ' : 'Date'}</th>
                  <th className="py-3 px-3 text-start font-semibold">{lang === 'ar' ? 'المنتج' : 'Product'}</th>
                  <th className="py-3 px-3 text-start font-semibold">{t.inventory.movementType}</th>
                  <th className="py-3 px-3 text-start font-semibold">{t.products.quantity}</th>
                  <th className="py-3 px-3 text-start font-semibold">{t.inventory.notes}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {report.recentMovements.map((m: any) => (
                  <tr key={m.id}>
                    <td className="py-2.5 px-3 text-xs tabular-nums text-slate-500">{m.createdAt.slice(0, 10)}</td>
                    <td className="py-2.5 px-3 font-semibold">{lang === 'ar' ? m.productName : m.productNameEn || m.productName}</td>
                    <td className="py-2.5 px-3 text-xs">{t.inventory[m.type as keyof typeof t.inventory]}</td>
                    <td className="py-2.5 px-3 tabular-nums font-bold">
                      {m.quantity} {m.unit}
                    </td>
                    <td className="py-2.5 px-3 text-xs text-slate-500">{m.notes || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {activeTab === 'losses' && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900">
                <div className="flex items-center justify-between text-xs font-semibold text-red-700 dark:text-red-300 mb-1">
                  <span>{t.reports.totalLossCost}</span>
                  <TrendingDown className="w-4 h-4" />
                </div>
                <div className="text-2xl font-extrabold text-red-700 dark:text-red-300 tabular-nums">
                  {report.losses.totalLossCost.toLocaleString()} {currency}
                </div>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                <div className="text-xs font-semibold text-slate-500 mb-1">{t.reports.activeExpiredLoss}</div>
                <div className="text-xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
                  {report.losses.activeExpiredLossCost.toLocaleString()} {currency}
                </div>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                <div className="text-xs font-semibold text-slate-500 mb-1">{t.reports.retailLoss}</div>
                <div className="text-xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
                  {report.losses.activeExpiredLossRetail.toLocaleString()} {currency}
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm text-start">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                    <th className="py-3 px-3 text-start font-semibold">{lang === 'ar' ? 'المنتج' : 'Product'}</th>
                    <th className="py-3 px-3 text-start font-semibold">{t.products.batchNumber}</th>
                    <th className="py-3 px-3 text-start font-semibold">{t.products.quantity}</th>
                    <th className="py-3 px-3 text-start font-semibold">{t.products.expiryDate}</th>
                    <th className="py-3 px-3 text-start font-semibold">{lang === 'ar' ? 'قيمة الخسارة' : 'Cost Loss'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {report.losses.expiredBatches.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-xs text-slate-500">
                        {lang === 'ar' ? 'لا توجد دفعات منتهية الصلاحية حالياً' : 'No expired batches currently in stock'}
                      </td>
                    </tr>
                  ) : (
                    report.losses.expiredBatches.map((b: any) => (
                      <tr key={b.id}>
                        <td className="py-2.5 px-3 font-semibold">{lang === 'ar' ? b.productName : b.productNameEn || b.productName}</td>
                        <td className="py-2.5 px-3 font-mono-code text-xs">{b.batchNumber}</td>
                        <td className="py-2.5 px-3 tabular-nums">
                          {b.quantity} {b.unit}
                        </td>
                        <td className="py-2.5 px-3 tabular-nums text-xs text-red-600">{b.expiryDate}</td>
                        <td className="py-2.5 px-3 tabular-nums font-bold text-red-600">
                          {(b.quantity * b.purchasePrice).toFixed(2)} {currency}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
