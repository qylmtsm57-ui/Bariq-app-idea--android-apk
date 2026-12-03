import React from 'react';
import { AlertTriangle, CheckCircle2, Clock, PackageMinus, XCircle } from 'lucide-react';
import { getDict } from '../i18n';
import { ExpiryStatus, Language } from '../types';

interface StatusLabelProps {
  status: ExpiryStatus;
  daysLeft: number | null;
  isLowStock?: boolean;
  lang: Language;
}

export const StatusLabel: React.FC<StatusLabelProps> = ({ status, daysLeft, isLowStock, lang }) => {
  const t = getDict(lang);

  let text = '';
  if (status === 'expired' && daysLeft !== null && daysLeft < 0) {
    text = t.dashboard.expiredAgo.replace('{days}', String(Math.abs(daysLeft)));
  } else if (daysLeft === 0) {
    text = t.dashboard.expiresToday;
  } else if (daysLeft !== null && daysLeft > 0) {
    text = t.dashboard.daysRemaining.replace('{days}', String(daysLeft));
  }

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold tabular-nums">
      {status === 'valid' && (
        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>{t.filters.valid}</span>
          {text && (
            <>
              <span className="text-slate-400 dark:text-slate-500">·</span>
              <span>{text}</span>
            </>
          )}
        </span>
      )}
      {status === 'expiring_soon' && (
        <span className="inline-flex items-center gap-1 text-orange-600 dark:text-orange-400">
          <Clock className="w-3.5 h-3.5 shrink-0" />
          <span>{t.filters.expiring_soon}</span>
          {text && (
            <>
              <span className="text-slate-400 dark:text-slate-500">·</span>
              <span>{text}</span>
            </>
          )}
        </span>
      )}
      {status === 'expired' && (
        <span className="inline-flex items-center gap-1 text-red-600 dark:text-red-400">
          <XCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{t.filters.expired}</span>
          {text && (
            <>
              <span className="text-slate-400 dark:text-slate-500">·</span>
              <span>{text}</span>
            </>
          )}
        </span>
      )}
      {isLowStock && (
        <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
          <PackageMinus className="w-3.5 h-3.5 shrink-0" />
          <span>{t.filters.low_stock}</span>
        </span>
      )}
    </div>
  );
};

export const LowStockIndicator: React.FC<{ lang: Language }> = ({ lang }) => {
  const t = getDict(lang);
  return (
    <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-400">
      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
      <span>{t.filters.low_stock}</span>
    </span>
  );
};
