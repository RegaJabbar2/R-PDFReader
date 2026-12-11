import React, {useEffect, useRef, useState} from 'react';
import {
  Camera,
  FilePlus2,
  ImagePlus,
  RotateCw,
  ScanLine,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {TranslationStrings} from '../i18n/translations';
import type {ScanFilter, ScannedPage} from '../types/pdf';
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
  const [scannedPages, setScannedPages] = useState<ScannedPage[]>([]);
  const [activeFilter, setActiveFilter] = useState<ScanFilter>('document_bw');
  const [docName, setDocName] = useState(`${t.scanDocumentName}_${new Date().toISOString().slice(0, 10)}`);
  const [isGenerating, setIsGenerating] = useState(false);

  useEffect(() => {
    let active = true;
    const startCamera = async () => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        if (active) setCameraFailed(true);
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {facingMode: {ideal: 'environment'}},
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((tr) => tr.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }
        setCameraReady(true);
        setCameraFailed(false);
      } catch {
        if (active) setCameraFailed(true);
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
  }, []);

  const addRawDataUrl = async (rawUrl: string) => {
    const processed = await processScannedImage(rawUrl, activeFilter, 0);
    const id = `scan-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setScannedPages((prev) => [
      ...prev,
      {
        id,
        originalDataUrl: rawUrl,
        processedDataUrl: processed,
        filter: activeFilter,
        rotation: 0,
      },
    ]);
  };

  const handleCaptureCamera = async () => {
    const video = videoRef.current;
    if (!video || !cameraReady || video.videoWidth === 0) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    await addRawDataUrl(canvas.toDataURL('image/jpeg', 0.92));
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
    const updated = await Promise.all(
      scannedPages.map(async (p) => ({
        ...p,
        filter,
        processedDataUrl: await processScannedImage(p.originalDataUrl, filter, p.rotation),
      })),
    );
    setScannedPages(updated);
  };

  const handleRotatePage = async (id: string) => {
    const updated = await Promise.all(
      scannedPages.map(async (p) => {
        if (p.id !== id) return p;
        const nextRot = (p.rotation + 90) % 360;
        return {
          ...p,
          rotation: nextRot,
          processedDataUrl: await processScannedImage(p.originalDataUrl, p.filter, nextRot),
        };
      }),
    );
    setScannedPages(updated);
  };

  const handleRemovePage = (id: string) => {
    setScannedPages((prev) => prev.filter((p) => p.id !== id));
  };

  const handleSaveAsPdf = async () => {
    if (scannedPages.length === 0 || isGenerating) return;
    setIsGenerating(true);
    try {
      const cleanName = (docName.trim() || t.scanDocumentName).replace(/\.pdf$/i, '') + '.pdf';
      const {bytes, sha256, pageCount} = await scannedPagesToPdf(scannedPages, cleanName);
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
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            <ImagePlus className="h-4 w-4" aria-hidden="true" />
            <span>{t.importPhoto}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleSampleScan()}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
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
              className={`h-full w-full object-cover ${cameraReady ? 'block' : 'hidden'}`}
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
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900 px-4 py-3 border-t border-slate-800">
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
              <div className="mt-3 grid grid-cols-2 gap-3 max-h-[340px] overflow-y-auto p-0.5">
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
                    <div className="flex items-center justify-between px-2 py-1.5 border-t border-slate-200 dark:border-slate-800">
                      <span className="text-xs font-medium tabular-nums text-slate-600 dark:text-slate-400">
                        #{index + 1}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleRotatePage(page.id)}
                          aria-label={`${t.rotatePage} ${index + 1}`}
                          className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800"
                        >
                          <RotateCw className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemovePage(page.id)}
                          aria-label={`${t.removePage} ${index + 1}`}
                          className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-4 space-y-3 border-t border-slate-200 dark:border-slate-800 pt-3">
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
