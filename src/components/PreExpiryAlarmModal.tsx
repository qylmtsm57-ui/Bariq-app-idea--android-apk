import React from 'react';
import { AlarmClock, BellRing, Check, Clock, X } from 'lucide-react';
import { ProductImage } from './ProductImage';
import { StatusLabel } from './StatusLabel';
import { Language, Product } from '../types';

interface PreExpiryAlarmModalProps {
  open: boolean;
  lang: Language;
  leadDays: number;
  urgentProducts: Product[];
  onSelectProduct: (id: number) => void;
  onSnooze: () => void;
  onDismissToday: () => void;
}

export const PreExpiryAlarmModal: React.FC<PreExpiryAlarmModalProps> = ({
  open,
  lang,
  leadDays,
  urgentProducts,
  onSelectProduct,
  onSnooze,
  onDismissToday,
}) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-3xl bg-white dark:bg-slate-900 border border-orange-300 dark:border-orange-800 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 bg-orange-600 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <AlarmClock className="w-6 h-6 shrink-0" />
            <div>
              <h2 className="text-base font-extrabold">
                {lang === 'ar' ? 'منبه الصلاحيات المسبق' : 'Pre-Expiry Alarm'}
              </h2>
              <p className="text-xs text-orange-100">
                {lang === 'ar'
                  ? `منتجات تنتهي خلال ${leadDays} أيام أو أقل (${urgentProducts.length})`
                  : `Products expiring within ${leadDays} days or less (${urgentProducts.length})`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onSnooze}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-white/80 hover:bg-white/15"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-3 max-h-[55vh] overflow-y-auto">
          {urgentProducts.length === 0 ? (
            <div className="py-6 text-center text-sm text-slate-500">
              <BellRing className="w-8 h-8 mx-auto mb-2 text-emerald-600" />
              {lang === 'ar'
                ? 'لا توجد منتجات عاجلة ضمن مدة المنبه المحددة حالياً.'
                : 'No urgent products within the configured alarm window.'}
            </div>
          ) : (
            urgentProducts.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  onSnooze();
                  onSelectProduct(p.id);
                }}
                className="w-full text-start p-3 rounded-2xl border border-slate-200 dark:border-slate-800 hover:border-orange-500 transition-colors flex items-center gap-3"
              >
                <ProductImage src={p.imageUrl} alt={p.name} className="w-12 h-12 rounded-xl" />
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                      {p.name}
                    </span>
                    <span className="text-xs font-extrabold text-slate-900 dark:text-slate-100 tabular-nums shrink-0">
                      {p.totalQuantity} {p.unit}
                    </span>
                  </div>
                  <StatusLabel status={p.expiryStatus} daysLeft={p.nearestDaysLeft} isLowStock={p.isLowStock} lang={lang} />
                </div>
              </button>
            ))
          )}
        </div>

        <div className="px-5 py-4 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={onSnooze}
            className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5"
          >
            <Clock className="w-4 h-4 text-orange-600" />
            <span>{lang === 'ar' ? 'تأجيل 15 دقيقة' : 'Snooze 15m'}</span>
          </button>
          <button
            type="button"
            onClick={onDismissToday}
            className="min-h-[42px] px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Check className="w-4 h-4" />
            <span>{lang === 'ar' ? 'تم الاطلاع لليوم' : 'Acknowledge Today'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
