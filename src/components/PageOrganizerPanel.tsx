import React, {useEffect, useRef, useState} from 'react';
import type * as pdfjsLib from 'pdfjs-dist';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CheckSquare,
  Copy,
  FileOutput,
  FilePlus,
  Files,
  RotateCcw,
  RotateCw,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import type {TranslationStrings} from '../i18n/translations';
import type {BlankPageTemplate, PageOperationState} from '../types/pdf';
import {renderPdfPage} from '../utils/pdfEngine';

interface PageThumbProps {
  pdfProxy: pdfjsLib.PDFDocumentProxy | null;
  origIdx: number;
  rotationDeg: number;
  template?: BlankPageTemplate;
}

const PageThumb: React.FC<PageThumbProps> = ({
  pdfProxy,
  origIdx,
  rotationDeg,
  template = 'blank',
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let cancelled = false;
    const draw = async () => {
      const canvas = canvasRef.current;
      if (!canvas || origIdx < 0 || !pdfProxy) return;
      await renderPdfPage(pdfProxy, origIdx + 1, canvas, 42).catch(() => undefined);
      if (cancelled) return;
    };
    void draw();
    return () => {
      cancelled = true;
    };
  }, [pdfProxy, origIdx]);

  if (origIdx === -1) {
    return (
      <div
        className="flex h-14 w-10 shrink-0 items-center justify-center rounded-md border border-slate-300 dark:border-slate-700 bg-white overflow-hidden"
        style={{transform: rotationDeg ? `rotate(${rotationDeg}deg)` : undefined}}
      >
        {template === 'lined' ? (
          <div className="flex h-full w-full flex-col justify-evenly px-1.5 py-1">
            <span className="h-px w-full bg-slate-300" />
            <span className="h-px w-full bg-slate-300" />
            <span className="h-px w-full bg-slate-300" />
            <span className="h-px w-full bg-slate-300" />
          </div>
        ) : template === 'grid' ? (
          <div
            className="h-full w-full opacity-60"
            style={{
              backgroundImage:
                'linear-gradient(to right, #cbd5e1 1px, transparent 1px), linear-gradient(to bottom, #cbd5e1 1px, transparent 1px)',
              backgroundSize: '6px 6px',
            }}
          />
        ) : null}
      </div>
    );
  }

  return (
    <div
      className="flex h-14 w-10 shrink-0 items-center justify-center overflow-hidden rounded-md border border-slate-300 dark:border-slate-700 bg-white"
      style={{transform: rotationDeg ? `rotate(${rotationDeg}deg)` : undefined}}
    >
      <canvas ref={canvasRef} className="max-h-full max-w-full object-contain" />
    </div>
  );
};

interface PageOrganizerPanelProps {
  t: TranslationStrings;
  pdfProxy: pdfjsLib.PDFDocumentProxy | null;
  pageOps: PageOperationState;
  onMovePage: (fromPos: number, toPos: number) => void;
  onRotatePage: (pos: number, deltaDegrees?: number) => void;
  onRotateAll: () => void;
  onReverseOrder: () => void;
  onDuplicatePage: (pos: number) => void;
  onInsertBlankAfter: (pos: number, template: BlankPageTemplate) => void;
  onDeletePage: (pos: number) => void;
  onExtractPages: (positions: number[]) => void;
  onMergePdfFile: (file: File) => void;
  onClose: () => void;
}

export const PageOrganizerPanel: React.FC<PageOrganizerPanelProps> = ({
  t,
  pdfProxy,
  pageOps,
  onMovePage,
  onRotatePage,
  onRotateAll,
  onReverseOrder,
  onDuplicatePage,
  onInsertBlankAfter,
  onDeletePage,
  onExtractPages,
  onMergePdfFile,
  onClose,
}) => {
  const mergeInputRef = useRef<HTMLInputElement>(null);
  const [selectedPositions, setSelectedPositions] = useState<Set<number>>(new Set());
  const [insertTemplate, setInsertTemplate] = useState<BlankPageTemplate>('blank');

  const togglePosition = (pos: number) => {
    setSelectedPositions((prev) => {
      const next = new Set(prev);
      if (next.has(pos)) next.delete(pos);
      else next.add(pos);
      return next;
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={t.organizePagesTitle}
    >
      <input
        ref={mergeInputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="sr-only"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onMergePdfFile(f);
          e.target.value = '';
        }}
      />

      <div className="w-full max-w-2xl rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl max-h-[90vh] flex flex-col">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {t.organizePagesTitle} ({pageOps.pageOrder.length})
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            {selectedPositions.size > 0 && (
              <button
                type="button"
                onClick={() => {
                  const ordered = Array.from(selectedPositions).sort((a, b) => a - b);
                  onExtractPages(ordered);
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl accent-bg px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap"
              >
                <FileOutput className="h-3.5 w-3.5" />
                <span>
                  {t.extractPagesBtn} ({selectedPositions.size})
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => mergeInputRef.current?.click()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl accent-soft-bg accent-text px-3 py-1.5 text-xs font-semibold whitespace-nowrap"
            >
              <Files className="h-3.5 w-3.5" />
              <span>{t.mergePdf}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={t.close}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Batch Organizer & Template Bar */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-slate-950 px-3 py-2 border border-slate-200 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={onRotateAll}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <RotateCw className="h-3.5 w-3.5" />
              <span>{t.rotateAll90}</span>
            </button>
            <button
              type="button"
              disabled={pageOps.pageOrder.length <= 1}
              onClick={onReverseOrder}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap"
            >
              <ArrowUpDown className="h-3.5 w-3.5" />
              <span>{t.reverseOrderBtn}</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
              + {t.insertBlankPage}:
            </span>
            {(
              [
                {id: 'blank', label: t.templateBlank},
                {id: 'lined', label: t.templateLined},
                {id: 'grid', label: t.templateGrid},
              ] as const
            ).map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => setInsertTemplate(tpl.id)}
                className={`min-h-[30px] rounded-lg px-2 text-[11px] font-medium whitespace-nowrap ${
                  insertTemplate === tpl.id
                    ? 'accent-bg text-white'
                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                {tpl.label}
              </button>
            ))}
          </div>
        </div>

        <ul className="mt-3 flex-1 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800">
          {pageOps.pageOrder.map((origIdx, pos) => {
            const rot = pageOps.rotations[pos] ?? 0;
            const isBlank = origIdx === -1;
            const tpl = pageOps.pageTemplates?.[pos] ?? 'blank';
            const isChecked = selectedPositions.has(pos);
            return (
              <li
                key={`${pos}-${origIdx}-${tpl}`}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => togglePosition(pos)}
                    aria-label={`Select page ${pos + 1}`}
                    aria-pressed={isChecked}
                    className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300"
                  >
                    {isChecked ? (
                      <CheckSquare className="h-4 w-4 accent-text" />
                    ) : (
                      <Square className="h-4 w-4" />
                    )}
                  </button>

                  <PageThumb
                    pdfProxy={pdfProxy}
                    origIdx={origIdx}
                    rotationDeg={rot}
                    template={tpl}
                  />

                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                      {t.pagesLabel} #{pos + 1}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {isBlank
                        ? `${t.insertBlankPage} (${
                            tpl === 'lined'
                              ? t.templateLined
                              : tpl === 'grid'
                                ? t.templateGrid
                                : t.templateBlank
                          })`
                        : `src #${origIdx + 1}`}
                      {rot !== 0 ? ` · ${rot}°` : ''}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-0.5">
                  <button
                    type="button"
                    disabled={pos === 0}
                    onClick={() => onMovePage(pos, pos - 1)}
                    aria-label={`${t.moveUp} ${pos + 1}`}
                    className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
                  >
                    <ArrowUp className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={pos === pageOps.pageOrder.length - 1}
                    onClick={() => onMovePage(pos, pos + 1)}
                    aria-label={`${t.moveDown} ${pos + 1}`}
                    className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
                  >
                    <ArrowDown className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onRotatePage(pos, -90)}
                    aria-label={`${t.rotateLeft90} ${pos + 1}`}
                    className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <RotateCcw className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onRotatePage(pos, 90)}
                    aria-label={`${t.rotate90} ${pos + 1}`}
                    className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <RotateCw className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDuplicatePage(pos)}
                    aria-label={`${t.duplicatePage} ${pos + 1}`}
                    className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Copy className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onInsertBlankAfter(pos, insertTemplate)}
                    aria-label={`${t.insertBlankPage} ${pos + 1}`}
                    className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <FilePlus className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={pageOps.pageOrder.length <= 1}
                    onClick={() => onDeletePage(pos)}
                    aria-label={`${t.deletePage} ${pos + 1}`}
                    className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-30"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
};
