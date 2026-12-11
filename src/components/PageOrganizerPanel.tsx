import React, {useRef, useState} from 'react';
import {
  ArrowDown,
  ArrowUp,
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
import type {PageOperationState} from '../types/pdf';

interface PageOrganizerPanelProps {
  t: TranslationStrings;
  pageOps: PageOperationState;
  onMovePage: (fromPos: number, toPos: number) => void;
  onRotatePage: (pos: number, deltaDegrees?: number) => void;
  onDuplicatePage: (pos: number) => void;
  onInsertBlankAfter: (pos: number) => void;
  onDeletePage: (pos: number) => void;
  onExtractPages: (positions: number[]) => void;
  onMergePdfFile: (file: File) => void;
  onClose: () => void;
}

export const PageOrganizerPanel: React.FC<PageOrganizerPanelProps> = ({
  t,
  pageOps,
  onMovePage,
  onRotatePage,
  onDuplicatePage,
  onInsertBlankAfter,
  onDeletePage,
  onExtractPages,
  onMergePdfFile,
  onClose,
}) => {
  const mergeInputRef = useRef<HTMLInputElement>(null);
  const [selectedPositions, setSelectedPositions] = useState<Set<number>>(new Set());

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

      <div className="w-full max-w-xl rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl max-h-[88vh] flex flex-col">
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

        <ul className="mt-3 flex-1 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800">
          {pageOps.pageOrder.map((origIdx, pos) => {
            const rot = pageOps.rotations[pos] ?? 0;
            const isBlank = origIdx === -1;
            const isChecked = selectedPositions.has(pos);
            return (
              <li
                key={`${pos}-${origIdx}`}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5"
              >
                <div className="flex min-w-0 items-center gap-2">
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
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                    {t.pagesLabel} #{pos + 1}{' '}
                    <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                      {isBlank ? `(${t.insertBlankPage})` : `(src #${origIdx + 1})`}
                      {rot !== 0 ? ` · ${rot}°` : ''}
                    </span>
                  </p>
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
                    onClick={() => onInsertBlankAfter(pos)}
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
