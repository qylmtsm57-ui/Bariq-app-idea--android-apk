import React, { useEffect, useMemo, useState } from 'react';
import {
  AlarmClock,
  Bell,
  BellRing,
  CheckCheck,
  Clock,
  PackageMinus,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Volume2,
  XCircle,
} from 'lucide-react';
import { PermissionGuideModal } from '../components/PermissionGuideModal';
import { ProductImage } from '../components/ProductImage';
import { getDict } from '../i18n';
import { AppNotification, AppSettings, Language } from '../types';
import { api } from '../utils/api';
import {
  BrowserNotifPermission,
  getNotificationPermissionState,
  requestAndActivateNotifications,
  sendBrowserNotification,
} from '../utils/notifications';
import { playAlertSound } from '../utils/sound';

interface AlertsPageProps {
  notifications: AppNotification[];
  settings: AppSettings;
  lang: Language;
  onRefreshNotifications: () => void;
  onUpdateSettings: (partial: Partial<AppSettings>) => Promise<void>;
  onSelectProduct: (id: number) => void;
  onOpenSettings: (target: 'notifications' | 'biometric') => void;
  onTriggerAlarmPreview: () => void;
  onToast: (msg: string) => void;
}

type AlertTab = 'all' | 'unread' | 'expiring' | 'expired' | 'low_stock';

export const AlertsPage: React.FC<AlertsPageProps> = ({
  notifications,
  settings,
  lang,
  onRefreshNotifications,
  onUpdateSettings,
  onSelectProduct,
  onOpenSettings,
  onTriggerAlarmPreview,
  onToast,
}) => {
  const t = getDict(lang);
  const [tab, setTab] = useState<AlertTab>('all');
  const [syncing, setSyncing] = useState(false);
  const [permState, setPermState] = useState<BrowserNotifPermission>(() => getNotificationPermissionState());
  const [guideOpen, setGuideOpen] = useState(false);

  useEffect(() => {
    setPermState(getNotificationPermissionState());
    const onFocus = () => setPermState(getNotificationPermissionState());
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [settings.pushEnabled]);

  const filtered = useMemo(() => {
    return notifications.filter((n) => {
      if (tab === 'unread') return !n.isRead;
      if (tab === 'expired') return n.type === 'expired';
      if (tab === 'low_stock') return n.type === 'low_stock';
      if (tab === 'expiring') {
        return ['expiring_30', 'expiring_15', 'expiring_7', 'expiring_3', 'expiring_today', 'custom_pre_alert'].includes(n.type);
      }
      return true;
    });
  }, [notifications, tab]);

  const handleRequestPermission = async () => {
    const res = await requestAndActivateNotifications(
      'FreshStock',
      lang === 'ar'
        ? 'تم تفعيل مدير الإشعارات بنجاح! ستصلك تنبيهات انتهاء الصلاحية تلقائياً.'
        : 'Notification manager activated! Expiry alerts will be delivered automatically.'
    );
    setPermState(res.state);
    if (res.granted) {
      setGuideOpen(false);
      await onUpdateSettings({ pushEnabled: true, notificationsEnabled: true });
      if (settings.soundEnabled) playAlertSound(settings.soundStyle);
      onToast(lang === 'ar' ? 'تم تفعيل أذونات الإشعارات بنجاح' : 'Notification permission granted');
    } else {
      setGuideOpen(true);
    }
  };

  const handleSyncNow = async () => {
    setSyncing(true);
    try {
      const res = await api.syncNotifications();
      onRefreshNotifications();
      if (res.newCount > 0) {
        if (settings.soundEnabled) playAlertSound(settings.soundStyle);
        if (settings.pushEnabled && permState === 'granted') {
          sendBrowserNotification(
            'FreshStock',
            lang === 'ar' ? `يوجد ${res.newCount} تنبيهات صلاحية جديدة` : `${res.newCount} new expiry alerts`
          );
        }
      }
      onToast(
        lang === 'ar'
          ? `تم فحص الدفعات (${res.newCount} تنبيه جديد)`
          : `Batch scan complete (${res.newCount} new alerts)`
      );
    } catch (err: any) {
      onToast(err.message);
    } finally {
      setSyncing(false);
    }
  };

  const handleMarkRead = async (id: number) => {
    try {
      await api.markNotificationRead(id);
      onRefreshNotifications();
    } catch (err: any) {
      onToast(err.message);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await api.markAllNotificationsRead();
      onRefreshNotifications();
    } catch (err: any) {
      onToast(err.message);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await api.deleteNotification(id);
      onRefreshNotifications();
    } catch (err: any) {
      onToast(err.message);
    }
  };

  const handleClearRead = async () => {
    try {
      await api.clearNotifications('read');
      onRefreshNotifications();
    } catch (err: any) {
      onToast(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">{t.alerts.title}</h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mt-1">
            <span>{t.alerts.scheduleInfo}:</span>
            {settings.alertDays.map((d) => (
              <span key={d} className="font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                {d === 0 ? t.alerts.todayLabel : t.alerts.daysLabel.replace('{d}', String(d))}
              </span>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSyncNow}
            disabled={syncing}
            className="min-h-[40px] px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span>{t.alerts.syncNow}</span>
          </button>
          <button
            type="button"
            onClick={handleMarkAllRead}
            className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <CheckCheck className="w-3.5 h-3.5 text-emerald-600" />
            <span>{t.alerts.markAllRead}</span>
          </button>
          <button
            type="button"
            onClick={handleClearRead}
            className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-red-600 inline-flex items-center gap-1.5"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{t.alerts.clearRead}</span>
          </button>
        </div>
      </div>

      {/* Notification Manager Permission Activation Card */}
      <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center ${
              permState === 'granted' && settings.pushEnabled
                ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600'
                : 'bg-blue-50 dark:bg-blue-950/50 text-blue-600'
            }`}
          >
            {permState === 'denied' ? <ShieldAlert className="w-5 h-5 text-red-600" /> : <BellRing className="w-5 h-5" />}
          </div>
          <div>
            <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {lang === 'ar' ? 'أذونات مدير الإشعارات' : 'Notification Manager Permission'}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {permState === 'granted'
                ? lang === 'ar'
                  ? 'الإذن ممنوح — التنبيهات الفورية نشطة على هذا الجهاز'
                  : 'Permission granted — push alerts are active'
                : permState === 'denied'
                ? lang === 'ar'
                  ? 'الإذن مرفوض من المتصفح — فعّله من إعدادات الموقع'
                  : 'Permission denied — allow notifications in browser site settings'
                : permState === 'unsupported'
                ? lang === 'ar'
                  ? 'إشعارات النظام غير مدعومة في هذا المتصفح'
                  : 'System notifications unsupported in this browser'
                : lang === 'ar'
                ? 'اطلب وفعّل إذن الإشعارات لاستلام تنبيهات الصلاحية الفورية'
                : 'Request & enable permission to receive instant expiry alerts'}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenSettings('notifications')}
            className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            {lang === 'ar' ? 'إعدادات الصفحة والتخصيص' : 'Page Settings'}
          </button>
          {permState === 'denied' && (
            <button
              type="button"
              onClick={() => setGuideOpen(true)}
              className="min-h-[40px] px-3.5 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 text-xs font-bold text-blue-700 dark:text-blue-300"
            >
              {lang === 'ar' ? 'إعدادات المتصفح' : 'Browser Settings'}
            </button>
          )}
          <button
            type="button"
            onClick={handleRequestPermission}
            className={`min-h-[40px] px-4 rounded-xl text-xs font-bold transition-colors ${
              permState === 'granted' && settings.pushEnabled
                ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                : 'bg-orange-600 hover:bg-orange-700 text-white'
            }`}
          >
            {permState === 'granted' && settings.pushEnabled
              ? lang === 'ar'
                ? 'إرسال إشعار تجريبي'
                : 'Send Test Alert'
              : lang === 'ar'
              ? 'طلب وتفعيل الإذن'
              : 'Request & Enable'}
          </button>
        </div>
      </div>

      {/* Pre-Expiry Alarm Card & Sound Settings */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-orange-50 dark:bg-orange-950/40 text-orange-600 flex items-center justify-center">
                <AlarmClock className="w-5 h-5" />
              </div>
              <div>
                <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {lang === 'ar' ? 'منبه الصلاحيات المسبق' : 'Pre-Expiry Alarm'}
                </div>
                <div className="text-xs text-slate-500">
                  {lang === 'ar' ? 'تنبيه يومي تلقائي للمنتجات القريبة من الانتهاء' : 'Proactive daily alarm before items expire'}
                </div>
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.preExpiryAlarmEnabled}
              onChange={(e) => onUpdateSettings({ preExpiryAlarmEnabled: e.target.checked })}
              className="w-5 h-5 accent-orange-600 cursor-pointer"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-slate-500 font-semibold">{lang === 'ar' ? 'قبل الانتهاء بـ:' : 'Lead days:'}</span>
              <select
                value={settings.alarmLeadDays}
                onChange={(e) => onUpdateSettings({ alarmLeadDays: Number(e.target.value) })}
                className="min-h-[36px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold tabular-nums"
              >
                {[1, 3, 7, 15, 30].map((d) => (
                  <option key={d} value={d}>
                    {d} {t.common.days}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-slate-500 font-semibold">{lang === 'ar' ? 'وقت المنبه:' : 'Alarm time:'}</span>
              <input
                type="time"
                value={settings.alarmTime}
                onChange={(e) => onUpdateSettings({ alarmTime: e.target.value })}
                className="min-h-[36px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold tabular-nums"
              />
            </div>

            <button
              type="button"
              onClick={onTriggerAlarmPreview}
              className="min-h-[36px] px-3 rounded-xl bg-orange-50 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300 text-xs font-bold ms-auto"
            >
              {lang === 'ar' ? 'تشغيل المنبه الآن' : 'Trigger Alarm'}
            </button>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 flex items-center justify-center">
              <Volume2 className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-bold text-slate-900 dark:text-slate-100">{t.alerts.soundSettings}</div>
              <div className="text-xs text-slate-500">{t.settings.soundEnabled}</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={settings.soundStyle}
              onChange={(e) => onUpdateSettings({ soundStyle: e.target.value as any })}
              className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold"
            >
              <option value="chime">Chime</option>
              <option value="bell">Bell</option>
              <option value="pulse">Pulse</option>
            </select>

            <button
              type="button"
              onClick={() => playAlertSound(settings.soundStyle)}
              className="min-h-[38px] px-3 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 text-xs font-bold"
            >
              {t.alerts.testSound}
            </button>

            <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={settings.soundEnabled}
                onChange={(e) => onUpdateSettings({ soundEnabled: e.target.checked })}
                className="w-4 h-4 accent-orange-600"
              />
              <span>{settings.soundEnabled ? (lang === 'ar' ? 'مفعل' : 'On') : (lang === 'ar' ? 'صامت' : 'Muted')}</span>
            </label>
          </div>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto no-scrollbar">
        {([
          { key: 'all', label: t.alerts.all },
          { key: 'unread', label: t.alerts.unread },
          { key: 'expiring', label: t.alerts.expiring },
          { key: 'expired', label: t.alerts.expired },
          { key: 'low_stock', label: t.alerts.lowStock },
        ] as { key: AlertTab; label: string }[]).map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key)}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap ${
              tab === item.key
                ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Notifications List */}
      {filtered.length === 0 ? (
        <div className="p-12 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center space-y-2">
          <Bell className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-600" />
          <p className="text-sm text-slate-500">{t.alerts.noAlerts}</p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((n) => {
            const isExpired = n.type === 'expired';
            const isLow = n.type === 'low_stock';
            return (
              <div
                key={n.id}
                className={`p-4 rounded-2xl border transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  n.isRead
                    ? 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 opacity-80'
                    : 'bg-white dark:bg-slate-900 border-blue-300 dark:border-blue-800'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <ProductImage src={n.productImage} alt={n.productName || ''} className="w-12 h-12 rounded-xl" />
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                      {isExpired ? (
                        <XCircle className="w-4 h-4 text-red-600 shrink-0" />
                      ) : isLow ? (
                        <PackageMinus className="w-4 h-4 text-amber-600 shrink-0" />
                      ) : (
                        <Clock className="w-4 h-4 text-orange-600 shrink-0" />
                      )}
                      <button
                        type="button"
                        onClick={() => n.productId && onSelectProduct(n.productId)}
                        className="text-start hover:text-blue-600 truncate"
                      >
                        {lang === 'ar' ? n.titleAr : n.titleEn}
                      </button>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {lang === 'ar' ? n.messageAr : n.messageEn}
                    </p>
                    <div className="text-[11px] text-slate-400 tabular-nums">
                      {n.createdAt.slice(0, 10)} · {n.isRead ? (lang === 'ar' ? 'مقروء' : 'Read') : (lang === 'ar' ? 'جديد' : 'New')}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                  {!n.isRead && (
                    <button
                      type="button"
                      onClick={() => handleMarkRead(n.id)}
                      className="min-h-[36px] px-3 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 text-xs font-semibold"
                    >
                      {t.alerts.markRead}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDelete(n.id)}
                    className="min-h-[36px] px-2.5 rounded-xl text-red-500 hover:bg-red-50 dark:hover:bg-red-950/50"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
      <PermissionGuideModal
        open={guideOpen}
        mode="notifications"
        lang={lang}
        onRetry={handleRequestPermission}
        onOpenAppSettings={() => {
          setGuideOpen(false);
          onOpenSettings('notifications');
        }}
        onClose={() => setGuideOpen(false)}
      />
    </div>
  );
};
