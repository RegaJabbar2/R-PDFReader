import React, {useState} from 'react';
import {Bold, Italic, RotateCcw, Trash2, X} from 'lucide-react';
import type {TranslationStrings} from '../i18n/translations';
import type {TextEditOverlay} from '../types/pdf';

interface TextEditModalProps {
  t: TranslationStrings;
  draft: TextEditOverlay;
  onClose: () => void;
  onApply: (updated: TextEditOverlay) => void;
  onRevertOrDelete: (id: string) => void;
}

export const TextEditModal: React.FC<TextEditModalProps> = ({
  t,
  draft,
  onClose,
  onApply,
  onRevertOrDelete,
}) => {
  const [text, setText] = useState(draft.text);
  const [fontSizePt, setFontSizePt] = useState(draft.fontSizePt);
  const [color, setColor] = useState(draft.color);
  const [bold, setBold] = useState(draft.bold);
  const [italic, setItalic] = useState(draft.italic);

  const colorChoices = ['#111827', '#1d4ed8', '#b91c1c', '#047857', '#6d28d9'];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onApply({
      ...draft,
      text,
      fontSizePt,
      color,
      bold,
      italic,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={t.editTextElement}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-4"
      >
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {draft.isNew ? t.addNewText : t.editTextElement}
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

        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
            {t.textContent}
          </label>
          <textarea
            rows={3}
            value={text}
            onChange={(e) => setText(e.target.value)}
            autoFocus
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)]"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {t.fontSize}
            </label>
            <input
              type="number"
              min={7}
              max={48}
              value={fontSizePt}
              onChange={(e) => setFontSizePt(Math.max(7, Math.min(48, Number(e.target.value) || 12)))}
              aria-label={t.fontSize}
              className="min-h-[40px] w-16 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2 text-center text-sm tabular-nums text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setBold(!bold)}
              aria-pressed={bold}
              aria-label={t.bold}
              className={`min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border transition-colors ${
                bold
                  ? 'accent-bg border-transparent text-white'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
              }`}
            >
              <Bold className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setItalic(!italic)}
              aria-pressed={italic}
              aria-label={t.italic}
              className={`min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border transition-colors ${
                italic
                  ? 'accent-bg border-transparent text-white'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
              }`}
            >
              <Italic className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
            {t.textColor}
          </span>
          {colorChoices.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setColor(c)}
              aria-label={`${t.textColor} ${c}`}
              className={`h-7 w-7 rounded-full border-2 ${
                color === c ? 'border-slate-900 dark:border-white scale-110' : 'border-transparent'
              }`}
              style={{backgroundColor: c}}
            />
          ))}
        </div>

        <div className="flex items-center justify-between gap-2 pt-2">
          <button
            type="button"
            onClick={() => onRevertOrDelete(draft.id)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-red-200 dark:border-red-900/50 px-3.5 py-2 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
          >
            {draft.isNew ? <Trash2 className="h-4 w-4" /> : <RotateCcw className="h-4 w-4" />}
            <span>{draft.isNew ? t.deleteTextBlock : t.resetEdit}</span>
          </button>

          <button
            type="submit"
            className="min-h-[44px] rounded-xl accent-bg px-6 py-2 text-sm font-semibold text-white"
          >
            {t.applyEdit}
          </button>
        </div>
      </form>
    </div>
  );
};
