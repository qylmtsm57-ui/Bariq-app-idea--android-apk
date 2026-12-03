import React, { useEffect, useState } from 'react';
import { Check, Delete, X } from 'lucide-react';
import { Language } from '../types';
import { playTapTick } from '../utils/sound';

interface NumericKeypadModalProps {
  open: boolean;
  initialValue: number;
  title: string;
  lang: Language;
  onConfirm: (val: number) => void;
  onClose: () => void;
}

export const NumericKeypadModal: React.FC<NumericKeypadModalProps> = ({
  open,
  initialValue,
  title,
  lang,
  onConfirm,
  onClose,
}) => {
  const [digits, setDigits] = useState(String(Math.max(0, Math.floor(initialValue || 0))));

  useEffect(() => {
    if (open) {
      setDigits(String(Math.max(0, Math.floor(initialValue || 0))));
    }
  }, [open, initialValue]);

  if (!open) return null;

  const pressDigit = (d: string) => {
    playTapTick();
    setDigits((prev) => {
      if (prev === '0') return d;
      if (prev.length >= 6) return prev;
      return prev + d;
    });
  };

  const addQuick = (amt: number) => {
    playTapTick();
    setDigits((prev) => String((parseInt(prev, 10) || 0) + amt));
  };

  const backspace = () => {
    playTapTick();
    setDigits((prev) => (prev.length <= 1 ? '0' : prev.slice(0, -1)));
  };

  const clear = () => {
    playTapTick();
    setDigits('0');
  };

  const confirm = () => {
    onConfirm(Math.max(0, parseInt(digits, 10) || 0));
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full sm:max-w-xs rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-5">
        <div className="flex items-center justify-between mb-3">
          <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">{title}</h4>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mb-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-center">
          <div className="text-3xl font-bold text-slate-900 dark:text-slate-100 tabular-nums font-mono-code">
            {digits}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 mb-3">
          {[5, 10, 24].map((inc) => (
            <button
              key={inc}
              type="button"
              onClick={() => addQuick(inc)}
              className="py-2 rounded-lg text-xs font-semibold bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/60 tabular-nums"
            >
              +{inc}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-3 gap-2 mb-4" dir="ltr">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => pressDigit(d)}
              className="h-12 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-lg font-bold text-slate-900 dark:text-slate-100 active:scale-95 transition-transform tabular-nums"
            >
              {d}
            </button>
          ))}
          <button
            type="button"
            onClick={clear}
            className="h-12 rounded-xl bg-orange-50 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300 text-xs font-bold hover:bg-orange-100 dark:hover:bg-orange-900/60"
          >
            C
          </button>
          <button
            type="button"
            onClick={() => pressDigit('0')}
            className="h-12 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums"
          >
            0
          </button>
          <button
            type="button"
            onClick={backspace}
            className="h-12 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-300"
          >
            <Delete className="w-5 h-5" />
          </button>
        </div>

        <button
          type="button"
          onClick={confirm}
          className="w-full h-12 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors"
        >
          <Check className="w-4 h-4" />
          <span>{lang === 'ar' ? 'تأكيد الكمية' : 'Confirm Quantity'}</span>
        </button>
      </div>
    </div>
  );
};
