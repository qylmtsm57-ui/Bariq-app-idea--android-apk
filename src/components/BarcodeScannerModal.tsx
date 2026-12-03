import React, { useEffect, useRef, useState } from 'react';
import { BrowserMultiFormatReader, IScannerControls } from '@zxing/browser';
import { BarcodeFormat, DecodeHintType } from '@zxing/library';
import { Camera, Flashlight, RefreshCw, ScanBarcode, X } from 'lucide-react';
import { Language } from '../types';
import { playAlertSound } from '../utils/sound';

interface BarcodeScannerModalProps {
  open: boolean;
  lang: Language;
  onDetected: (code: string) => void;
  onClose: () => void;
}

export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({
  open,
  lang,
  onDetected,
  onClose,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const detectedOnceRef = useRef(false);
  const onDetectedRef = useRef(onDetected);
  const onCloseRef = useRef(onClose);
  onDetectedRef.current = onDetected;
  onCloseRef.current = onClose;

  const [cameraError, setCameraError] = useState('');
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [requestedDeviceId, setRequestedDeviceId] = useState<string>('');
  const activeDeviceIdRef = useRef<string>('');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const [scanningStatus, setScanningStatus] = useState('');

  useEffect(() => {
    if (!open) {
      setRequestedDeviceId('');
      activeDeviceIdRef.current = '';
      return;
    }
    detectedOnceRef.current = false;
    setTorchOn(false);
    setTorchSupported(false);
    setCameraError('');
    setManualCode('');
    setScanningStatus(lang === 'ar' ? 'وجّه الكاميرا نحو الباركود...' : 'Point camera at barcode...');

    let cancelled = false;
    let nativeTimer: number | null = null;

    const hints = new Map();
    hints.set(DecodeHintType.POSSIBLE_FORMATS, [
      BarcodeFormat.EAN_13,
      BarcodeFormat.EAN_8,
      BarcodeFormat.UPC_A,
      BarcodeFormat.UPC_E,
      BarcodeFormat.CODE_128,
      BarcodeFormat.CODE_39,
      BarcodeFormat.ITF,
      BarcodeFormat.QR_CODE,
    ]);
    hints.set(DecodeHintType.TRY_HARDER, true);

    const reader = new BrowserMultiFormatReader(hints, {
      delayBetweenScanAttempts: 180,
      delayBetweenScanSuccess: 500,
    });

    const handleSuccess = (code: string) => {
      if (cancelled || detectedOnceRef.current) return;
      detectedOnceRef.current = true;
      try {
        navigator.vibrate?.(80);
      } catch {
        // ignore
      }
      playAlertSound('chime');
      onDetectedRef.current(code);
      onCloseRef.current();
    };

    async function initScanner() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setCameraError(
            lang === 'ar'
              ? 'الكاميرا غير مدعومة في هذا المتصفح، يمكنك إدخال الباركود يدوياً.'
              : 'Camera is not supported in this browser; enter barcode manually below.'
          );
          return;
        }

        const constraints: MediaStreamConstraints = {
          video: requestedDeviceId
            ? { deviceId: { exact: requestedDeviceId }, width: { ideal: 1280 }, height: { ideal: 720 } }
            : { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        };

        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;

        const videoTrack = stream.getVideoTracks()[0];
        if (videoTrack) {
          const settings = videoTrack.getSettings?.();
          if (settings?.deviceId) {
            activeDeviceIdRef.current = settings.deviceId;
          }
          const caps = (videoTrack.getCapabilities?.() || {}) as any;
          if (caps.torch) setTorchSupported(true);
          if (Array.isArray(caps.focusMode) && caps.focusMode.includes('continuous')) {
            try {
              await videoTrack.applyConstraints({ advanced: [{ focusMode: 'continuous' } as any] });
            } catch {
              // ignore unsupported focus constraint
            }
          }
        }

        // Enumerate cameras once permission is granted (without triggering re-init)
        try {
          const devs = await BrowserMultiFormatReader.listVideoInputDevices();
          if (!cancelled) {
            setDevices(devs);
            if (!activeDeviceIdRef.current && devs.length > 0) {
              const backCam = devs.find((d) => /back|rear|environment/i.test(d.label));
              activeDeviceIdRef.current = (backCam || devs[0]).deviceId;
            }
          }
        } catch {
          // ignore enumeration errors
        }

        if (videoRef.current) {
          controlsRef.current = await reader.decodeFromStream(stream, videoRef.current, (result) => {
            if (result && result.getText()) {
              handleSuccess(result.getText());
            }
          });
        }

        // Also run native BarcodeDetector if supported for extra speed
        const BarcodeDetectorCls = (window as any).BarcodeDetector;
        if (BarcodeDetectorCls && videoRef.current) {
          const detector = new BarcodeDetectorCls({
            formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf', 'qr_code'],
          });
          const nativeLoop = async () => {
            if (cancelled || detectedOnceRef.current || !videoRef.current) return;
            try {
              if (videoRef.current.readyState >= 2) {
                const codes = await detector.detect(videoRef.current);
                if (codes.length > 0 && codes[0].rawValue) {
                  handleSuccess(codes[0].rawValue);
                  return;
                }
              }
            } catch {
              // ignore
            }
            nativeTimer = window.setTimeout(nativeLoop, 250);
          };
          nativeTimer = window.setTimeout(nativeLoop, 300);
        }
      } catch {
        if (!cancelled) {
          setCameraError(
            lang === 'ar'
              ? 'تعذر الوصول إلى الكاميرا. امنح صلاحية الكاميرا أو أدخل الباركود يدوياً.'
              : 'Camera access denied or unavailable. Grant camera permission or enter code manually.'
          );
        }
      }
    }

    initScanner();

    return () => {
      cancelled = true;
      if (nativeTimer) window.clearTimeout(nativeTimer);
      try {
        controlsRef.current?.stop();
      } catch {
        // ignore
      }
      controlsRef.current = null;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
    };
  }, [open, requestedDeviceId, lang]);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({ advanced: [{ torch: next } as any] });
      setTorchOn(next);
    } catch {
      // ignore
    }
  };

  const switchCamera = () => {
    if (devices.length < 2) return;
    const currentId = requestedDeviceId || activeDeviceIdRef.current;
    const idx = devices.findIndex((d) => d.deviceId === currentId);
    const next = devices[(idx + 1) % devices.length];
    if (next) setRequestedDeviceId(next.deviceId);
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
            <ScanBarcode className="w-4 h-4 text-orange-600" />
            <span>{lang === 'ar' ? 'مسح الباركود بالكاميرا' : 'Camera Barcode Scanner'}</span>
          </div>
          <div className="flex items-center gap-1">
            {torchSupported && (
              <button
                type="button"
                onClick={toggleTorch}
                className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                  torchOn ? 'bg-orange-100 text-orange-600' : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
                title={lang === 'ar' ? 'الفلاش' : 'Flashlight'}
              >
                <Flashlight className="w-4 h-4" />
              </button>
            )}
            {devices.length > 1 && (
              <button
                type="button"
                onClick={switchCamera}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                title={lang === 'ar' ? 'تبديل الكاميرا' : 'Switch Camera'}
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-4 space-y-4">
          <div className="relative aspect-video rounded-xl bg-slate-900 overflow-hidden flex items-center justify-center border border-slate-700">
            {cameraError ? (
              <div className="p-4 text-center text-xs text-slate-300 space-y-2">
                <Camera className="w-8 h-8 mx-auto text-slate-400" />
                <p>{cameraError}</p>
              </div>
            ) : (
              <>
                <video ref={videoRef} playsInline muted autoPlay className="w-full h-full object-cover" />
                <div className="absolute inset-x-8 inset-y-6 border-2 border-orange-500/80 rounded-xl pointer-events-none flex items-center">
                  <div className="w-full h-0.5 bg-red-500/80 shadow-[0_0_8px_rgba(239,68,68,0.8)]" />
                </div>
                <div className="absolute bottom-2 inset-x-0 text-center">
                  <span className="px-2.5 py-1 rounded-lg bg-slate-950/70 text-[11px] font-semibold text-white">
                    {scanningStatus}
                  </span>
                </div>
              </>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (manualCode.trim()) {
                onDetected(manualCode.trim());
                onClose();
              }
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder={lang === 'ar' ? 'أو أدخل رقم الباركود يدوياً...' : 'Or enter barcode manually...'}
              className="flex-1 min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono-code text-slate-900 dark:text-slate-100"
            />
            <button
              type="submit"
              className="min-h-[44px] px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold whitespace-nowrap"
            >
              {lang === 'ar' ? 'تطبيق' : 'Apply'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
