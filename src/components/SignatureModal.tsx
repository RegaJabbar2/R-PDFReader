import React, {useEffect, useRef, useState} from 'react';
import {Check, Eraser, ImagePlus, Lock, PenTool, Trash2, Type, X} from 'lucide-react';
import type {TranslationStrings} from '../i18n/translations';
import type {SavedSignature} from '../types/pdf';
import {hashPinSync} from '../utils/pdfGeometry';

interface SignatureModalProps {
  t: TranslationStrings;
  savedSignatures: SavedSignature[];
  defaultSignerName?: string;
  requirePin: boolean;
  signingPinHash: string | null;
  pinUnlocked: boolean;
  onUnlockPin: () => void;
  onDeleteSignature: (id: string) => void;
  onClose: () => void;
  onConfirmSignature: (payload: {
    dataUrl: string;
    signerName: string;
    signerTitle?: string;
    widthRatio: number;
    includeVerificationStamp: boolean;
    saveForReuse: boolean;
  }) => void;
}

export const SignatureModal: React.FC<SignatureModalProps> = ({
  t,
  savedSignatures,
  defaultSignerName = '',
  requirePin,
  signingPinHash,
  pinUnlocked,
  onUnlockPin,
  onDeleteSignature,
  onClose,
  onConfirmSignature,
}) => {
  const [pinEntry, setPinEntry] = useState('');
  const [pinError, setPinError] = useState(false);

  const [tab, setTab] = useState<'draw' | 'type' | 'upload' | 'saved'>('draw');
  const [inkColor, setInkColor] = useState('#111827');
  const [penWidth, setPenWidth] = useState<number>(4.2);
  const [signerName, setSignerName] = useState(defaultSignerName);
  const [signerTitle, setSignerTitle] = useState('');
  const [signatureWidthPct, setSignatureWidthPct] = useState(28);
  const [typedSignature, setTypedSignature] = useState('');
  const [uploadedDataUrl, setUploadedDataUrl] = useState<string | null>(null);
  const [includeStamp, setIncludeStamp] = useState(true);
  const [saveForReuse, setSaveForReuse] = useState(true);
  const [hasDrawn, setHasDrawn] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const isDrawingRef = useRef(false);
  const lastPointRef = useRef<{x: number; y: number} | null>(null);

  const needsPin = requirePin && Boolean(signingPinHash) && !pinUnlocked;

  useEffect(() => {
    if (tab !== 'draw' || needsPin) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  }, [tab, needsPin]);

  const handlePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (signingPinHash && hashPinSync(pinEntry.trim()) === signingPinHash) {
      setPinError(false);
      onUnlockPin();
    } else {
      setPinError(true);
    }
  };

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return {x: 0, y: 0};
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    isDrawingRef.current = true;
    const pt = getCanvasPoint(e);
    lastPointRef.current = pt;
    const ctx = canvasRef.current?.getContext('2d');
    if (ctx) {
      ctx.fillStyle = inkColor;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, penWidth * 0.45, 0, Math.PI * 2);
      ctx.fill();
    }
    setHasDrawn(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || !lastPointRef.current) return;
    const pt = getCanvasPoint(e);
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = penWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(lastPointRef.current.x, lastPointRef.current.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    lastPointRef.current = pt;
  };

  const handlePointerUp = () => {
    isDrawingRef.current = false;
    lastPointRef.current = null;
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    setHasDrawn(false);
  };

  const handleUploadImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxW = 560;
        const scale = Math.min(1, maxW / img.width);
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        setUploadedDataUrl(canvas.toDataURL('image/png'));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const renderTypedSignatureDataUrl = (): string => {
    const canvas = document.createElement('canvas');
    canvas.width = 560;
    canvas.height = 180;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    ctx.fillStyle = inkColor;
    ctx.font = 'italic 600 58px Georgia, "Times New Roman", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(typedSignature.trim() || signerName.trim() || 'Signature', 280, 92);
    return canvas.toDataURL('image/png');
  };

  const handleConfirm = () => {
    const cleanName = signerName.trim() || typedSignature.trim() || 'Verified User';
    const cleanTitle = signerTitle.trim() || undefined;
    const widthRatio = signatureWidthPct / 100;

    if (tab === 'draw') {
      if (!canvasRef.current || !hasDrawn) return;
      onConfirmSignature({
        dataUrl: canvasRef.current.toDataURL('image/png'),
        signerName: cleanName,
        signerTitle: cleanTitle,
        widthRatio,
        includeVerificationStamp: includeStamp,
        saveForReuse,
      });
    } else if (tab === 'type') {
      if (!typedSignature.trim()) return;
      onConfirmSignature({
        dataUrl: renderTypedSignatureDataUrl(),
        signerName: cleanName,
        signerTitle: cleanTitle,
        widthRatio,
        includeVerificationStamp: includeStamp,
        saveForReuse,
      });
    } else if (tab === 'upload') {
      if (!uploadedDataUrl) return;
      onConfirmSignature({
        dataUrl: uploadedDataUrl,
        signerName: cleanName,
        signerTitle: cleanTitle,
        widthRatio,
        includeVerificationStamp: includeStamp,
        saveForReuse,
      });
    }
  };

  const colors = ['#111827', '#1d4ed8', '#b91c1c'];
  const widths = [2.4, 4.2, 7.2];

  const canConfirm =
    (tab === 'draw' && hasDrawn) ||
    (tab === 'type' && Boolean(typedSignature.trim())) ||
    (tab === 'upload' && Boolean(uploadedDataUrl));

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={t.signDocumentTitle}
    >
      <input
        ref={uploadInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        onChange={handleUploadImage}
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
      />

      <div className="w-full max-w-lg rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {t.signDocumentTitle}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {needsPin ? (
          <form onSubmit={handlePinSubmit} className="py-6 space-y-4">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl accent-soft-bg accent-text">
                <Lock className="h-5 w-5" />
              </span>
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t.securityPinRequired}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">{t.requirePinDesc}</p>
              </div>
            </div>
            <input
              type="password"
              inputMode="numeric"
              maxLength={4}
              value={pinEntry}
              onChange={(e) => setPinEntry(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder="••••"
              aria-label={t.securityPinRequired}
              autoFocus
              className="min-h-[48px] w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 text-center text-lg tracking-[0.5em] tabular-nums text-slate-900 dark:text-slate-100"
            />
            {pinError && <p className="text-xs font-medium text-red-600">{t.wrongPin}</p>}
            <button
              type="submit"
              className="w-full min-h-[48px] rounded-xl accent-bg text-sm font-semibold text-white"
            >
              {t.unlockAndSign}
            </button>
          </form>
        ) : (
          <div className="mt-4 space-y-4">
            {/* Tabs: Draw | Type | Image | Saved */}
            <div className="grid grid-cols-4 gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
              <button
                type="button"
                onClick={() => setTab('draw')}
                className={`min-h-[40px] inline-flex items-center justify-center gap-1 rounded-lg text-xs font-semibold transition-colors ${
                  tab === 'draw'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <PenTool className="h-3.5 w-3.5" />
                <span>{t.drawSignature}</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('type')}
                className={`min-h-[40px] inline-flex items-center justify-center gap-1 rounded-lg text-xs font-semibold transition-colors ${
                  tab === 'type'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Type className="h-3.5 w-3.5" />
                <span>{t.typeSignature}</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('upload')}
                className={`min-h-[40px] inline-flex items-center justify-center gap-1 rounded-lg text-xs font-semibold transition-colors ${
                  tab === 'upload'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <ImagePlus className="h-3.5 w-3.5" />
                <span>{t.uploadSignature}</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('saved')}
                className={`min-h-[40px] inline-flex items-center justify-center gap-1 rounded-lg text-xs font-semibold transition-colors ${
                  tab === 'saved'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Check className="h-3.5 w-3.5" />
                <span>
                  {t.savedSignatures} ({savedSignatures.length})
                </span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {t.signerName}
                </label>
                <input
                  type="text"
                  value={signerName}
                  onChange={(e) => setSignerName(e.target.value)}
                  placeholder={t.signerNamePlaceholder}
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {t.signerRoleLabel}
                </label>
                <input
                  type="text"
                  value={signerTitle}
                  onChange={(e) => setSignerTitle(e.target.value)}
                  placeholder={t.signerRolePlaceholder}
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            {tab === 'draw' && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                      {t.inkColor}
                    </span>
                    {colors.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setInkColor(c)}
                        aria-label={`${t.inkColor} ${c}`}
                        className={`h-7 w-7 rounded-full border-2 ${
                          inkColor === c
                            ? 'border-slate-900 dark:border-white scale-110'
                            : 'border-transparent'
                        }`}
                        style={{backgroundColor: c}}
                      />
                    ))}

                    <span className="ms-2 text-xs font-medium text-slate-600 dark:text-slate-400">
                      {t.penThickness}
                    </span>
                    <div className="flex items-center gap-1">
                      {widths.map((w) => (
                        <button
                          key={w}
                          type="button"
                          onClick={() => setPenWidth(w)}
                          aria-label={`${t.penThickness} ${w}px`}
                          className={`h-7 w-7 inline-flex items-center justify-center rounded-lg border ${
                            penWidth === w
                              ? 'accent-border accent-soft-bg'
                              : 'border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          <span
                            className="rounded-full bg-slate-800 dark:bg-slate-200"
                            style={{width: `${Math.round(w * 2)}px`, height: `${Math.round(w * 2)}px`}}
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={clearCanvas}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Eraser className="h-3.5 w-3.5" />
                    <span>{t.clearCanvas}</span>
                  </button>
                </div>

                <div className="overflow-hidden rounded-xl border border-slate-300 dark:border-slate-700 bg-white">
                  <canvas
                    ref={canvasRef}
                    width={520}
                    height={180}
                    data-testid="signature-draw-canvas"
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
                    className="h-40 w-full touch-none cursor-crosshair block"
                  />
                </div>
              </div>
            )}

            {tab === 'type' && (
              <div className="space-y-3">
                <input
                  type="text"
                  value={typedSignature}
                  onChange={(e) => setTypedSignature(e.target.value)}
                  placeholder={t.signerNamePlaceholder}
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100"
                />
                <div className="flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white py-6 px-4">
                  <span
                    className="text-3xl italic font-semibold select-none"
                    style={{color: inkColor, fontFamily: 'Georgia, "Times New Roman", serif'}}
                  >
                    {typedSignature.trim() || signerName.trim() || 'Signature Preview'}
                  </span>
                </div>
              </div>
            )}

            {tab === 'upload' && (
              <div className="space-y-3">
                <button
                  type="button"
                  onClick={() => uploadInputRef.current?.click()}
                  className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-900"
                >
                  <ImagePlus className="h-4 w-4 accent-text" />
                  <span>{t.chooseSignatureImage}</span>
                </button>
                {uploadedDataUrl && (
                  <div className="flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white p-4">
                    <img
                      src={uploadedDataUrl}
                      alt="Uploaded signature preview"
                      className="max-h-28 object-contain"
                    />
                  </div>
                )}
              </div>
            )}

            {tab === 'saved' && (
              <div className="space-y-2 max-h-56 overflow-y-auto">
                {savedSignatures.length === 0 ? (
                  <p className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">
                    {t.drawSignature} / {t.typeSignature}
                  </p>
                ) : (
                  savedSignatures.map((sig) => (
                    <div
                      key={sig.id}
                      className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-2"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          onConfirmSignature({
                            dataUrl: sig.dataUrl,
                            signerName: signerName.trim() || sig.label,
                            signerTitle: signerTitle.trim() || undefined,
                            widthRatio: signatureWidthPct / 100,
                            includeVerificationStamp: includeStamp,
                            saveForReuse: false,
                          })
                        }
                        className="flex flex-1 min-w-0 items-center justify-between gap-3 rounded-lg p-1.5 hover:bg-slate-50 dark:hover:bg-slate-900 transition-colors"
                      >
                        <img
                          src={sig.dataUrl}
                          alt={sig.label}
                          className="h-12 max-w-[170px] object-contain bg-white rounded px-1"
                        />
                        <span className="truncate text-xs font-medium text-slate-700 dark:text-slate-200">
                          {sig.label}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteSignature(sig.id)}
                        aria-label={`${t.deleteSavedSignature} ${sig.label}`}
                        className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 shrink-0"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* Signature Size Slider */}
            <div className="flex items-center gap-3 pt-1">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400 shrink-0">
                {t.signatureSizeLabel}
              </span>
              <input
                type="range"
                min={18}
                max={44}
                step={2}
                value={signatureWidthPct}
                onChange={(e) => setSignatureWidthPct(Number(e.target.value))}
                aria-label={t.signatureSizeLabel}
                className="flex-1 accent-[var(--accent-primary)]"
              />
              <span className="text-xs tabular-nums font-medium text-slate-700 dark:text-slate-300 w-10 text-end">
                {signatureWidthPct}%
              </span>
            </div>

            <div className="space-y-2 pt-1">
              <label className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeStamp}
                  onChange={(e) => setIncludeStamp(e.target.checked)}
                  className="h-4 w-4 rounded accent-[var(--accent-primary)]"
                />
                <span>{t.includeSecuritySeal}</span>
              </label>
              {tab !== 'saved' && (
                <label className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={saveForReuse}
                    onChange={(e) => setSaveForReuse(e.target.checked)}
                    className="h-4 w-4 rounded accent-[var(--accent-primary)]"
                  />
                  <span>{t.saveSignatureForReuse}</span>
                </label>
              )}
            </div>

            {tab !== 'saved' && (
              <button
                type="button"
                disabled={!canConfirm}
                onClick={handleConfirm}
                className="w-full min-h-[48px] rounded-xl accent-bg px-4 py-3 text-sm font-semibold text-white disabled:opacity-40 transition-opacity"
              >
                {t.placeSignature}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
