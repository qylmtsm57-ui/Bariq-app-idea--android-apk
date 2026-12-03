import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  BarChart3,
  Bell,
  BellRing,
  Boxes,
  CheckCircle2,
  Globe,
  LayoutDashboard,
  Moon,
  Plus,
  Settings,
  Sun,
  X,
} from 'lucide-react';
import { PermissionGuideModal } from './components/PermissionGuideModal';
import { PinLockScreen } from './components/PinLockScreen';
import { PreExpiryAlarmModal } from './components/PreExpiryAlarmModal';
import { ProductDetailModal } from './components/ProductDetailModal';
import { ProductFormModal } from './components/ProductFormModal';
import { getDict } from './i18n';
import { AlertsPage } from './pages/AlertsPage';
import { DashboardPage } from './pages/DashboardPage';
import { InventoryPage } from './pages/InventoryPage';
import { ProductsPage } from './pages/ProductsPage';
import { ReportsPage } from './pages/ReportsPage';
import { SettingsFocusRequest, SettingsFocusTarget, SettingsPage } from './pages/SettingsPage';
import {
  AppNotification,
  AppSettings,
  AuthStatus,
  DashboardData,
  Language,
  Product,
  ProductCategory,
  Supplier,
} from './types';
import { api } from './utils/api';
import { calcPreAlertLeadDays } from './utils/localDb';
import {
  BrowserNotifPermission,
  getNotificationPermissionState,
  requestAndActivateNotifications,
  sendBrowserNotification,
} from './utils/notifications';
import { playAlertSound } from './utils/sound';

type PageTab = 'dashboard' | 'products' | 'inventory' | 'alerts' | 'reports' | 'settings';

export default function App() {
  const [activeTab, setActiveTab] = useState<PageTab>('dashboard');
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [categories, setCategories] = useState<ProductCategory[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [isLocked, setIsLocked] = useState(false);
  const [loading, setLoading] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [detailProductId, setDetailProductId] = useState<number | null>(null);
  const [toast, setToast] = useState<string>('');
  const [notifPerm, setNotifPerm] = useState<BrowserNotifPermission>(() => getNotificationPermissionState());
  const [permBannerDismissed, setPermBannerDismissed] = useState(false);
  const [notifGuideOpen, setNotifGuideOpen] = useState(false);
  const [settingsFocus, setSettingsFocus] = useState<SettingsFocusRequest | null>(null);
  const [alarmModalOpen, setAlarmModalOpen] = useState(false);
  const [snoozedUntil, setSnoozedUntil] = useState<number>(0);

  const navigateToSettingsSection = useCallback((target: SettingsFocusTarget) => {
    setActiveTab('settings');
    setSettingsFocus((prev) => ({ target, seq: (prev?.seq ?? 0) + 1 }));
  }, []);

  const inactivityTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? '' : prev));
    }, 3400);
  }, []);

  const loadAllData = useCallback(async () => {
    try {
      const [boot, dash, prods, notifs, auth] = await Promise.all([
        api.bootstrap(),
        api.getDashboard(),
        api.getProducts(),
        api.getNotifications(),
        api.getAuthStatus(),
      ]);
      if (boot.settings) setSettings(boot.settings);
      setCategories(boot.categories);
      setSuppliers(boot.suppliers);
      setDashboard(dash);
      setProducts(prods);
      setNotifications(notifs);
      setAuthStatus(auth);
      return auth;
    } catch (err: any) {
      showToast(err.message || 'Failed to load data');
      return null;
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadAllData().then((auth) => {
      if (auth?.pinEnabled || auth?.biometricEnabled) {
        setIsLocked(true);
      }
    });
  }, [loadAllData]);

  // Apply language direction & dark mode to <html>
  const lang: Language = settings?.language === 'en' ? 'en' : 'ar';
  const theme = settings?.theme === 'dark' ? 'dark' : 'light';

  useEffect(() => {
    const html = document.documentElement;
    html.lang = lang;
    html.dir = lang === 'ar' ? 'rtl' : 'ltr';
    if (theme === 'dark') {
      html.classList.add('dark');
    } else {
      html.classList.remove('dark');
    }
  }, [lang, theme]);

  // Auto-lock on inactivity
  useEffect(() => {
    const lockActive = Boolean(authStatus?.pinEnabled || authStatus?.biometricEnabled);
    if (!lockActive || !settings?.autoLockMinutes || settings.autoLockMinutes <= 0 || isLocked) {
      return;
    }
    const ms = settings.autoLockMinutes * 60 * 1000;
    const resetTimer = () => {
      if (inactivityTimerRef.current) window.clearTimeout(inactivityTimerRef.current);
      inactivityTimerRef.current = window.setTimeout(() => {
        setIsLocked(true);
      }, ms);
    };
    const events = ['mousedown', 'keydown', 'touchstart', 'scroll'];
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));
    resetTimer();
    return () => {
      if (inactivityTimerRef.current) window.clearTimeout(inactivityTimerRef.current);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [authStatus?.pinEnabled, authStatus?.biometricEnabled, settings?.autoLockMinutes, isLocked]);

  // Sync browser notification permission on focus or settings update
  useEffect(() => {
    setNotifPerm(getNotificationPermissionState());
    const onFocus = () => setNotifPerm(getNotificationPermissionState());
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [settings?.pushEnabled]);

  const handleUpdateSettings = async (partial: Partial<AppSettings>) => {
    try {
      const updated = await api.updateSettings(partial);
      setSettings(updated);
      const [notifs, dash, prods, auth] = await Promise.all([
        api.getNotifications(),
        api.getDashboard(),
        api.getProducts(),
        api.getAuthStatus(),
      ]);
      setNotifications(notifs);
      setDashboard(dash);
      setProducts(prods);
      setAuthStatus(auth);
    } catch (err: any) {
      showToast(err.message || 'Failed to update settings');
    }
  };

  const refreshData = async () => {
    await loadAllData();
  };

  // Urgent products within Pre-Expiry Alarm lead window
  const urgentAlarmProducts = React.useMemo(() => {
    const lead = settings?.alarmLeadDays ?? 7;
    return products.filter((p) => {
      if (!p.alertsEnabled || p.totalQuantity <= 0 || p.nearestDaysLeft === null) return false;
      const preM = Number(p.preAlertMonths) || 0;
      const preD = Number(p.preAlertDays) || 0;
      const customLead =
        preM > 0 || preD > 0
          ? p.nearestExpiryDate
            ? calcPreAlertLeadDays(p.nearestExpiryDate, preM, preD)
            : preM * 30 + preD
          : 0;
      const effectiveLead = customLead > 0 ? Math.max(lead, customLead) : lead;
      return p.nearestDaysLeft <= effectiveLead;
    });
  }, [products, settings?.alarmLeadDays]);

  // Proactive Pre-Expiry Alarm Scheduler
  useEffect(() => {
    if (!settings?.preExpiryAlarmEnabled || isLocked || loading) return;

    const checkAlarm = () => {
      if (urgentAlarmProducts.length === 0) return;
      if (Date.now() < snoozedUntil) return;

      const todayLocal = new Date().toLocaleDateString('en-CA');
      if (settings.alarmLastTriggeredDate === todayLocal) return;

      const [ah, am] = (settings.alarmTime || '09:00').split(':').map(Number);
      const now = new Date();
      const scheduledPassed =
        now.getHours() > (ah || 0) || (now.getHours() === (ah || 0) && now.getMinutes() >= (am || 0));

      if (scheduledPassed) {
        setAlarmModalOpen(true);
        if (settings.soundEnabled) {
          playAlertSound(settings.soundStyle);
        }
        if (settings.pushEnabled && notifPerm === 'granted') {
          sendBrowserNotification(
            'FreshStock',
            lang === 'ar'
              ? `منبه الصلاحيات المسبق: ${urgentAlarmProducts.length} منتج(ات) قريبة من الانتهاء`
              : `Pre-Expiry Alarm: ${urgentAlarmProducts.length} item(s) expiring soon`,
            'freshstock-pre-alarm'
          );
        }
      }
    };

    checkAlarm();
    const id = window.setInterval(checkAlarm, 60000);
    return () => window.clearInterval(id);
  }, [
    settings?.preExpiryAlarmEnabled,
    settings?.alarmTime,
    settings?.alarmLastTriggeredDate,
    settings?.soundEnabled,
    settings?.soundStyle,
    settings?.pushEnabled,
    urgentAlarmProducts,
    snoozedUntil,
    isLocked,
    loading,
    notifPerm,
    lang,
  ]);

  const handleActivateNotifPermission = async () => {
    const res = await requestAndActivateNotifications(
      'FreshStock',
      lang === 'ar'
        ? 'تم تفعيل أذونات مدير الإشعارات بنجاح!'
        : 'Notification manager permissions activated!'
    );
    setNotifPerm(res.state);
    if (res.granted) {
      setNotifGuideOpen(false);
      await handleUpdateSettings({ pushEnabled: true, notificationsEnabled: true });
      showToast(lang === 'ar' ? 'تم تفعيل الإشعارات بنجاح' : 'Notifications activated');
    } else {
      setNotifGuideOpen(true);
    }
  };

  const t = getDict(lang);
  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const currency = settings?.currency || 'SAR';

  const navItems: { key: PageTab; label: string; icon: React.ComponentType<any>; badge?: number }[] = [
    { key: 'dashboard', label: t.nav.dashboard, icon: LayoutDashboard },
    { key: 'products', label: t.nav.products, icon: Boxes },
    { key: 'inventory', label: t.nav.inventory, icon: ArrowLeftRight },
    { key: 'alerts', label: t.nav.alerts, icon: Bell, badge: unreadCount },
    { key: 'reports', label: t.nav.reports, icon: BarChart3 },
    { key: 'settings', label: t.nav.settings, icon: Settings },
  ];

  // Mobile bottom navigation uses 5 primary destinations + settings accessible from top bar & sidebar
  const mobileBottomItems = navItems.slice(0, 5);

  if (isLocked && authStatus) {
    return <PinLockScreen lang={lang} authStatus={authStatus} onUnlock={() => setIsLocked(false)} />;
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 lg:start-0 bg-white dark:bg-slate-900 border-e border-slate-200 dark:border-slate-800 z-30 no-print">
        <div className="h-16 px-5 flex items-center gap-3 border-b border-slate-200 dark:border-slate-800">
          <div className="w-9 h-9 rounded-xl bg-orange-600 text-white font-extrabold flex items-center justify-center text-sm shrink-0">
            FS
          </div>
          <div className="min-w-0">
            <div className="text-base font-extrabold tracking-tight text-slate-900 dark:text-slate-100 truncate">
              {t.appName}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {settings?.storeName || t.appSubtitle}
            </div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key)}
                className={`w-full min-h-[44px] px-3.5 rounded-xl flex items-center justify-between text-sm font-semibold transition-colors ${
                  active
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="whitespace-nowrap">{item.label}</span>
                </span>
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span
                    className={`text-xs font-bold tabular-nums px-1.5 py-0.5 rounded-md ${
                      active ? 'bg-white/20 text-white' : 'bg-orange-600 text-white'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
          <button
            type="button"
            onClick={() => {
              setEditingProduct(null);
              setFormOpen(true);
            }}
            className="w-full min-h-[44px] rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>{t.dashboard.addProduct}</span>
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => handleUpdateSettings({ language: lang === 'ar' ? 'en' : 'ar' })}
              className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Globe className="w-3.5 h-3.5 text-blue-600" />
              <span>{lang === 'ar' ? 'EN' : 'عربي'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleUpdateSettings({ theme: theme === 'dark' ? 'light' : 'dark' })}
              className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5 text-orange-500" /> : <Moon className="w-3.5 h-3.5 text-blue-600" />}
              <span>{theme === 'dark' ? t.settings.light : t.settings.dark}</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Wrapper */}
      <div className="flex-1 lg:ps-64 flex flex-col min-h-screen w-full">
        {/* Mobile Compact Top Header (56px to stay well below 15% sticky height cap) */}
        <header className="lg:hidden sticky top-0 z-30 h-14 px-4 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 no-print">
          <button
            type="button"
            onClick={() => setActiveTab('dashboard')}
            className="text-base font-extrabold text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0"
          >
            {t.appName}
          </button>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => handleUpdateSettings({ language: lang === 'ar' ? 'en' : 'ar' })}
              aria-label="Language"
              className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {lang === 'ar' ? 'EN' : 'AR'}
            </button>
            <button
              type="button"
              onClick={() => handleUpdateSettings({ theme: theme === 'dark' ? 'light' : 'dark' })}
              aria-label="Theme"
              className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4 text-orange-500" /> : <Moon className="w-4 h-4 text-blue-600" />}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              aria-label={t.nav.settings}
              className={`min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center ${
                activeTab === 'settings'
                  ? 'text-blue-600 bg-blue-50 dark:bg-blue-950/50'
                  : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Main Scrollable Viewport */}
        <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 pb-24 lg:pb-10">
          {!permBannerDismissed &&
            (notifPerm !== 'granted' || (settings && !settings.pushEnabled)) && (
            <div className="mb-4 p-3.5 rounded-2xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 flex flex-wrap items-center justify-between gap-3 no-print">
              <div className="flex items-center gap-2.5 text-xs font-semibold text-blue-900 dark:text-blue-100">
                <BellRing className="w-4 h-4 text-orange-600 shrink-0" />
                <span>
                  {notifPerm === 'denied' || notifPerm === 'unsupported'
                    ? lang === 'ar'
                      ? 'إذن الإشعارات مقيد في المتصفح؛ فعّله من إعدادات المتصفح أو افتح التطبيق في نافذة مستقلة.'
                      : 'Browser notifications are blocked; allow them in browser settings or open in a standalone tab.'
                    : lang === 'ar'
                    ? 'فعّل أذونات مدير الإشعارات لاستلام تنبيهات انتهاء الصلاحية المسبقة تلقائياً.'
                    : 'Enable Notification Manager permissions to receive proactive expiry alerts.'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => navigateToSettingsSection('notifications')}
                  className="px-3 py-1.5 rounded-xl border border-blue-200 dark:border-blue-800 bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 text-xs font-bold whitespace-nowrap hover:bg-blue-100/60 dark:hover:bg-blue-900/40"
                >
                  {lang === 'ar' ? 'الانتقال لإعدادات الصفحة' : 'Go to Settings'}
                </button>
                <button
                  type="button"
                  onClick={handleActivateNotifPermission}
                  className="px-3.5 py-1.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold whitespace-nowrap"
                >
                  {notifPerm === 'denied' || notifPerm === 'unsupported'
                    ? lang === 'ar'
                      ? 'إعدادات المتصفح والتفعيل'
                      : 'Browser Settings Guide'
                    : lang === 'ar'
                    ? 'تفعيل الإشعارات'
                    : 'Enable Alerts'}
                </button>
                <button
                  type="button"
                  onClick={() => setPermBannerDismissed(true)}
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-500 hover:bg-blue-100 dark:hover:bg-blue-900/50"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {activeTab === 'dashboard' && (
            <DashboardPage
              data={dashboard}
              loading={loading}
              lang={lang}
              currency={currency}
              onAddProduct={() => {
                setEditingProduct(null);
                setFormOpen(true);
              }}
              onSelectProduct={(id) => setDetailProductId(id)}
              onGoToProducts={() => setActiveTab('products')}
            />
          )}

          {activeTab === 'products' && (
            <ProductsPage
              products={products}
              categories={categories}
              loading={loading}
              lang={lang}
              currency={currency}
              onAddProduct={() => {
                setEditingProduct(null);
                setFormOpen(true);
              }}
              onEditProduct={(prod) => {
                setEditingProduct(prod);
                setFormOpen(true);
              }}
              onSelectProduct={(id) => setDetailProductId(id)}
              onRefresh={refreshData}
              onToast={showToast}
            />
          )}

          {activeTab === 'inventory' && (
            <InventoryPage
              products={products}
              lang={lang}
              currency={currency}
              onRefresh={refreshData}
              onSelectProduct={(id) => setDetailProductId(id)}
              onToast={showToast}
            />
          )}

          {activeTab === 'alerts' && settings && (
            <AlertsPage
              notifications={notifications}
              settings={settings}
              lang={lang}
              onRefreshNotifications={refreshData}
              onUpdateSettings={handleUpdateSettings}
              onSelectProduct={(id) => setDetailProductId(id)}
              onOpenSettings={navigateToSettingsSection}
              onTriggerAlarmPreview={() => {
                if (settings.soundEnabled) playAlertSound(settings.soundStyle);
                setAlarmModalOpen(true);
              }}
              onToast={showToast}
            />
          )}

          {activeTab === 'reports' && (
            <ReportsPage
              lang={lang}
              currency={currency}
              onSelectProduct={(id) => setDetailProductId(id)}
            />
          )}

          {activeTab === 'settings' && settings && authStatus && (
            <SettingsPage
              settings={settings}
              authStatus={authStatus}
              categories={categories}
              suppliers={suppliers}
              lang={lang}
              focusRequest={settingsFocus}
              onUpdateSettings={handleUpdateSettings}
              onRefreshAll={refreshData}
              onLockNow={() => setIsLocked(true)}
              onToast={showToast}
            />
          )}
        </main>

        {/* Fixed Mobile Bottom Navigation Bar */}
        <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 pb-safe no-print">
          <div className="grid grid-cols-5 h-16 items-center">
            {mobileBottomItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setActiveTab(item.key)}
                  className={`relative h-full flex flex-col items-center justify-center gap-0.5 transition-colors ${
                    active ? 'text-orange-600 dark:text-orange-400' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <div className="relative">
                    <Icon className="w-5 h-5" />
                    {typeof item.badge === 'number' && item.badge > 0 && (
                      <span className="absolute -top-1.5 -end-2 min-w-[16px] h-4 px-1 rounded-full bg-orange-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                        {item.badge > 99 ? '99+' : item.badge}
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] font-bold whitespace-nowrap">{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>

      {/* Add / Edit Product Modal */}
      <ProductFormModal
        open={formOpen}
        lang={lang}
        currency={currency}
        categories={categories}
        editProduct={editingProduct}
        onSaved={async (_prod, isEdit) => {
          showToast(isEdit ? t.products.updatedSuccess : t.products.createdSuccess);
          await refreshData();
        }}
        onClose={() => {
          setFormOpen(false);
          setEditingProduct(null);
        }}
      />

      {/* Product Details & Batches Modal */}
      <ProductDetailModal
        productId={detailProductId}
        lang={lang}
        currency={currency}
        onEditProduct={(prod) => {
          setEditingProduct(prod);
          setFormOpen(true);
        }}
        onDeletedProduct={async () => {
          showToast(t.products.deletedSuccess);
          await refreshData();
        }}
        onRefresh={refreshData}
        onClose={() => setDetailProductId(null)}
        onToast={showToast}
      />

      {/* Pre-Expiry Alarm Modal */}
      <PreExpiryAlarmModal
        open={alarmModalOpen}
        lang={lang}
        leadDays={settings?.alarmLeadDays ?? 7}
        urgentProducts={urgentAlarmProducts}
        onSelectProduct={(id) => setDetailProductId(id)}
        onSnooze={() => {
          setSnoozedUntil(Date.now() + 15 * 60 * 1000);
          setAlarmModalOpen(false);
        }}
        onDismissToday={async () => {
          setAlarmModalOpen(false);
          const todayLocal = new Date().toLocaleDateString('en-CA');
          await handleUpdateSettings({ alarmLastTriggeredDate: todayLocal });
        }}
      />

      {/* Notification Browser Settings Guide */}
      <PermissionGuideModal
        open={notifGuideOpen}
        mode="notifications"
        lang={lang}
        onRetry={handleActivateNotifPermission}
        onOpenAppSettings={() => {
          setNotifGuideOpen(false);
          navigateToSettingsSection('notifications');
        }}
        onClose={() => setNotifGuideOpen(false)}
      />

      {/* Toast Notification */}
      {toast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-bold shadow-xl flex items-center gap-2 max-w-[90vw]">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 dark:text-emerald-600 shrink-0" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
