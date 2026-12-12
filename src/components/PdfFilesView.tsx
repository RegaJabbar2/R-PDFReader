import React, {useMemo, useRef, useState} from 'react';
import {
  Check,
  CheckSquare,
  Copy,
  Download,
  FilePlus2,
  FileText,
  FolderOpen,
  Pencil,
  Search,
  ShieldCheck,
  Square,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type {TranslationStrings} from '../i18n/translations';
import type {StoredPdfFile} from '../types/pdf';
import {formatFileSize} from '../utils/pdfGeometry';

type SortOption = 'recent' | 'name' | 'size' | 'pages';
type FilterOption = 'all' | 'signed' | 'favorites';

interface PdfFilesViewProps {
  t: TranslationStrings;
  files: StoredPdfFile[];
  isLoading: boolean;
  onOpenLocalFile: (file: File) => void;
  onCreateBlankPdf: () => void;
  onSelectPdf: (file: StoredPdfFile) => void;
  onToggleFavorite: (id: string) => void;
  onDeletePdf: (id: string) => void;
  onDeleteMultiplePdfs: (ids: string[]) => void;
  onClearAllPdfs: () => void;
  onRenamePdf: (id: string, nextName: string) => void;
  onDuplicatePdf: (file: StoredPdfFile) => void;
  onExportPdf: (file: StoredPdfFile) => void;
  onLoadSamplePdf: () => void;
}

export const PdfFilesView: React.FC<PdfFilesViewProps> = ({
  t,
  files,
  isLoading,
  onOpenLocalFile,
  onCreateBlankPdf,
  onSelectPdf,
  onToggleFavorite,
  onDeletePdf,
  onDeleteMultiplePdfs,
  onClearAllPdfs,
  onRenamePdf,
  onDuplicatePdf,
  onExportPdf,
  onLoadSamplePdf,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('recent');
  const [filterBy, setFilterBy] = useState<FilterOption>('all');
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  const visibleFiles = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const list = files.filter((f) => {
      if (filterBy === 'signed' && !f.isSigned) return false;
      if (filterBy === 'favorites' && !f.isFavorite) return false;
      if (query && !f.name.toLowerCase().includes(query)) return false;
      return true;
    });
    return [...list].sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'size') return b.sizeBytes - a.sizeBytes;
      if (sortBy === 'pages') return b.pageCount - a.pageCount;
      return b.lastOpenedAt - a.lastOpenedAt;
    });
  }, [files, searchQuery, filterBy, sortBy]);

  const totalSizeBytes = useMemo(
    () => files.reduce((sum, f) => sum + f.sizeBytes, 0),
    [files],
  );
  const totalPages = useMemo(
    () => files.reduce((sum, f) => sum + f.pageCount, 0),
    [files],
  );

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (selected) {
      onOpenLocalFile(selected);
    }
    e.target.value = '';
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const startRename = (file: StoredPdfFile) => {
    setRenamingId(file.id);
    setRenameDraft(file.name);
  };

  const commitRename = (id: string) => {
    const trimmed = renameDraft.trim();
    if (trimmed) {
      onRenamePdf(id, trimmed.endsWith('.pdf') ? trimmed : `${trimmed}.pdf`);
    }
    setRenamingId(null);
  };

  const formatTimestamp = (ms: number) => {
    try {
      return new Intl.DateTimeFormat(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(ms));
    } catch {
      return '';
    }
  };

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pt-4 pb-24">
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,.pdf"
        onChange={handleFileChange}
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
      />

      {/* Top row: Open PDF pinned strictly at top-left + New Blank PDF */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center justify-start gap-2">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex min-h-[48px] items-center gap-2.5 rounded-2xl accent-bg px-5 py-3 text-sm font-semibold text-white shadow-sm transition-transform active:scale-[0.98] whitespace-nowrap shrink-0"
          >
            <FolderOpen className="h-5 w-5" aria-hidden="true" />
            <span>{t.openPdf}</span>
          </button>

          <button
            type="button"
            onClick={onCreateBlankPdf}
            className="inline-flex min-h-[48px] items-center gap-2 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-3 text-sm font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <FilePlus2 className="h-4 w-4 accent-text" aria-hidden="true" />
            <span>{t.newBlankPdf}</span>
          </button>
        </div>

        <div className="relative w-full sm:max-w-xs">
          <Search
            className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t.searchFilesPlaceholder}
            aria-label={t.searchFilesPlaceholder}
            className="min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 ps-10 pe-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)]"
          />
        </div>
      </div>

      {/* Directly below: Recent Opened PDF Files */}
      <section aria-labelledby="recent-pdfs-heading" className="mt-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-2.5">
          <div className="flex flex-wrap items-baseline gap-2.5">
            <h2
              id="recent-pdfs-heading"
              className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100"
            >
              {t.recentOpenedPdfs}
            </h2>
            <span className="text-xs font-medium tabular-nums text-slate-500 dark:text-slate-400">
              {visibleFiles.length} · {totalPages} {t.pagesLabel} ·{' '}
              {formatFileSize(totalSizeBytes)}
            </span>
          </div>

          {files.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {/* Filter toggle */}
              <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-0.5">
                <button
                  type="button"
                  onClick={() => setFilterBy('all')}
                  className={`min-h-[34px] rounded-lg px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    filterBy === 'all'
                      ? 'accent-bg text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {t.filterAll}
                </button>
                <button
                  type="button"
                  onClick={() => setFilterBy('signed')}
                  className={`min-h-[34px] rounded-lg px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    filterBy === 'signed'
                      ? 'accent-bg text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {t.filterSigned}
                </button>
                <button
                  type="button"
                  onClick={() => setFilterBy('favorites')}
                  className={`min-h-[34px] rounded-lg px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    filterBy === 'favorites'
                      ? 'accent-bg text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {t.filterFavorites}
                </button>
              </div>

              {/* Sort selector */}
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                aria-label="Sort files"
                className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200"
              >
                <option value="recent">{t.sortRecent}</option>
                <option value="name">{t.sortName}</option>
                <option value="size">{t.sortSize}</option>
                <option value="pages">{t.sortPages}</option>
              </select>

              {/* Multi-select toggle */}
              <button
                type="button"
                onClick={() => {
                  setSelectionMode((prev) => !prev);
                  setSelectedIds(new Set());
                  setConfirmClearAll(false);
                }}
                className={`min-h-[38px] rounded-xl border px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                  selectionMode
                    ? 'accent-border accent-soft-bg accent-text'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200'
                }`}
              >
                {selectionMode ? t.cancelSelect : t.selectMode}
              </button>
            </div>
          )}
        </div>

        {/* Batch Delete / Clear All bar when Select mode is active */}
        {selectionMode && files.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2.5">
            <span className="text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-200">
              {selectedIds.size} / {files.length}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {selectedIds.size > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    onDeleteMultiplePdfs(Array.from(selectedIds));
                    setSelectedIds(new Set());
                    setSelectionMode(false);
                  }}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-red-600 px-3 text-xs font-semibold text-white hover:bg-red-700 whitespace-nowrap"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {t.deleteSelected} ({selectedIds.size})
                  </span>
                </button>
              )}

              {!confirmClearAll ? (
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(true)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-red-200 dark:border-red-900/50 px-3 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 whitespace-nowrap"
                >
                  <span>{t.clearAllFiles}</span>
                </button>
              ) : (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onClearAllPdfs();
                      setSelectedIds(new Set());
                      setSelectionMode(false);
                      setConfirmClearAll(false);
                    }}
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-red-600 px-3 text-xs font-semibold text-white whitespace-nowrap"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>{t.confirmClearAll}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(false)}
                    className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 px-2.5 text-xs font-medium text-slate-600 dark:text-slate-300"
                  >
                    {t.close}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {isLoading ? (
          <div className="mt-4 space-y-3">
            {[1, 2].map((n) => (
              <div
                key={n}
                className="h-20 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse"
              />
            ))}
          </div>
        ) : visibleFiles.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-6 py-10 text-center">
            <FileText
              className="mx-auto h-10 w-10 text-slate-400 dark:text-slate-500"
              aria-hidden="true"
            />
            <h3 className="mt-3 text-base font-semibold text-slate-900 dark:text-slate-100">
              {t.noRecentPdfsTitle}
            </h3>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-600 dark:text-slate-400">
              {t.noRecentPdfsDesc}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={onCreateBlankPdf}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl accent-bg px-4 py-2 text-sm font-semibold text-white transition-colors"
              >
                <FilePlus2 className="h-4 w-4" aria-hidden="true" />
                <span>{t.newBlankPdf}</span>
              </button>
              <button
                type="button"
                onClick={onLoadSamplePdf}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-2 text-sm font-medium text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
              >
                {t.loadSamplePdf}
              </button>
            </div>
          </div>
        ) : (
          <ul className="mt-3 divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            {visibleFiles.map((file) => {
              const isRenaming = renamingId === file.id;
              const isChecked = selectedIds.has(file.id);
              return (
                <li
                  key={file.id}
                  className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 px-4 py-3 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/60"
                >
                  {isRenaming ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        commitRename(file.id);
                      }}
                      className="flex flex-1 items-center gap-2"
                    >
                      <input
                        type="text"
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        autoFocus
                        aria-label={t.renameFile}
                        className="min-h-[44px] flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100"
                      />
                      <button
                        type="submit"
                        aria-label={t.applyEdit}
                        className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl accent-bg text-white"
                      >
                        <Check className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setRenamingId(null)}
                        aria-label={t.close}
                        className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </form>
                  ) : (
                    <>
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        {selectionMode && (
                          <button
                            type="button"
                            onClick={() => toggleSelect(file.id)}
                            aria-label={`Select ${file.name}`}
                            aria-pressed={isChecked}
                            className="min-h-[44px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 shrink-0"
                          >
                            {isChecked ? (
                              <CheckSquare className="h-5 w-5 accent-text" />
                            ) : (
                              <Square className="h-5 w-5" />
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            selectionMode ? toggleSelect(file.id) : onSelectPdf(file)
                          }
                          className="flex min-h-[48px] min-w-0 flex-1 items-center gap-3 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-ring)] rounded-xl"
                        >
                          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl accent-soft-bg accent-text">
                            <FileText className="h-5 w-5" aria-hidden="true" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {file.name}
                            </span>
                            <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                              <span className="tabular-nums">
                                {file.pageCount}{' '}
                                {file.pageCount === 1 ? t.pageLabel : t.pagesLabel}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums">
                                {formatFileSize(file.sizeBytes)}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{formatTimestamp(file.lastOpenedAt)}</span>
                              {file.isSigned && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                                    {t.signedBadge}
                                  </span>
                                </>
                              )}
                            </span>
                          </span>
                        </button>
                      </div>

                      {!selectionMode && (
                        <div className="flex items-center justify-end gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => onToggleFavorite(file.id)}
                            aria-label={`${t.favoriteLabel} ${file.name}`}
                            aria-pressed={Boolean(file.isFavorite)}
                            title={t.favoriteLabel}
                            className={`min-h-[44px] min-w-[40px] inline-flex items-center justify-center rounded-xl transition-colors ${
                              file.isFavorite
                                ? 'text-amber-500 hover:bg-amber-50 dark:hover:bg-amber-950/30'
                                : 'text-slate-400 dark:text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            <Star
                              className={`h-4 w-4 ${file.isFavorite ? 'fill-current' : ''}`}
                              aria-hidden="true"
                            />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDuplicatePdf(file)}
                            aria-label={`${t.duplicateFile} ${file.name}`}
                            title={t.duplicateFile}
                            className="min-h-[44px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
                          >
                            <Copy className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onExportPdf(file)}
                            aria-label={`${t.exportFile} ${file.name}`}
                            title={t.exportFile}
                            className="min-h-[44px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
                          >
                            <Download className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => startRename(file)}
                            aria-label={`${t.renameFile} ${file.name}`}
                            title={t.renameFile}
                            className="min-h-[44px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
                          >
                            <Pencil className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeletePdf(file.id)}
                            aria-label={`${t.deleteFile} ${file.name}`}
                            title={t.deleteFile}
                            className="min-h-[44px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-600 dark:hover:text-red-400 transition-colors"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
};
