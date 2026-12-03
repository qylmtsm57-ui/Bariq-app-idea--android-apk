import React, { useState } from 'react';
import { BellRing, Check, Copy, ExternalLink, Fingerprint, RefreshCw, Settings, Settings2, ShieldAlert, X } from 'lucide-react';
import { Language } from '../types';
import { isRunningInIframe } from '../utils/notifications';

export type GuideMode = 'notifications' | 'biometric';

interface PermissionGuideModalProps {
  open: boolean;
  mode: GuideMode;
  lang: Language;
  deniedOrBlocked?: boolean;
  onRetry: () => void;
  onOpenAppSettings?: () => void;
  onClose: () => void;
}

export const PermissionGuideModal: React.FC<PermissionGuideModalProps> = ({
  open,
  mode,
  lang,
  deniedOrBlocked = true,
  onRetry,
  onOpenAppSettings,
  onClose,
}) => {
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const inIframe = isRunningInIframe();
  const isNotif = mode === 'notifications';
  const appUrl = typeof window !== 'undefined' ? window.location.href : '';
  const appHost = typeof window !== 'undefined' ? window.location.host : '';

  const handleCopyUrl = async () => {
    if (!appUrl) return;
    try {
      await navigator.clipboard.writeText(appUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard might be restricted in some frames
    }
  };

  const title = isNotif
    ? lang === 'ar'
      ? 'تفعيل أذونات الإشعارات في إعدادات الصفحة'
      : 'Enable Notifications in Page Settings'
    : lang === 'ar'
    ? 'تفعيل مصادقة البصمة من الجهاز والمتصفح'
    : 'Enable Biometric Authentication';

  const subtitle = inIframe
    ? lang === 'ar'
      ? 'التطبيق يعمل الآن داخل نافذة معاينة مدمجة؛ افتح التطبيق في صفحة مستقلة أولاً حتى يظهر باسمه ضمن إعدادات الصفحة في المتصفح وتتمكن من تحديده وتفعيله.'
      : 'This app is running inside an embedded preview frame. Open it in a standalone tab first so you can select it directly in browser Page/Site Settings.'
    : isNotif
    ? lang === 'ar'
      ? 'يمنع المتصفح الصفحات من فتح إعدادات النظام تلقائياً؛ افتح إعدادات الصفحة، حدّد التطبيق بالرابط أدناه، ثم فعّل الإشعارات:'
      : 'Browsers block sites from opening system settings directly. Open Page/Site Settings, select this app host below, and allow notifications:'
    : lang === 'ar'
    ? 'افتح إعدادات الصفحة في المتصفح، حدّد التطبيق، وتأكد من السماح بالبصمة ومفاتيح المرور بجانب تفعيل قفل الشاشة على جهازك:'
    : 'Open browser Page/Site Settings, select this app, allow Passkeys/Biometrics, and ensure screen lock is active on your device:';

  const stepsAr = isNotif
    ? [
        'اضغط على أيقونة القفل أو الضبط (🔒 / ⚙️) بجانب شريط العنوان أعلى الصفحة، ثم اختر "إعدادات الصفحة / الموقع" (Site settings).',
        `حدّد موقع التطبيق (${appHost || 'FreshStock'}) من القائمة إذا فُتحت إعدادات كل المواقع في المتصفح.`,
        'ابحث عن خيار "الإشعارات" (Notifications) أو "الأذونات" وغيّره من حظر إلى "سماح" (Allow).',
        'ارجع هنا واضغط "إعادة فحص وتفعيل الآن" أو انتقل إلى إعدادات التطبيق لتشغيل التنبيهات.',
      ]
    : [
        'تأكد من تفعيل بصمة الإصبع أو الوجه (Touch ID / Face ID / Windows Hello) في إعدادات الجهاز.',
        'افتح التطبيق في نافذة متصفح مستقلة (HTTPS) خارج إطار المعاينة.',
        `من أيقونة القفل بجانب العنوان ← إعدادات الصفحة، حدّد (${appHost || 'FreshStock'}) واسمح باستخدام مفاتيح المرور والأمان.`,
        'اضغط على "إعادة فحص وتفعيل الآن" لإتمام تسجيل البصمة.',
      ];

  const stepsEn = isNotif
    ? [
        'Click the lock or tune icon next to the browser address bar and choose Site / Page Settings.',
        `Select this app (${appHost || 'FreshStock'}) from the site list if viewing all browser site settings.`,
        'Locate Notifications under Permissions and switch it from Block to Allow.',
        'Return here and click "Re-check & Activate Now" or go to App Settings.',
      ]
    : [
        'Ensure Touch ID, Face ID, Fingerprint, or Windows Hello is enabled on your device.',
        'Open this app in a standalone browser tab outside any embedded preview frame.',
        `In browser Page/Site Settings, select (${appHost || 'FreshStock'}) and allow Passkeys / Security keys.`,
        'Click "Re-check & Activate Now" below to register your device biometric credential.',
      ];

  const steps = lang === 'ar' ? stepsAr : stepsEn;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                deniedOrBlocked
                  ? 'bg-orange-50 dark:bg-orange-950/50 text-orange-600'
                  : 'bg-blue-50 dark:bg-blue-950/50 text-blue-600'
              }`}
            >
              {isNotif ? <BellRing className="w-5 h-5" /> : <Fingerprint className="w-5 h-5" />}
            </div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-100 leading-relaxed">
            <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span>{subtitle}</span>
          </div>

          {appHost && (
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  {lang === 'ar' ? 'اسم / نطاق التطبيق لتحديده في إعدادات الصفحة:' : 'App host to select in Page Settings:'}
                </div>
                <div className="text-xs font-bold font-mono-code text-slate-900 dark:text-slate-100 truncate" dir="ltr">
                  {appHost}
                </div>
              </div>
              <button
                type="button"
                onClick={handleCopyUrl}
                className="shrink-0 min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-[11px] font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? (lang === 'ar' ? 'تم النسخ' : 'Copied') : (lang === 'ar' ? 'نسخ الرابط' : 'Copy Link')}</span>
              </button>
            </div>
          )}

          {inIframe && appUrl && (
            <a
              href={appUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full min-h-[44px] px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors"
            >
              <ExternalLink className="w-4 h-4" />
              <span>{lang === 'ar' ? 'فتح التطبيق في نافذة مستقلة للتفعيل' : 'Open App in Standalone Tab'}</span>
            </a>
          )}

          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
              <Settings2 className="w-4 h-4 text-blue-600" />
              <span>{lang === 'ar' ? 'خطوات التفعيل في إعدادات الصفحة بالمتصفح:' : 'Browser Page Settings Steps:'}</span>
            </div>
            <ol className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
              {steps.map((step, idx) => (
                <li key={idx} className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-[11px] flex items-center justify-center shrink-0 tabular-nums">
                    {idx + 1}
                  </span>
                  <span className="leading-relaxed pt-0.5">{step}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>

        <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-end gap-2">
          {onOpenAppSettings && (
            <button
              type="button"
              onClick={onOpenAppSettings}
              className="min-h-[40px] px-3.5 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 text-xs font-bold text-blue-700 dark:text-blue-300 inline-flex items-center gap-1.5 me-auto hover:bg-blue-100 dark:hover:bg-blue-900/50"
            >
              <Settings className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? 'إعدادات التطبيق' : 'App Settings'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {lang === 'ar' ? 'إغلاق' : 'Close'}
          </button>
          <button
            type="button"
            onClick={onRetry}
            className="min-h-[40px] px-4 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{lang === 'ar' ? 'إعادة فحص وتفعيل الآن' : 'Re-check & Activate Now'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

