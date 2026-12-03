import React, { useState } from 'react';
import { Delete, Fingerprint, Lock, ShieldCheck } from 'lucide-react';
import { getDict } from '../i18n';
import { AuthStatus, Language } from '../types';
import { api } from '../utils/api';
import { verifyPlatformBiometric } from '../utils/biometric';
import { playTapTick } from '../utils/sound';

interface PinLockScreenProps {
  lang: Language;
  authStatus: AuthStatus;
  onUnlock: () => void;
}

export const PinLockScreen: React.FC<PinLockScreenProps> = ({ lang, authStatus, onUnlock }) => {
  const t = getDict(lang);
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [verifying, setVerifying] = useState(false);

  const hasPin = authStatus.pinEnabled;
  const hasBiometric = authStatus.biometricEnabled && Boolean(authStatus.biometricCredentialId);
  const maxLen = authStatus.pinLength === 6 ? 6 : 4;

  const submitPin = async (candidate: string) => {
    setVerifying(true);
    setError('');
    try {
      const res = await api.verifyPin(candidate);
      if (res.valid) {
        onUnlock();
      } else {
        setError(t.security.wrongPin);
        setPin('');
      }
    } catch {
      setError(t.security.wrongPin);
      setPin('');
    } finally {
      setVerifying(false);
    }
  };

  const handleDigit = (d: string) => {
    if (verifying || pin.length >= maxLen) return;
    playTapTick();
    const next = pin + d;
    setPin(next);
    setError('');
    if (next.length === maxLen) {
      submitPin(next);
    }
  };

  const handleBackspace = () => {
    if (verifying) return;
    playTapTick();
    setPin((p) => p.slice(0, -1));
  };

  const handleBiometric = async () => {
    if (!authStatus.biometricCredentialId || verifying) return;
    setVerifying(true);
    setError('');
    try {
      const ok = await verifyPlatformBiometric(authStatus.biometricCredentialId);
      if (ok) {
        onUnlock();
      } else {
        setError(
          hasPin
            ? lang === 'ar'
              ? 'تعذر التحقق بالبصمة، استخدم رمز PIN أو أعد المحاولة'
              : 'Biometric check failed, use PIN or retry'
            : lang === 'ar'
            ? 'تعذر التحقق بالبصمة، تأكد من قفل الشاشة وأعد المحاولة'
            : 'Biometric verification failed, please try again'
        );
      }
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl p-6 text-center">
        <div className="w-14 h-14 mx-auto mb-4 rounded-2xl bg-blue-600/10 dark:bg-blue-500/15 flex items-center justify-center text-blue-600 dark:text-blue-400">
          {hasBiometric && !hasPin ? <Fingerprint className="w-8 h-8" /> : <Lock className="w-7 h-7" />}
        </div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 mb-1">{t.security.lockTitle}</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mb-6">
          {hasPin
            ? t.security.lockSubtitle
            : lang === 'ar'
            ? 'تحقق ببصمة الجهاز للمتابعة'
            : 'Verify with device biometrics to continue'}
        </p>

        {error && (
          <p className="text-xs font-semibold text-red-600 dark:text-red-400 mb-4">{error}</p>
        )}

        {hasPin && (
          <>
            <div className="flex items-center justify-center gap-3 mb-5" dir="ltr">
              {Array.from({ length: maxLen }).map((_, i) => (
                <div
                  key={i}
                  className={`w-4 h-4 rounded-full border-2 transition-colors ${
                    i < pin.length
                      ? 'bg-orange-600 border-orange-600'
                      : 'border-slate-300 dark:border-slate-600 bg-transparent'
                  }`}
                />
              ))}
            </div>

            <div className="grid grid-cols-3 gap-3 max-w-[260px] mx-auto mb-4" dir="ltr">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => handleDigit(d)}
                  className="h-14 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-lg font-bold text-slate-900 dark:text-slate-100 active:scale-95 transition-transform tabular-nums"
                >
                  {d}
                </button>
              ))}
              <div className="flex items-center justify-center">
                {hasBiometric ? (
                  <button
                    type="button"
                    onClick={handleBiometric}
                    disabled={verifying}
                    title={t.security.unlockBiometric}
                    className="w-full h-14 rounded-2xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center hover:bg-blue-100 dark:hover:bg-blue-900/50 disabled:opacity-60"
                  >
                    <Fingerprint className="w-6 h-6" />
                  </button>
                ) : (
                  <div className="w-full h-14 flex items-center justify-center text-slate-300 dark:text-slate-700">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => handleDigit('0')}
                className="h-14 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-lg font-bold text-slate-900 dark:text-slate-100 active:scale-95 transition-transform tabular-nums"
              >
                0
              </button>
              <button
                type="button"
                onClick={handleBackspace}
                className="h-14 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-300"
              >
                <Delete className="w-5 h-5" />
              </button>
            </div>
          </>
        )}

        {hasBiometric && (
          <button
            type="button"
            onClick={handleBiometric}
            disabled={verifying}
            className="w-full max-w-[260px] mx-auto min-h-[46px] rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors"
          >
            <Fingerprint className="w-4 h-4" />
            <span>{verifying ? t.common.loading : t.security.unlockBiometric}</span>
          </button>
        )}
      </div>
    </div>
  );
};
