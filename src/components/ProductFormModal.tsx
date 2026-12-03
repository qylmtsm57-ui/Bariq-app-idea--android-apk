import React, { useEffect, useRef, useState } from 'react';
import { AlarmClock, Bell, Calculator, Camera, ScanBarcode, Upload, X } from 'lucide-react';
import { getDict } from '../i18n';
import { Language, Product, ProductCategory } from '../types';
import { api } from '../utils/api';
import { BarcodeScannerModal } from './BarcodeScannerModal';
import { InteractiveCalendar } from './InteractiveCalendar';
import { NumericKeypadModal } from './NumericKeypadModal';
import { ProductImage } from './ProductImage';

interface ProductFormModalProps {
  open: boolean;
  lang: Language;
  currency: string;
  categories: ProductCategory[];
  editProduct?: Product | null;
  onSaved: (product: Product, isEdit: boolean) => void;
  onClose: () => void;
}

export const ProductFormModal: React.FC<ProductFormModalProps> = ({
  open,
  lang,
  currency,
  categories,
  editProduct,
  onSaved,
  onClose,
}) => {
  const t = getDict(lang);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [barcode, setBarcode] = useState('');
  const [categoryId, setCategoryId] = useState<string>('');
  const [imageUrl, setImageUrl] = useState('');
  const [purchasePrice, setPurchasePrice] = useState('0');
  const [sellingPrice, setSellingPrice] = useState('0');
  const [minStockThreshold, setMinStockThreshold] = useState(5);
  const [unit, setUnit] = useState('قطعة');
  const [storageLocation, setStorageLocation] = useState('');
  const [notes, setNotes] = useState('');
  const [alertsEnabled, setAlertsEnabled] = useState(true);
  const [preAlertMonths, setPreAlertMonths] = useState('');
  const [preAlertDays, setPreAlertDays] = useState('');

  // Initial batch fields (when creating new product)
  const [batchNumber, setBatchNumber] = useState('');
  const [quantity, setQuantity] = useState(10);
  const [productionDate, setProductionDate] = useState('');
  const [expiryDate, setExpiryDate] = useState('');

  const [scannerOpen, setScannerOpen] = useState(false);
  const [keypadTarget, setKeypadTarget] = useState<'qty' | 'minStock' | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError('');
    if (editProduct) {
      setName(editProduct.name);
      setSku(editProduct.sku);
      setBarcode(editProduct.barcode || '');
      setCategoryId(editProduct.categoryId ? String(editProduct.categoryId) : '');
      setImageUrl(editProduct.imageUrl || '');
      setPurchasePrice(String(editProduct.purchasePrice));
      setSellingPrice(String(editProduct.sellingPrice));
      setMinStockThreshold(editProduct.minStockThreshold);
      setUnit(editProduct.unit || 'قطعة');
      setStorageLocation(editProduct.storageLocation || '');
      setNotes(editProduct.notes || '');
      setAlertsEnabled(editProduct.alertsEnabled);
      setPreAlertMonths(editProduct.preAlertMonths ? String(editProduct.preAlertMonths) : '');
      setPreAlertDays(editProduct.preAlertDays ? String(editProduct.preAlertDays) : '');
    } else {
      const today = new Date();
      const plus30 = new Date(today.getTime() + 30 * 24 * 60 * 60 * 1000);
      const localToday = today.toLocaleDateString('en-CA');
      const localPlus30 = plus30.toLocaleDateString('en-CA');
      setName('');
      setSku(`FS-${Math.floor(1000 + Math.random() * 9000)}`);
      setBarcode('');
      setCategoryId(categories[0] ? String(categories[0].id) : '');
      setImageUrl('');
      setPurchasePrice('10');
      setSellingPrice('15');
      setMinStockThreshold(5);
      setUnit(lang === 'ar' ? 'قطعة' : 'pcs');
      setStorageLocation('');
      setNotes('');
      setAlertsEnabled(true);
      setPreAlertMonths('');
      setPreAlertDays('');
      setBatchNumber(`B-${localToday.slice(2).replace(/-/g, '')}`);
      setQuantity(12);
      setProductionDate(localToday);
      setExpiryDate(localPlus30);
    }
  }, [open, editProduct, categories, lang]);

  if (!open) return null;

  const handleImageFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const dataUrl = reader.result;
      const img = new Image();
      img.onload = () => {
        const maxDim = 800;
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, w, h);
          setImageUrl(canvas.toDataURL('image/jpeg', 0.82));
        } else {
          setImageUrl(dataUrl);
        }
      };
      img.onerror = () => setImageUrl(dataUrl);
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!name.trim()) {
      setError(t.products.validationName);
      return;
    }
    const pPrice = Number(purchasePrice);
    const sPrice = Number(sellingPrice);
    if (Number.isNaN(pPrice) || Number.isNaN(sPrice) || pPrice < 0 || sPrice < 0 || quantity < 0) {
      setError(t.products.validationPrices);
      return;
    }
    if (!editProduct && !expiryDate) {
      setError(t.products.validationExpiry);
      return;
    }

    const pMonths = Math.max(0, Math.floor(Number(preAlertMonths) || 0));
    const pDays = Math.max(0, Math.floor(Number(preAlertDays) || 0));

    setSaving(true);
    try {
      if (editProduct) {
        const updated = await api.updateProduct(editProduct.id, {
          name: name.trim(),
          sku: sku.trim(),
          barcode: barcode.trim(),
          categoryId: categoryId ? Number(categoryId) : null,
          imageUrl,
          purchasePrice: pPrice,
          sellingPrice: sPrice,
          minStockThreshold,
          unit: unit.trim() || 'قطعة',
          storageLocation: storageLocation.trim(),
          notes: notes.trim(),
          alertsEnabled,
          preAlertMonths: pMonths,
          preAlertDays: pDays,
        });
        onSaved(updated, true);
      } else {
        const created = await api.createProduct({
          name: name.trim(),
          sku: sku.trim(),
          barcode: barcode.trim(),
          categoryId: categoryId ? Number(categoryId) : null,
          imageUrl,
          purchasePrice: pPrice,
          sellingPrice: sPrice,
          minStockThreshold,
          unit: unit.trim() || 'قطعة',
          storageLocation: storageLocation.trim(),
          notes: notes.trim(),
          alertsEnabled,
          preAlertMonths: pMonths,
          preAlertDays: pDays,
          initialBatch: {
            batchNumber: batchNumber.trim(),
            quantity,
            productionDate,
            expiryDate,
            storageLocation: storageLocation.trim(),
          },
        });
        onSaved(created, false);
      }
      onClose();
    } catch (err: any) {
      setError(err.message || 'Error saving product');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto">
      <div className="w-full sm:max-w-2xl max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            {editProduct ? t.products.editTitle : t.products.addTitle}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto p-5 space-y-5">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-xs font-semibold text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          {/* Product Image Upload / Camera */}
          <div className="flex flex-wrap items-center gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
            <ProductImage src={imageUrl} alt={name || 'Product'} className="w-20 h-20 rounded-2xl" />
            <div className="flex-1 min-w-[200px] space-y-2">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">{t.products.image}</div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleImageFile}
                />
                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={handleImageFile}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5 text-blue-600" />
                  <span>{t.products.uploadImage}</span>
                </button>
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
                >
                  <Camera className="w-3.5 h-3.5 text-orange-600" />
                  <span>{t.products.captureCamera}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Basic Info */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {lang === 'ar' ? 'اسم المنتج' : 'Product Name'} <span className="text-orange-600">*</span>
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={lang === 'ar' ? 'مثال: حليب طازج 1 لتر' : 'e.g. Fresh Whole Milk 1L'}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {t.products.category}
              </label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100"
              >
                <option value="">—</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {lang === 'ar' ? c.nameAr : c.nameEn}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {t.products.sku}
              </label>
              <input
                type="text"
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono-code text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {t.products.barcode}
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={barcode}
                  onChange={(e) => setBarcode(e.target.value)}
                  placeholder="6281001100014"
                  className="flex-1 min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono-code text-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={() => setScannerOpen(true)}
                  className="min-h-[44px] px-3 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/60 inline-flex items-center gap-1.5 text-xs font-bold shrink-0"
                >
                  <ScanBarcode className="w-4 h-4" />
                  <span className="hidden sm:inline">{t.products.scanBarcode}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Pricing & Threshold */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {t.products.purchasePrice} ({currency})
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={purchasePrice}
                onChange={(e) => setPurchasePrice(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm tabular-nums text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {t.products.sellingPrice} ({currency})
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={sellingPrice}
                onChange={(e) => setSellingPrice(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm tabular-nums text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {t.products.unit}
              </label>
              <input
                type="text"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {t.products.minStock}
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min="0"
                  value={minStockThreshold}
                  onChange={(e) => setMinStockThreshold(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm tabular-nums text-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={() => setKeypadTarget('minStock')}
                  className="min-h-[44px] px-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
                  title={t.products.useKeypad}
                >
                  <Calculator className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Initial Batch Section (only on create; edit batches in ProductDetailModal) */}
          {!editProduct && (
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-4">
              <div className="text-xs font-bold text-blue-700 dark:text-blue-400">
                {lang === 'ar' ? 'بيانات الدفعة الأولى وتاريخ الصلاحية' : 'Initial Batch & Expiry Schedule'}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    {t.products.batchNumber}
                  </label>
                  <input
                    type="text"
                    value={batchNumber}
                    onChange={(e) => setBatchNumber(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono-code text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    {t.products.quantity} <span className="text-orange-600">*</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min="0"
                      value={quantity}
                      onChange={(e) => setQuantity(Math.max(0, Number(e.target.value) || 0))}
                      className="flex-1 min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => setKeypadTarget('qty')}
                      className="min-h-[44px] px-3 rounded-xl bg-orange-50 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300 hover:bg-orange-100 dark:hover:bg-orange-900/60 inline-flex items-center gap-1.5 text-xs font-bold shrink-0"
                    >
                      <Calculator className="w-4 h-4" />
                      <span>{t.products.useKeypad}</span>
                    </button>
                  </div>
                </div>

                <InteractiveCalendar
                  label={t.products.productionDate}
                  value={productionDate}
                  onChange={setProductionDate}
                  lang={lang}
                  showPresets={false}
                />

                <InteractiveCalendar
                  label={t.products.expiryDate}
                  value={expiryDate}
                  onChange={setExpiryDate}
                  lang={lang}
                  required
                  showPresets
                />
              </div>
            </div>
          )}

          {/* Storage, Notes & Alert Toggle */}
          <div className="space-y-4 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {t.products.storageLocation}
              </label>
              <input
                type="text"
                value={storageLocation}
                onChange={(e) => setStorageLocation(e.target.value)}
                placeholder={lang === 'ar' ? 'مثال: ثلاجة 1 - الرف الثاني' : 'e.g. Chiller 1 - Shelf B'}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {t.products.notes}
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <label className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 cursor-pointer">
              <div className="flex items-center gap-2.5 text-sm font-semibold text-slate-800 dark:text-slate-200">
                <Bell className="w-4 h-4 text-orange-600" />
                <span>{t.products.alertsEnabled}</span>
              </div>
              <input
                type="checkbox"
                checked={alertsEnabled}
                onChange={(e) => setAlertsEnabled(e.target.checked)}
                className="w-5 h-5 accent-orange-600 rounded cursor-pointer"
              />
            </label>

            {/* Optional Per-Product Pre-Expiry Alarm (Months & Days) */}
            <div
              className={`p-3.5 rounded-xl border space-y-3 transition-opacity ${
                alertsEnabled
                  ? 'bg-orange-50/40 dark:bg-orange-950/20 border-orange-200 dark:border-orange-900/60'
                  : 'bg-slate-50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800 opacity-60'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-200">
                  <AlarmClock className="w-4 h-4 text-orange-600 shrink-0" />
                  <span>
                    {lang === 'ar'
                      ? 'منبه الصلاحيات (تنبيه مسبق - اختياري)'
                      : 'Pre-Expiry Alarm (Lead Alert - Optional)'}
                  </span>
                </div>
                {(Number(preAlertMonths) > 0 || Number(preAlertDays) > 0) && (
                  <button
                    type="button"
                    onClick={() => {
                      setPreAlertMonths('');
                      setPreAlertDays('');
                    }}
                    className="text-[11px] font-semibold text-slate-500 hover:text-orange-600"
                  >
                    {lang === 'ar' ? 'مسح' : 'Clear'}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    {lang === 'ar' ? 'تحديد الشهور' : 'Months'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="60"
                    disabled={!alertsEnabled}
                    value={preAlertMonths}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === '') setPreAlertMonths('');
                      else setPreAlertMonths(String(Math.max(0, Math.min(60, Math.floor(Number(val) || 0)))));
                    }}
                    placeholder="0"
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    {lang === 'ar' ? 'تحديد الأيام' : 'Days'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="365"
                    disabled={!alertsEnabled}
                    value={preAlertDays}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === '') setPreAlertDays('');
                      else setPreAlertDays(String(Math.max(0, Math.min(365, Math.floor(Number(val) || 0)))));
                    }}
                    placeholder="0"
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {Number(preAlertMonths) > 0 || Number(preAlertDays) > 0
                  ? lang === 'ar'
                    ? `سيبدأ التنبيه المسبق قبل الانتهاء بـ ${Number(preAlertMonths) || 0} شهر و ${Number(preAlertDays) || 0} يوم.`
                    : `Pre-alert starts ${Number(preAlertMonths) || 0} month(s) and ${Number(preAlertDays) || 0} day(s) before expiry.`
                  : lang === 'ar'
                  ? 'اختياري: حدد عدد الأشهر أو الأيام للتنبيه المسبق قبل انتهاء صلاحية هذا المنتج.'
                  : 'Optional: set months and/or days for a custom pre-expiry alarm on this product.'}
              </p>
            </div>
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {t.products.cancel}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] px-6 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-60 text-white text-sm font-bold transition-colors"
            >
              {saving ? t.common.loading : editProduct ? t.products.update : t.products.save}
            </button>
          </div>
        </form>
      </div>

      <BarcodeScannerModal
        open={scannerOpen}
        lang={lang}
        onDetected={(code) => setBarcode(code)}
        onClose={() => setScannerOpen(false)}
      />

      <NumericKeypadModal
        open={keypadTarget !== null}
        initialValue={keypadTarget === 'qty' ? quantity : minStockThreshold}
        title={keypadTarget === 'qty' ? t.products.quantity : t.products.minStock}
        lang={lang}
        onConfirm={(val) => {
          if (keypadTarget === 'qty') setQuantity(val);
          else if (keypadTarget === 'minStock') setMinStockThreshold(val);
        }}
        onClose={() => setKeypadTarget(null)}
      />
    </div>
  );
};
