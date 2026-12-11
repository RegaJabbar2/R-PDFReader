import React, {useRef} from 'react';
import {
  ArrowDown,
  ArrowUp,
  FilePlus,
  Files,
  RotateCw,
  Trash2,
  X,
} from 'lucide-react';
import type {TranslationStrings} from '../i18n/translations';
import type {PageOperationState} from '../types/pdf';

interface PageOrganizerPanelProps {
  t: TranslationStrings;
  pageOps: PageOperationState;
  onMovePage: (fromPos: number, toPos: number) => void;
  onRotatePage: (pos: number) => void;
  onInsertBlankAfter: (pos: number) => void;
  onDeletePage: (pos: number) => void;
  onMergePdfFile: (file: File) => void;
  onClose: () => void;
}

export const PageOrganizerPanel: React.FC<PageOrganizerPanelProps> = ({
  t,
  pageOps,
  onMovePage,
  onRotatePage,
  onInsertBlankAfter,
  onDeletePage,
  onMergePdfFile,
  onClose,
}) => {
  const mergeInputRef = useRef<HTMLInputElement>(null);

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

      <div className="w-full max-w-lg rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl max-h-[85vh] flex flex-col">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {t.organizePagesTitle} ({pageOps.pageOrder.length})
          </h3>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => mergeInputRef.current?.click()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl accent-soft-bg accent-text px-3 py-1.5 text-xs font-semibold"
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
            return (
              <li
                key={`${pos}-${origIdx}`}
                className="flex items-center justify-between gap-2 py-2.5"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                    {t.pagesLabel} #{pos + 1}{' '}
                    <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                      {isBlank ? `(${t.insertBlankPage})` : `(src #${origIdx + 1})`}
                      {rot !== 0 ? ` · ${rot}°` : ''}
                    </span>
                  </p>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={pos === 0}
                    onClick={() => onMovePage(pos, pos - 1)}
                    aria-label={`${t.moveUp} ${pos + 1}`}
                    className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
                  >
                    <ArrowUp className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={pos === pageOps.pageOrder.length - 1}
                    onClick={() => onMovePage(pos, pos + 1)}
                    aria-label={`${t.moveDown} ${pos + 1}`}
                    className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
                  >
                    <ArrowDown className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onRotatePage(pos)}
                    aria-label={`${t.rotate90} ${pos + 1}`}
                    className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <RotateCw className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onInsertBlankAfter(pos)}
                    aria-label={`${t.insertBlankPage} ${pos + 1}`}
                    className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <FilePlus className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={pageOps.pageOrder.length <= 1}
                    onClick={() => onDeletePage(pos)}
                    aria-label={`${t.deletePage} ${pos + 1}`}
                    className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-30"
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
