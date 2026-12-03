import React, { useEffect, useRef, useState } from 'react';
import {
  AlarmClock,
  Bell,
  Database,
  Download,
  FileUp,
  Fingerprint,
  FolderPlus,
  Globe,
  Info,
  Lock,
  Moon,
  Plus,
  Shield,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { GuideMode, PermissionGuideModal } from '../components/PermissionGuideModal';
import { getDict } from '../i18n';
import { AppSettings, AuthStatus, Language, ProductCategory, Supplier } from '../types';
import { api } from '../utils/api';
import {
  BiometricCapability,
  checkBiometricCapability,
  registerPlatformBiometric,
  verifyPlatformBiometric,
} from '../utils/biometric';
import { BrowserNotifPermission, getNotificationPermissionState, requestAndActivateNotifications } from '../utils/notifications';

export type SettingsFocusTarget = 'notifications' | 'biometric';

export interface SettingsFocusRequest {
  target: SettingsFocusTarget;
  seq: number;
}

interface SettingsPageProps {
  settings: AppSettings;
  authStatus: AuthStatus;
  categories: ProductCategory[];
  suppliers: Supplier[];
  lang: Language;
  focusRequest?: SettingsFocusRequest | null;
  onUpdateSettings: (partial: Partial<AppSettings>) => Promise<void>;
  onRefreshAll: () => Promise<void>;
  onLockNow: () => void;
  onToast: (msg: string) => void;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  settings,
  authStatus,
  categories,
  suppliers,
  lang,
  focusRequest,
  onUpdateSettings,
  onRefreshAll,
  onLockNow,
  onToast,
}) => {
  const t = getDict(lang);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);
  const excelInputRef = useRef<HTMLInputElement | null>(null);
  const notifSectionRef = useRef<HTMLElement | null>(null);
  const biometricBlockRef = useRef<HTMLDivElement | null>(null);

  const [storeName, setStoreName] = useState(settings.storeName);
  const [notifEmail, setNotifEmail] = useState(settings.notificationEmail || '');
  const [customDay, setCustomDay] = useState('');

  // PIN management state
  const [showPinForm, setShowPinForm] = useState(false);
  const [pinLen, setPinLen] = useState<4 | 6>(authStatus.pinLength === 6 ? 6 : 4);
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [pinError, setPinError] = useState('');

  // Category & Supplier quick add
  const [newCatAr, setNewCatAr] = useState('');
  const [newCatEn, setNewCatEn] = useState('');
  const [newSupName, setNewSupName] = useState('');
  const [newSupPhone, setNewSupPhone] = useState('');
  const [bioCap, setBioCap] = useState<BiometricCapability>({ supported: false, platformAvailable: false, inIframe: false });
  const [permState, setPermState] = useState<BrowserNotifPermission>(() => getNotificationPermissionState());
  const [guideMode, setGuideMode] = useState<GuideMode | null>(null);
  const [highlightedTarget, setHighlightedTarget] = useState<SettingsFocusTarget | null>(null);

  useEffect(() => {
    checkBiometricCapability().then(setBioCap);
    const syncPerm = () => setPermState(getNotificationPermissionState());
    window.addEventListener('focus', syncPerm);
    return () => window.removeEventListener('focus', syncPerm);
  }, []);

  useEffect(() => {
    if (!focusRequest) return;
    const el = focusRequest.target === 'biometric' ? biometricBlockRef.current : notifSectionRef.current;
    if (el) {
      window.setTimeout(() => {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 60);
    }
    setHighlightedTarget(focusRequest.target);
    const timer = window.setTimeout(() => {
      setHighlightedTarget((curr) => (curr === focusRequest.target ? null : curr));
    }, 3500);
    return () => window.clearTimeout(timer);
  }, [focusRequest]);

  useEffect(() => {
    setStoreName(settings.storeName);
    setNotifEmail(settings.notificationEmail || '');
    setPermState(getNotificationPermissionState());
  }, [settings.storeName, settings.notificationEmail, settings.pushEnabled]);

  useEffect(() => {
    setPinLen(authStatus.pinLength === 6 ? 6 : 4);
  }, [authStatus.pinLength]);

  const toggleAlertDay = async (day: number) => {
    const exists = settings.alertDays.includes(day);
    const next = exists
      ? settings.alertDays.filter((d) => d !== day)
      : [...settings.alertDays, day].sort((a, b) => b - a);
    await onUpdateSettings({ alertDays: next });
    onToast(t.settings.savedSuccess);
  };

  const addCustomAlertDay = async () => {
    const val = parseInt(customDay, 10);
    if (Number.isNaN(val) || val < 0 || val > 365) return;
    if (!settings.alertDays.includes(val)) {
      const next = [...settings.alertDays, val].sort((a, b) => b - a);
      await onUpdateSettings({ alertDays: next });
    }
    setCustomDay('');
    onToast(t.settings.savedSuccess);
  };

  const handleRequestPush = async (checked: boolean) => {
    if (checked) {
      const res = await requestAndActivateNotifications(
        'FreshStock',
        lang === 'ar' ? 'تم تفعيل أذونات مدير الإشعارات بنجاح' : 'Notification manager permission activated'
      );
      setPermState(res.state);
      if (!res.granted) {
        setGuideMode('notifications');
        return;
      }
      setGuideMode(null);
    }
    await onUpdateSettings({ pushEnabled: checked });
    onToast(t.settings.savedSuccess);
  };

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError('');
    if (newPin !== confirmPin) {
      setPinError(t.security.pinMismatch);
      return;
    }
    try {
      await api.setPin({
        currentPin: authStatus.hasPin ? currentPin : undefined,
        newPin,
        pinLength: pinLen,
        enable: true,
      });
      setShowPinForm(false);
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
      await onRefreshAll();
      onToast(t.security.pinSaved);
    } catch (err: any) {
      setPinError(err.message);
    }
  };

  const handleDisablePin = async () => {
    const code = authStatus.hasPin ? currentPin : '';
    try {
      await api.setPin({ currentPin: code, enable: false });
      setCurrentPin('');
      setShowPinForm(false);
      await onRefreshAll();
      onToast(t.security.pinSaved);
    } catch (err: any) {
      setPinError(err.message);
    }
  };

  const handleEnableBiometric = async () => {
    if (settings.biometricEnabled) {
      await api.setBiometric({ credentialId: '', enabled: false });
      await onRefreshAll();
      onToast(t.security.pinSaved);
      return;
    }

    const res = await registerPlatformBiometric(authStatus.userName);
    if (res.ok) {
      setGuideMode(null);
      await api.setBiometric({ credentialId: res.credentialId, enabled: true });
      await onRefreshAll();
      onToast(lang === 'ar' ? 'تم تفعيل مصادقة البصمة بنجاح' : 'Biometric authentication enabled');
      return;
    }

    if (res.reason === 'cancelled') {
      onToast(lang === 'ar' ? 'تم إلغاء التحقق بالبصمة' : 'Biometric verification cancelled');
    } else {
      setGuideMode('biometric');
    }
  };

  const handleTestBiometric = async () => {
    if (!authStatus.biometricCredentialId) return;
    const ok = await verifyPlatformBiometric(authStatus.biometricCredentialId);
    onToast(
      ok
        ? lang === 'ar'
          ? 'تم التحقق بالبصمة بنجاح!'
          : 'Biometric verification succeeded!'
        : lang === 'ar'
        ? 'تعذر التحقق بالبصمة، تأكد من الجهاز أو المتصفح.'
        : 'Biometric verification failed.'
    );
  };

  const handleExportBackup = async () => {
    try {
      const snapshot = await api.exportBackup();
      const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `FreshStock_Backup_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      onToast(err.message);
    }
  };

  const handleRestoreBackup = async (file?: File) => {
    if (!file) return;
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      await api.restoreBackup(json);
      await onRefreshAll();
      onToast(lang === 'ar' ? 'تمت استعادة البيانات بنجاح' : 'Backup restored successfully');
    } catch (err: any) {
      onToast(err.message);
    }
  };

  const handleImportExcel = async (file?: File) => {
    if (!file) return;
    try {
      const data = await file.arrayBuffer();
      const wb = XLSX.read(data);
      const firstSheet = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(firstSheet);
      const res = await api.importProducts(rows);
      await onRefreshAll();
      onToast(
        lang === 'ar' ? `تم استيراد ${res.imported} منتج بنجاح` : `Imported ${res.imported} products successfully`
      );
    } catch (err: any) {
      onToast(err.message);
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatAr.trim() && !newCatEn.trim()) return;
    try {
      await api.createCategory({ nameAr: newCatAr.trim(), nameEn: newCatEn.trim(), color: '#2563EB' });
      setNewCatAr('');
      setNewCatEn('');
      await onRefreshAll();
      onToast(t.settings.savedSuccess);
    } catch (err: any) {
      onToast(err.message);
    }
  };

  const handleAddSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSupName.trim()) return;
    try {
      await api.createSupplier({ name: newSupName.trim(), phone: newSupPhone.trim() });
      setNewSupName('');
      setNewSupPhone('');
      await onRefreshAll();
      onToast(t.settings.savedSuccess);
    } catch (err: any) {
      onToast(err.message);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">{t.settings.title}</h1>
      </div>

      {/* General: Language, Theme, Store */}
      <section className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
          <Globe className="w-4 h-4 text-blue-600" />
          <span>{t.settings.general}</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              {t.settings.storeName}
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
                className="flex-1 min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              />
              <button
                type="button"
                onClick={async () => {
                  await onUpdateSettings({ storeName });
                  onToast(t.settings.savedSuccess);
                }}
                className="min-h-[42px] px-4 rounded-xl bg-blue-600 text-white text-xs font-bold"
              >
                {t.common.save}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              {t.settings.currency}
            </label>
            <select
              value={settings.currency}
              onChange={async (e) => {
                await onUpdateSettings({ currency: e.target.value });
                onToast(t.settings.savedSuccess);
              }}
              className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            >
              <option value="SAR">{t.common.sar} (SAR)</option>
              <option value="AED">{t.common.aed} (AED)</option>
              <option value="EGP">{t.common.egp} (EGP)</option>
              <option value="USD">{t.common.usd} (USD)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              {t.settings.language}
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onUpdateSettings({ language: 'ar' })}
                className={`min-h-[42px] rounded-xl border text-xs font-bold ${
                  settings.language === 'ar'
                    ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                    : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                {t.settings.arabicRtl}
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({ language: 'en' })}
                className={`min-h-[42px] rounded-xl border text-xs font-bold ${
                  settings.language === 'en'
                    ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                    : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                {t.settings.englishLtr}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              {t.settings.theme}
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onUpdateSettings({ theme: 'light' })}
                className={`min-h-[42px] rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 ${
                  settings.theme === 'light'
                    ? 'border-orange-600 bg-orange-50 dark:bg-orange-950/50 text-orange-700 dark:text-orange-300'
                    : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                <Sun className="w-4 h-4" />
                <span>{t.settings.light}</span>
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({ theme: 'dark' })}
                className={`min-h-[42px] rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 ${
                  settings.theme === 'dark'
                    ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                    : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                <Moon className="w-4 h-4" />
                <span>{t.settings.dark}</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Notifications & Alert Milestones */}
      <section
        id="settings-notifications"
        ref={notifSectionRef}
        className={`p-5 rounded-2xl bg-white dark:bg-slate-900 border space-y-4 transition-all duration-300 ${
          highlightedTarget === 'notifications'
            ? 'border-orange-500 ring-2 ring-orange-500/70 shadow-lg shadow-orange-500/10'
            : 'border-slate-200 dark:border-slate-800'
        }`}
      >
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
          <Bell className="w-4 h-4 text-orange-600" />
          <span>{t.settings.notifications}</span>
        </div>

        <label className="flex items-center justify-between cursor-pointer py-1">
          <span className="text-sm font-semibold">{t.settings.enableAlerts}</span>
          <input
            type="checkbox"
            checked={settings.notificationsEnabled}
            onChange={(e) => onUpdateSettings({ notificationsEnabled: e.target.checked })}
            className="w-5 h-5 accent-orange-600"
          />
        </label>

        <div className="space-y-2">
          <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">{t.settings.alertDaysTitle}</div>
          <div className="flex flex-wrap items-center gap-2">
            {[30, 15, 7, 3, 0].map((d) => {
              const active = settings.alertDays.includes(d);
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => toggleAlertDay(d)}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-bold transition-colors ${
                    active
                      ? 'border-orange-600 bg-orange-50 dark:bg-orange-950/50 text-orange-700 dark:text-orange-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-500'
                  }`}
                >
                  {d === 0 ? t.alerts.todayLabel : t.alerts.daysLabel.replace('{d}', String(d))}
                </button>
              );
            })}
            {settings.alertDays
              .filter((d) => ![30, 15, 7, 3, 0].includes(d))
              .map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => toggleAlertDay(d)}
                  className="px-3 py-1.5 rounded-xl border border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 text-xs font-bold"
                >
                  {t.alerts.daysLabel.replace('{d}', String(d))} ×
                </button>
              ))}
          </div>
          <div className="flex items-center gap-2 pt-1 max-w-xs">
            <input
              type="number"
              min="1"
              max="365"
              value={customDay}
              onChange={(e) => setCustomDay(e.target.value)}
              placeholder={lang === 'ar' ? 'إضافة مدة مخصصة (أيام)...' : 'Add custom days...'}
              className="flex-1 min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            />
            <button
              type="button"
              onClick={addCustomAlertDay}
              className="min-h-[38px] px-3 rounded-xl bg-slate-900 dark:bg-slate-700 text-white text-xs font-bold"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50/70 dark:bg-slate-800/40">
            <div className="min-w-0">
              <div className="text-xs font-semibold">{t.settings.enablePush}</div>
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                <span>
                  {permState === 'granted'
                    ? lang === 'ar'
                      ? 'الإذن ممنوح'
                      : 'Permission granted'
                    : permState === 'denied'
                    ? lang === 'ar'
                      ? 'الإذن مرفوض'
                      : 'Blocked'
                    : lang === 'ar'
                    ? 'بحاجة لطلب الإذن'
                    : 'Needs permission'}
                </span>
                {permState !== 'granted' && (
                  <button
                    type="button"
                    onClick={() => setGuideMode('notifications')}
                    className="text-blue-600 dark:text-blue-400 font-bold hover:underline"
                  >
                    {lang === 'ar' ? 'إعدادات الصفحة في المتصفح' : 'Page Settings Guide'}
                  </button>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {(!settings.pushEnabled || permState !== 'granted') && (
                <button
                  type="button"
                  onClick={() => handleRequestPush(true)}
                  className="px-2.5 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-[11px] font-bold"
                >
                  {lang === 'ar' ? 'تفعيل الآن' : 'Enable'}
                </button>
              )}
              <input
                type="checkbox"
                checked={settings.pushEnabled && permState === 'granted'}
                onChange={(e) => handleRequestPush(e.target.checked)}
                className="w-5 h-5 accent-blue-600 cursor-pointer"
              />
            </div>
          </div>

          <label className="flex items-center justify-between cursor-pointer">
            <span className="text-xs font-semibold">{t.settings.emailAlerts}</span>
            <input
              type="checkbox"
              checked={settings.emailNotificationsEnabled}
              onChange={(e) => onUpdateSettings({ emailNotificationsEnabled: e.target.checked })}
              className="w-5 h-5 accent-blue-600"
            />
          </label>
        </div>

        {/* Pre-Expiry Alarm Settings */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-200">
              <AlarmClock className="w-4 h-4 text-orange-600" />
              <span>{lang === 'ar' ? 'منبه الصلاحيات المسبق' : 'Pre-Expiry Alarm Schedule'}</span>
            </div>
            <input
              type="checkbox"
              checked={settings.preExpiryAlarmEnabled}
              onChange={(e) => onUpdateSettings({ preExpiryAlarmEnabled: e.target.checked })}
              className="w-5 h-5 accent-orange-600 cursor-pointer"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                {lang === 'ar' ? 'التنبيه المسبق قبل الانتهاء بـ (أيام)' : 'Pre-Expiry Window (Days)'}
              </label>
              <select
                value={settings.alarmLeadDays}
                onChange={(e) => onUpdateSettings({ alarmLeadDays: Number(e.target.value) })}
                className="w-full min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold"
              >
                {[1, 3, 7, 15, 30].map((d) => (
                  <option key={d} value={d}>
                    {d} {t.common.days}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                {lang === 'ar' ? 'وقت التذكير اليومي' : 'Daily Alarm Time'}
              </label>
              <input
                type="time"
                value={settings.alarmTime}
                onChange={(e) => onUpdateSettings({ alarmTime: e.target.value })}
                className="w-full min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold"
              />
            </div>
          </div>
        </div>

        {settings.emailNotificationsEnabled && (
          <div className="flex gap-2">
            <input
              type="email"
              value={notifEmail}
              onChange={(e) => setNotifEmail(e.target.value)}
              placeholder="alerts@yourstore.com"
              className="flex-1 min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            />
            <button
              type="button"
              onClick={async () => {
                await onUpdateSettings({ notificationEmail: notifEmail });
                onToast(t.settings.savedSuccess);
              }}
              className="min-h-[40px] px-4 rounded-xl bg-blue-600 text-white text-xs font-bold"
            >
              {t.common.save}
            </button>
          </div>
        )}
      </section>

      {/* Security & PIN Lock */}
      <section className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
            <Shield className="w-4 h-4 text-blue-600" />
            <span>{t.settings.security}</span>
          </div>
          {(authStatus.pinEnabled || authStatus.biometricEnabled) && (
            <button
              type="button"
              onClick={onLockNow}
              className="px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>{t.security.lockNow}</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold">{t.settings.enablePin}</div>
            <div className="text-xs text-slate-500">
              {authStatus.pinEnabled
                ? lang === 'ar'
                  ? `القفل مفعل (${authStatus.pinLength} أرقام)`
                  : `Enabled (${authStatus.pinLength} digits)`
                : lang === 'ar'
                ? 'غير مفعل حالياً'
                : 'Currently disabled'}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowPinForm((v) => !v)}
            className="min-h-[40px] px-4 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold"
          >
            {t.settings.changePin}
          </button>
        </div>

        {showPinForm && (
          <form onSubmit={handleSavePin} className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800 space-y-3 border border-slate-200 dark:border-slate-700">
            {pinError && <div className="text-xs font-semibold text-red-600">{pinError}</div>}
            <div className="flex items-center gap-3">
              <span className="text-xs font-semibold">{t.settings.pinLength}:</span>
              <button
                type="button"
                onClick={() => setPinLen(4)}
                className={`px-3 py-1 rounded-lg text-xs font-bold ${
                  pinLen === 4 ? 'bg-blue-600 text-white' : 'bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700'
                }`}
              >
                {t.settings.digits4}
              </button>
              <button
                type="button"
                onClick={() => setPinLen(6)}
                className={`px-3 py-1 rounded-lg text-xs font-bold ${
                  pinLen === 6 ? 'bg-blue-600 text-white' : 'bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700'
                }`}
              >
                {t.settings.digits6}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {authStatus.hasPin && (
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={currentPin}
                  onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, ''))}
                  placeholder={t.security.currentPin}
                  className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono-code"
                />
              )}
              <input
                type="password"
                inputMode="numeric"
                maxLength={pinLen}
                value={newPin}
                onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
                placeholder={`${t.security.newPin} (${pinLen})`}
                className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono-code"
              />
              <input
                type="password"
                inputMode="numeric"
                maxLength={pinLen}
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ''))}
                placeholder={t.security.confirmPin}
                className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono-code"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              {authStatus.hasPin && (
                <button
                  type="button"
                  onClick={handleDisablePin}
                  className="px-3 py-2 rounded-xl text-xs font-bold text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                >
                  {lang === 'ar' ? 'إلغاء تفعيل PIN' : 'Disable PIN Lock'}
                </button>
              )}
              <div className="flex gap-2 ms-auto">
                <button
                  type="button"
                  onClick={() => setShowPinForm(false)}
                  className="px-3 py-2 rounded-xl text-xs font-semibold"
                >
                  {t.common.cancel}
                </button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold">
                  {t.common.save}
                </button>
              </div>
            </div>
          </form>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              {t.settings.autoLock}
            </label>
            <select
              value={settings.autoLockMinutes}
              onChange={(e) => onUpdateSettings({ autoLockMinutes: Number(e.target.value) })}
              className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            >
              <option value={0}>{t.settings.never}</option>
              <option value={1}>{t.settings.minutes.replace('{m}', '1')}</option>
              <option value={5}>{t.settings.minutes.replace('{m}', '5')}</option>
              <option value={15}>{t.settings.minutes.replace('{m}', '15')}</option>
            </select>
          </div>

          <div
            id="settings-biometric"
            ref={biometricBlockRef}
            className={`space-y-1.5 rounded-xl p-2 -m-2 transition-all duration-300 ${
              highlightedTarget === 'biometric' ? 'ring-2 ring-orange-500 bg-orange-50/40 dark:bg-orange-950/20' : ''
            }`}
          >
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span>{t.settings.biometric}</span>
              <span className="flex items-center gap-2">
                <span>
                  {settings.biometricEnabled
                    ? lang === 'ar'
                      ? 'مفعلة'
                      : 'Active'
                    : bioCap.inIframe
                    ? lang === 'ar'
                      ? 'يتطلب نافذة مستقلة'
                      : 'Needs standalone tab'
                    : bioCap.platformAvailable
                    ? lang === 'ar'
                      ? 'متاحة على الجهاز'
                      : 'Available'
                    : lang === 'ar'
                    ? 'غير متاحة'
                    : 'Unavailable'}
                </span>
                {!settings.biometricEnabled && (bioCap.inIframe || !bioCap.platformAvailable) && (
                  <button
                    type="button"
                    onClick={() => setGuideMode('biometric')}
                    className="text-blue-600 dark:text-blue-400 font-bold hover:underline"
                  >
                    {lang === 'ar' ? 'طريقة التفعيل' : 'Guide'}
                  </button>
                )}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleEnableBiometric}
                className={`flex-1 min-h-[40px] px-3 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-2 ${
                  settings.biometricEnabled
                    ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                    : 'border-slate-200 dark:border-slate-700 hover:border-blue-500'
                }`}
              >
                <Fingerprint className="w-4 h-4" />
                <span>
                  {settings.biometricEnabled
                    ? lang === 'ar'
                      ? 'إيقاف مصادقة البصمة'
                      : 'Disable Biometric Auth'
                    : t.settings.biometricRegister}
                </span>
              </button>
              {settings.biometricEnabled && (
                <button
                  type="button"
                  onClick={handleTestBiometric}
                  className="min-h-[40px] px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold whitespace-nowrap"
                >
                  {lang === 'ar' ? 'اختبار' : 'Test'}
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Categories & Suppliers */}
      <section className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
          <FolderPlus className="w-4 h-4 text-orange-600" />
          <span>{t.settings.categoriesSuppliers}</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-2.5">
            <form onSubmit={handleAddCategory} className="flex gap-2">
              <input
                type="text"
                value={newCatAr}
                onChange={(e) => setNewCatAr(e.target.value)}
                placeholder={lang === 'ar' ? 'تصنيف جديد (عربي)...' : 'Category (AR)...'}
                className="flex-1 min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
              <input
                type="text"
                value={newCatEn}
                onChange={(e) => setNewCatEn(e.target.value)}
                placeholder="English..."
                className="w-28 min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
              <button type="submit" className="min-h-[38px] px-3 rounded-xl bg-blue-600 text-white text-xs font-bold">
                <Plus className="w-4 h-4" />
              </button>
            </form>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
              {categories.map((c) => (
                <div key={c.id} className="px-3 py-2 flex items-center justify-between text-xs">
                  <span className="font-semibold">{lang === 'ar' ? c.nameAr : c.nameEn}</span>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await api.deleteCategory(c.id);
                        await onRefreshAll();
                      } catch (err: any) {
                        onToast(err.message);
                      }
                    }}
                    className="text-red-500 hover:text-red-700"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2.5">
            <form onSubmit={handleAddSupplier} className="flex gap-2">
              <input
                type="text"
                value={newSupName}
                onChange={(e) => setNewSupName(e.target.value)}
                placeholder={lang === 'ar' ? 'اسم المورد...' : 'Supplier name...'}
                className="flex-1 min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
              <input
                type="text"
                value={newSupPhone}
                onChange={(e) => setNewSupPhone(e.target.value)}
                placeholder={lang === 'ar' ? 'الهاتف' : 'Phone'}
                className="w-28 min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
              <button type="submit" className="min-h-[38px] px-3 rounded-xl bg-orange-600 text-white text-xs font-bold">
                <Plus className="w-4 h-4" />
              </button>
            </form>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
              {suppliers.map((s) => (
                <div key={s.id} className="px-3 py-2 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-semibold">{s.name}</div>
                    {s.phone && <div className="text-[11px] text-slate-400 font-mono-code">{s.phone}</div>}
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await api.deleteSupplier(s.id);
                        await onRefreshAll();
                      } catch (err: any) {
                        onToast(err.message);
                      }
                    }}
                    className="text-red-500 hover:text-red-700"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Backup, Restore & Import */}
      <section className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <div>
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
            <Database className="w-4 h-4 text-blue-600" />
            <span>{t.settings.backup}</span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {lang === 'ar'
              ? 'يتم حفظ جميع البيانات محلياً على جهازك داخل المتصفح بدون الحاجة لخادم؛ يمكنك تصدير نسخة احتياطية أو استعادتها في أي وقت.'
              : 'All data is stored locally on your device in this browser with no server required; export or restore a backup anytime.'}
          </p>
        </div>

        <input
          ref={restoreInputRef}
          type="file"
          accept="application/json"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            handleRestoreBackup(file);
          }}
        />
        <input
          ref={excelInputRef}
          type="file"
          accept=".xlsx,.xls,.csv"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            handleImportExcel(file);
          }}
        />

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={handleExportBackup}
            className="min-h-[42px] px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-2"
          >
            <Download className="w-4 h-4" />
            <span>{t.settings.exportBackup}</span>
          </button>
          <button
            type="button"
            onClick={() => restoreInputRef.current?.click()}
            className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold inline-flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Upload className="w-4 h-4 text-orange-600" />
            <span>{t.settings.restoreBackup}</span>
          </button>
          <button
            type="button"
            onClick={() => excelInputRef.current?.click()}
            className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold inline-flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <FileUp className="w-4 h-4 text-emerald-600" />
            <span>{t.settings.importExcel}</span>
          </button>
        </div>
      </section>

      {/* About */}
      <section className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-orange-600 text-white font-extrabold flex items-center justify-center text-sm">
            FS
          </div>
          <div>
            <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
              FreshStock – Goods Expiry Manager
            </div>
            <div className="text-xs text-slate-500">{t.settings.version}</div>
          </div>
        </div>
        <Info className="w-5 h-5 text-slate-400" />
      </section>
      <PermissionGuideModal
        open={guideMode !== null}
        mode={guideMode || 'notifications'}
        lang={lang}
        onRetry={() => {
          if (guideMode === 'biometric') {
            handleEnableBiometric();
          } else {
            handleRequestPush(true);
          }
        }}
        onClose={() => setGuideMode(null)}
      />
    </div>
  );
};
