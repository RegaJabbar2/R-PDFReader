import React, {useEffect, useRef, useState} from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  FilePlus2,
  Flashlight,
  ImagePlus,
  RefreshCw,
  RotateCw,
  ScanLine,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {TranslationStrings} from '../i18n/translations';
import type {ScanFilter, ScannedPage, ScanPaperSize, ScanQuality} from '../types/pdf';
import {
  createSampleScanDataUrl,
  processScannedImage,
  scannedPagesToPdf,
} from '../utils/pdfEngine';

interface ScanViewProps {
  t: TranslationStrings;
  onPdfCreated: (name: string, bytes: Uint8Array, sha256: string, pageCount: number) => void;
}

export const ScanView: React.FC<ScanViewProps> = ({t, onPdfCreated}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [cameraReady, setCameraReady] = useState(false);
  const [cameraFailed, setCameraFailed] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [torchAvailable, setTorchAvailable] = useState(false);
  const [torchEnabled, setTorchEnabled] = useState(false);
  const [focusPulse, setFocusPulse] = useState(false);
  const [scannedPages, setScannedPages] = useState<ScannedPage[]>([]);
  const [activeFilter, setActiveFilter] = useState<ScanFilter>('document_bw');
  const [scanQuality, setScanQuality] = useState<ScanQuality>('hd');
  const [brightness, setBrightness] = useState(0);
  const [contrast, setContrast] = useState(12);
  const [trimPercent, setTrimPercent] = useState(0);
  const [paperSize, setPaperSize] = useState<ScanPaperSize>('auto');
  const [docName, setDocName] = useState(`${t.scanDocumentName}_${new Date().toISOString().slice(0, 10)}`);
  const [isGenerating, setIsGenerating] = useState(false);

  useEffect(() => {
    let active = true;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }

    const startCamera = async () => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        if (active) setCameraFailed(true);
        return;
      }
      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: {ideal: facingMode},
              width: {ideal: 3840, min: 1280},
              height: {ideal: 2160, min: 720},
            },
            audio: false,
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {facingMode: {ideal: facingMode}},
            audio: false,
          });
        }

        if (!active) {
          stream.getTracks().forEach((tr) => tr.stop());
          return;
        }
        streamRef.current = stream;

        const videoTrack = stream.getVideoTracks()[0];
        if (videoTrack && typeof videoTrack.getCapabilities === 'function') {
          const caps = videoTrack.getCapabilities() as MediaTrackCapabilities & {
            width?: {max?: number};
            height?: {max?: number};
            focusMode?: string[];
            torch?: boolean;
          };
          setTorchAvailable(Boolean(caps.torch));
          setTorchEnabled(false);
          const nextConstraints: MediaTrackConstraints = {};
          if (caps.width?.max && caps.height?.max) {
            nextConstraints.width = {ideal: caps.width.max};
            nextConstraints.height = {ideal: caps.height.max};
          }
          if (caps.focusMode?.includes('continuous')) {
            (nextConstraints as Record<string, unknown>).focusMode = 'continuous';
          }
          if (Object.keys(nextConstraints).length > 0) {
            await videoTrack.applyConstraints(nextConstraints).catch(() => undefined);
          }
        } else {
          setTorchAvailable(false);
          setTorchEnabled(false);
        }

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }
        setCameraReady(true);
        setCameraFailed(false);
      } catch {
        if (active) {
          setCameraReady(false);
          setCameraFailed(true);
          setTorchAvailable(false);
          setTorchEnabled(false);
        }
      }
    };

    void startCamera();
    return () => {
      active = false;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((tr) => tr.stop());
        streamRef.current = null;
      }
    };
  }, [facingMode]);

  const handleToggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || !torchAvailable) return;
    const next = !torchEnabled;
    try {
      await track.applyConstraints({
        advanced: [{torch: next} as MediaTrackConstraintSet],
      });
      setTorchEnabled(next);
    } catch {
      // Hardware may disallow torch in current camera state
    }
  };

  const handleTapToFocus = async () => {
    if (!cameraReady) return;
    setFocusPulse(true);
    window.setTimeout(() => setFocusPulse(false), 650);
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || typeof track.getCapabilities !== 'function') return;
    const caps = track.getCapabilities() as MediaTrackCapabilities & {focusMode?: string[]};
    if (caps.focusMode?.includes('single-shot')) {
      await track
        .applyConstraints({advanced: [{focusMode: 'single-shot'} as MediaTrackConstraintSet]})
        .catch(() => undefined);
    }
    if (caps.focusMode?.includes('continuous')) {
      window.setTimeout(() => {
        void track
          .applyConstraints({advanced: [{focusMode: 'continuous'} as MediaTrackConstraintSet]})
          .catch(() => undefined);
      }, 450);
    }
  };

  const reprocessAll = async (
    pages: ScannedPage[],
    nextFilter: ScanFilter,
    nextBrightness: number,
    nextContrast: number,
    nextTrim: number,
    nextQuality: ScanQuality = scanQuality,
  ) => {
    const updated = await Promise.all(
      pages.map(async (p) => ({
        ...p,
        filter: nextFilter,
        quality: nextQuality,
        brightness: nextBrightness,
        contrast: nextContrast,
        trimPercent: nextTrim,
        processedDataUrl: await processScannedImage(
          p.originalDataUrl,
          nextFilter,
          p.rotation,
          nextBrightness,
          nextContrast,
          nextTrim,
          nextQuality,
        ),
      })),
    );
    setScannedPages(updated);
  };

  const addRawDataUrl = async (rawUrl: string) => {
    const processed = await processScannedImage(
      rawUrl,
      activeFilter,
      0,
      brightness,
      contrast,
      trimPercent,
      scanQuality,
    );
    const id = `scan-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setScannedPages((prev) => [
      ...prev,
      {
        id,
        originalDataUrl: rawUrl,
        processedDataUrl: processed,
        filter: activeFilter,
        quality: scanQuality,
        rotation: 0,
        brightness,
        contrast,
        trimPercent,
      },
    ]);
  };

  const blobToDataUrl = (blob: Blob): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') resolve(reader.result);
        else reject(new Error('Failed to read captured photo'));
      };
      reader.onerror = () => reject(new Error('Failed to read captured photo'));
      reader.readAsDataURL(blob);
    });

  const handleCaptureCamera = async () => {
    const video = videoRef.current;
    if (!cameraReady) return;

    // Prefer native hardware full-resolution still photo via ImageCapture when available
    const track = streamRef.current?.getVideoTracks()[0];
    const ImageCaptureCtor = (
      window as unknown as {
        ImageCapture?: new (track: MediaStreamTrack) => {
          takePhoto: () => Promise<Blob>;
        };
      }
    ).ImageCapture;

    if (track && ImageCaptureCtor) {
      try {
        const capturer = new ImageCaptureCtor(track);
        const photoBlob = await capturer.takePhoto();
        if (photoBlob && photoBlob.size > 0) {
          const dataUrl = await blobToDataUrl(photoBlob);
          await addRawDataUrl(dataUrl);
          return;
        }
      } catch {
        // Fallback smoothly to full-resolution video frame capture
      }
    }

    if (!video || video.videoWidth === 0) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    await addRawDataUrl(canvas.toDataURL('image/jpeg', 0.98));
  };

  const handleSampleScan = async () => {
    const sampleUrl = await createSampleScanDataUrl();
    if (sampleUrl) await addRawDataUrl(sampleUrl);
  };

  const handleImportImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    Array.from(files).forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          void addRawDataUrl(reader.result);
        }
      };
      reader.readAsDataURL(file);
    });
    e.target.value = '';
  };

  const handleFilterChange = async (filter: ScanFilter) => {
    setActiveFilter(filter);
    await reprocessAll(scannedPages, filter, brightness, contrast, trimPercent, scanQuality);
  };

  const handleQualityChange = async (quality: ScanQuality) => {
    setScanQuality(quality);
    if (scannedPages.length > 0) {
      await reprocessAll(scannedPages, activeFilter, brightness, contrast, trimPercent, quality);
    }
  };

  const handleRotatePage = async (id: string) => {
    const updated = await Promise.all(
      scannedPages.map(async (p) => {
        if (p.id !== id) return p;
        const nextRot = (p.rotation + 90) % 360;
        return {
          ...p,
          rotation: nextRot,
          processedDataUrl: await processScannedImage(
            p.originalDataUrl,
            p.filter,
            nextRot,
            p.brightness ?? brightness,
            p.contrast ?? contrast,
            p.trimPercent ?? trimPercent,
            p.quality ?? scanQuality,
          ),
        };
      }),
    );
    setScannedPages(updated);
  };

  const handleMovePage = (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= scannedPages.length) return;
    setScannedPages((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const handleRemovePage = (id: string) => {
    setScannedPages((prev) => prev.filter((p) => p.id !== id));
  };

  const handleSaveAsPdf = async () => {
    if (scannedPages.length === 0 || isGenerating) return;
    setIsGenerating(true);
    try {
      const cleanName = (docName.trim() || t.scanDocumentName).replace(/\.pdf$/i, '') + '.pdf';
      const {bytes, sha256, pageCount} = await scannedPagesToPdf(scannedPages, cleanName, paperSize);
      onPdfCreated(cleanName, bytes, sha256, pageCount);
      setScannedPages([]);
    } finally {
      setIsGenerating(false);
    }
  };

  const filterButtons: Array<{id: ScanFilter; label: string}> = [
    {id: 'document_bw', label: t.filterDocumentBw},
    {id: 'magic_color', label: t.filterMagicColor},
    {id: 'grayscale', label: t.filterGrayscale},
    {id: 'original', label: t.filterOriginal},
  ];

  const paperSizes: Array<{id: ScanPaperSize; label: string}> = [
    {id: 'auto', label: t.paperAuto},
    {id: 'a4', label: t.paperA4},
    {id: 'letter', label: t.paperLetter},
  ];

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pt-4 pb-24">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handleImportImage}
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
      />

      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          {t.scanTitle}
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          {torchAvailable && (
            <button
              type="button"
              onClick={() => void handleToggleTorch()}
              aria-pressed={torchEnabled}
              aria-label={t.flashToggle}
              className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                torchEnabled
                  ? 'border-[var(--accent-primary)] accent-bg text-white'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Flashlight className="h-4 w-4" aria-hidden="true" />
              <span>{t.flashToggle}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>{t.switchCamera}</span>
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <ImagePlus className="h-4 w-4" aria-hidden="true" />
            <span>{t.importPhoto}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleSampleScan()}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            <span>{t.useSampleScan}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Camera Viewfinder */}
        <div className="lg:col-span-7 overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-950">
          <div className="relative aspect-[4/3] w-full flex items-center justify-center bg-slate-900">
            <video
              ref={videoRef}
              playsInline
              muted
              onClick={() => void handleTapToFocus()}
              title={t.tapToFocusHint}
              className={`h-full w-full object-cover cursor-pointer ${cameraReady ? 'block' : 'hidden'}`}
            />

            {!cameraReady && (
              <div className="px-6 py-8 text-center">
                <ScanLine className="mx-auto h-10 w-10 text-slate-400" aria-hidden="true" />
                <p className="mt-3 text-sm font-semibold text-slate-100">
                  {cameraFailed ? t.cameraUnavailableTitle : t.scanTitle}
                </p>
                <p className="mx-auto mt-1.5 max-w-sm text-xs text-slate-400">
                  {t.cameraUnavailableDesc}
                </p>
              </div>
            )}

            {/* Document Alignment Framing Guides */}
            <div className="pointer-events-none absolute inset-6 border border-white/25 rounded-lg" />
            {focusPulse && (
              <div className="pointer-events-none absolute h-16 w-16 rounded-full border-2 border-amber-400 animate-ping" />
            )}
          </div>

          <div className="space-y-3 bg-slate-900 px-4 py-3 border-t border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {filterButtons.map((fb) => (
                  <button
                    key={fb.id}
                    type="button"
                    onClick={() => void handleFilterChange(fb.id)}
                    className={`min-h-[38px] rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      activeFilter === fb.id
                        ? 'accent-bg text-white'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {fb.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                disabled={!cameraReady}
                onClick={() => void handleCaptureCamera()}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl accent-bg px-4 py-2 text-sm font-semibold text-white disabled:opacity-40 transition-opacity whitespace-nowrap"
              >
                <Camera className="h-4 w-4" aria-hidden="true" />
                <span>{t.capturePage}</span>
              </button>
            </div>

            {/* Brightness, Contrast & Edge Trim controls */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1 border-t border-slate-800">
              <label className="flex items-center gap-2 text-xs text-slate-300">
                <span className="w-20 shrink-0">{t.brightnessLabel}</span>
                <input
                  type="range"
                  min={-50}
                  max={50}
                  step={5}
                  value={brightness}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setBrightness(val);
                    if (scannedPages.length > 0) {
                      void reprocessAll(scannedPages, activeFilter, val, contrast, trimPercent);
                    }
                  }}
                  className="flex-1 accent-[var(--accent-primary)]"
                />
                <span className="w-8 text-end tabular-nums text-slate-400">{brightness}</span>
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-300">
                <span className="w-20 shrink-0">{t.contrastLabel}</span>
                <input
                  type="range"
                  min={-40}
                  max={60}
                  step={5}
                  value={contrast}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setContrast(val);
                    if (scannedPages.length > 0) {
                      void reprocessAll(scannedPages, activeFilter, brightness, val, trimPercent);
                    }
                  }}
                  className="flex-1 accent-[var(--accent-primary)]"
                />
                <span className="w-8 text-end tabular-nums text-slate-400">{contrast}</span>
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-300">
                <span className="w-20 shrink-0">{t.trimEdgesLabel}</span>
                <input
                  type="range"
                  min={0}
                  max={12}
                  step={2}
                  value={trimPercent}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setTrimPercent(val);
                    if (scannedPages.length > 0) {
                      void reprocessAll(scannedPages, activeFilter, brightness, contrast, val);
                    }
                  }}
                  className="flex-1 accent-[var(--accent-primary)]"
                />
                <span className="w-8 text-end tabular-nums text-slate-400">{trimPercent}%</span>
              </label>
            </div>
          </div>
        </div>

        {/* Scanned Queue & Save as PDF */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t.scannedPagesCount} ({scannedPages.length})
            </h3>
            {scannedPages.length > 0 && (
              <button
                type="button"
                onClick={() => setScannedPages([])}
                className="min-h-[36px] rounded-lg px-2.5 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
              >
                {t.clearAllScans}
              </button>
            )}
          </div>

          {scannedPages.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              {t.cameraUnavailableDesc}
            </div>
          ) : (
            <>
              <div className="mt-3 grid grid-cols-2 gap-3 max-h-[360px] overflow-y-auto p-0.5">
                {scannedPages.map((page, index) => (
                  <div
                    key={page.id}
                    className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
                  >
                    <img
                      src={page.processedDataUrl}
                      alt={`${t.scannedPagesCount} ${index + 1}`}
                      className="aspect-[3/4] w-full object-contain bg-white"
                    />
                    <div className="flex items-center justify-between px-1.5 py-1 border-t border-slate-200 dark:border-slate-800">
                      <span className="text-[11px] font-medium tabular-nums text-slate-600 dark:text-slate-400 ps-1">
                        #{index + 1}
                      </span>
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          disabled={index === 0}
                          onClick={() => handleMovePage(index, -1)}
                          aria-label={`${t.moveLeft} ${index + 1}`}
                          className="min-h-[32px] min-w-[28px] inline-flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800 disabled:opacity-30"
                        >
                          <ChevronLeft className="h-3.5 w-3.5 rtl:rotate-180" />
                        </button>
                        <button
                          type="button"
                          disabled={index === scannedPages.length - 1}
                          onClick={() => handleMovePage(index, 1)}
                          aria-label={`${t.moveRight} ${index + 1}`}
                          className="min-h-[32px] min-w-[28px] inline-flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800 disabled:opacity-30"
                        >
                          <ChevronRight className="h-3.5 w-3.5 rtl:rotate-180" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleRotatePage(page.id)}
                          aria-label={`${t.rotatePage} ${index + 1}`}
                          className="min-h-[32px] min-w-[28px] inline-flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800"
                        >
                          <RotateCw className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemovePage(page.id)}
                          aria-label={`${t.removePage} ${index + 1}`}
                          className="min-h-[32px] min-w-[28px] inline-flex items-center justify-center rounded-lg text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-4 space-y-3 border-t border-slate-200 dark:border-slate-800 pt-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    {t.scanQualityLabel}
                  </span>
                  <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-slate-950">
                    {(
                      [
                        {id: 'hd', label: t.scanQualityHd},
                        {id: 'standard', label: t.scanQualityStandard},
                      ] as const
                    ).map((q) => (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => void handleQualityChange(q.id)}
                        className={`min-h-[30px] rounded-md px-2.5 text-xs font-medium transition-colors ${
                          scanQuality === q.id
                            ? 'accent-bg text-white'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {q.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    {t.paperSizeLabel}
                  </span>
                  <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-slate-950">
                    {paperSizes.map((ps) => (
                      <button
                        key={ps.id}
                        type="button"
                        onClick={() => setPaperSize(ps.id)}
                        className={`min-h-[30px] rounded-md px-2.5 text-xs font-medium transition-colors ${
                          paperSize === ps.id
                            ? 'accent-bg text-white'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {ps.label}
                      </button>
                    ))}
                  </div>
                </div>

                <input
                  type="text"
                  value={docName}
                  onChange={(e) => setDocName(e.target.value)}
                  aria-label={t.scanDocumentName}
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  disabled={isGenerating}
                  onClick={() => void handleSaveAsPdf()}
                  className="flex w-full min-h-[48px] items-center justify-center gap-2 rounded-xl accent-bg px-4 py-3 text-sm font-semibold text-white transition-colors disabled:opacity-50"
                >
                  <FilePlus2 className="h-4 w-4" aria-hidden="true" />
                  <span>{t.saveAsPdf}</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
