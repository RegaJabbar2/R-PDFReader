import React, {useState} from 'react';
import {Save, X} from 'lucide-react';
import type {TranslationStrings} from '../i18n/translations';

interface SaveAsModalProps {
  t: TranslationStrings;
  currentName: string;
  onClose: () => void;
  onConfirmSaveAs: (options: {
    newName: string;
    saveToLibrary: boolean;
    downloadFile: boolean;
    includePageNumbers: boolean;
  }) => Promise<void>;
}

export const SaveAsModal: React.FC<SaveAsModalProps> = ({
  t,
  currentName,
  onClose,
  onConfirmSaveAs,
}) => {
  const baseName = currentName.replace(/\.pdf$/i, '');
  const [nameInput, setNameInput] = useState(`${baseName}_copy`);
  const [saveToLibrary, setSaveToLibrary] = useState(true);
  const [downloadFile, setDownloadFile] = useState(true);
  const [includePageNumbers, setIncludePageNumbers] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameInput.trim() || (!saveToLibrary && !downloadFile) || isSaving) return;
    setIsSaving(true);
    setErrorMsg(null);
    try {
      const cleanName = nameInput.trim().replace(/\.pdf$/i, '') + '.pdf';
      await onConfirmSaveAs({
        newName: cleanName,
        saveToLibrary,
        downloadFile,
        includePageNumbers,
      });
    } catch {
      setErrorMsg(t.saveFailedNotice);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={t.saveAsTitle}
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="w-full max-w-md rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-4"
      >
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {t.saveAsTitle}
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
            {t.newFileName}
          </label>
          <div className="flex items-center rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pe-3">
            <input
              type="text"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              autoFocus
              className="min-h-[44px] w-full bg-transparent px-3 text-sm text-slate-900 dark:text-slate-100 focus:outline-none"
            />
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              .pdf
            </span>
          </div>
        </div>

        <div className="space-y-2.5">
          <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={saveToLibrary}
              onChange={(e) => setSaveToLibrary(e.target.checked)}
              className="h-4 w-4 rounded accent-[var(--accent-primary)]"
            />
            <span>{t.saveToLibraryCopy}</span>
          </label>
          <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={downloadFile}
              onChange={(e) => setDownloadFile(e.target.checked)}
              className="h-4 w-4 rounded accent-[var(--accent-primary)]"
            />
            <span>{t.downloadToDevice}</span>
          </label>
          <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={includePageNumbers}
              onChange={(e) => setIncludePageNumbers(e.target.checked)}
              className="h-4 w-4 rounded accent-[var(--accent-primary)]"
            />
            <span>{t.includePageNumbers}</span>
          </label>
        </div>

        {errorMsg && (
          <p role="alert" className="rounded-xl bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-300">
            {errorMsg}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 text-sm font-medium text-slate-700 dark:text-slate-200"
          >
            {t.close}
          </button>
          <button
            type="submit"
            disabled={isSaving || !nameInput.trim() || (!saveToLibrary && !downloadFile)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl accent-bg px-5 text-sm font-semibold text-white disabled:opacity-40"
          >
            <Save className="h-4 w-4" />
            <span>{t.saveAsConfirm}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
