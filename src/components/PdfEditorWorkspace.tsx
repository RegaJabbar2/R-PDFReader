import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  ArrowLeft,
  BookOpen,
  Brush,
  Check,
  Circle,
  Download,
  Eraser,
  FileDown,
  FileText,
  Highlighter,
  Layers,
  MessageSquare,
  Minus,
  Moon,
  Pen,
  PenTool,
  Plus,
  Redo2,
  Save,
  Search,
  Share2,
  ShieldCheck,
  Square,
  Trash2,
  Type,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {TranslationStrings} from '../i18n/translations';
import type {
  AnnotationTool,
  EditorMode,
  EditorStateSnapshot,
  ExtractedTextItem,
  PdfAnnotation,
  PlacedSignature,
  SavedSignature,
  StoredPdfFile,
  TextEditOverlay,
} from '../types/pdf';
import {
  loadPdfForViewing,
  mergeAnotherPdf,
  type ParsedPdfResult,
  savePdfWithEdits,
} from '../utils/pdfEngine';
import {
  cloneSnapshot,
  createInitialPageOps,
  deletePageAtPosition,
  formatShortHexHash,
  insertBlankPageAfter,
  mergeTextOverlay,
  movePageInOrder,
  rotatePageAtPosition,
  searchExtractedText,
} from '../utils/pdfGeometry';
import {PageOrganizerPanel} from './PageOrganizerPanel';
import {PdfPageCanvas} from './PdfPageCanvas';
import {SaveAsModal} from './SaveAsModal';
import {SignatureModal} from './SignatureModal';
import {TextEditModal} from './TextEditModal';

interface PdfEditorWorkspaceProps {
  t: TranslationStrings;
  file: StoredPdfFile;
  savedSignatures: SavedSignature[];
  requirePinToSign: boolean;
  signingPinHash: string | null;
  onBack: () => void;
  onSaveDocument: (updated: StoredPdfFile) => Promise<void>;
  onSaveAsDocument: (newCopy: StoredPdfFile) => Promise<void>;
  onSaveSignatureForReuse: (label: string, dataUrl: string) => Promise<void>;
}

export const PdfEditorWorkspace: React.FC<PdfEditorWorkspaceProps> = ({
  t,
  file,
  savedSignatures,
  requirePinToSign,
  signingPinHash,
  onBack,
  onSaveDocument,
  onSaveAsDocument,
  onSaveSignatureForReuse,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const pageWrapperRefs = useRef<Record<number, HTMLDivElement | null>>({});

  const [parsed, setParsed] = useState<ParsedPdfResult | null>(null);
  const [workingBytes, setWorkingBytes] = useState<ArrayBuffer>(file.data);
  const [currentSha256, setCurrentSha256] = useState<string | undefined>(file.sha256);
  const [isSignedDoc, setIsSignedDoc] = useState<boolean>(file.isSigned);

  const [mode, setMode] = useState<EditorMode>('read');
  const [zoomScale, setZoomScale] = useState<number>(1);
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 800,
  );
  const [nightPaper, setNightPaper] = useState(false);

  const [history, setHistory] = useState<EditorStateSnapshot[]>([
    {
      textEdits: [],
      annotations: [],
      signatures: [],
      pageOps: createInitialPageOps(file.pageCount),
    },
  ]);
  const [historyIndex, setHistoryIndex] = useState(0);

  const currentSnapshot = history[historyIndex];

  const [editingTextDraft, setEditingTextDraft] = useState<TextEditOverlay | null>(null);
  const [showSignatureModal, setShowSignatureModal] = useState(false);
  const [showSaveAsModal, setShowSaveAsModal] = useState(false);
  const [pinUnlocked, setPinUnlocked] = useState(false);
  const [pendingSignature, setPendingSignature] = useState<{
    dataUrl: string;
    signerName: string;
    includeVerificationStamp: boolean;
  } | null>(null);

  const [activeAnnotationTool, setActiveAnnotationTool] =
    useState<AnnotationTool>('highlight');
  const [annotationColor, setAnnotationColor] = useState('#facc15');
  const [annotationStroke, setAnnotationStroke] = useState(3);
  const [pendingNoteCoords, setPendingNoteCoords] = useState<{
    pageIndex: number;
    xRatio: number;
    yRatio: number;
  } | null>(null);
  const [noteDraft, setNoteDraft] = useState('');

  const [showOrganizer, setShowOrganizer] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);

  const [isSaving, setIsSaving] = useState(false);
  const [statusToast, setStatusToast] = useState<string | null>(null);

  useEffect(() => {
    setWorkingBytes(file.data);
    setCurrentSha256(file.sha256);
    setIsSignedDoc(file.isSigned);
    setHistory([
      {
        textEdits: [],
        annotations: [],
        signatures: [],
        pageOps: createInitialPageOps(file.pageCount),
      },
    ]);
    setHistoryIndex(0);
  }, [file.id]);

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    let active = true;
    void loadPdfForViewing(workingBytes).then((res) => {
      if (!active) return;
      setParsed(res);
      setHistory((prev) => {
        const first = prev[0];
        if (first && first.pageOps.pageOrder.length !== res.pageCount && prev.length === 1) {
          return [{...first, pageOps: createInitialPageOps(res.pageCount)}];
        }
        return prev;
      });
    });
    return () => {
      active = false;
    };
  }, [workingBytes]);

  const showToast = (msg: string) => {
    setStatusToast(msg);
    window.setTimeout(() => {
      setStatusToast((prev) => (prev === msg ? null : prev));
    }, 3200);
  };

  const commitSnapshot = (updater: (prev: EditorStateSnapshot) => EditorStateSnapshot) => {
    setHistory((prev) => {
      const base = cloneSnapshot(prev[historyIndex]);
      const next = updater(base);
      const sliced = prev.slice(0, historyIndex + 1);
      return [...sliced, next];
    });
    setHistoryIndex((idx) => idx + 1);
  };

  const canUndo = historyIndex > 0;
  const canRedo = historyIndex < history.length - 1;

  const allExtractedItems = useMemo(
    () => (parsed ? parsed.pages.flatMap((p) => p.textItems) : []),
    [parsed],
  );

  const searchMatches = useMemo(
    () => searchExtractedText(allExtractedItems, currentSnapshot.textEdits, searchQuery),
    [allExtractedItems, currentSnapshot.textEdits, searchQuery],
  );

  const highlightedItemIds = useMemo(() => {
    const ids = new Set<string>();
    for (const m of searchMatches) ids.add(m.itemId);
    return ids;
  }, [searchMatches]);

  useEffect(() => {
    if (searchMatches.length > 0 && searchMatches[activeMatchIdx]) {
      const pageIdx = searchMatches[activeMatchIdx].pageIndex;
      const el = pageWrapperRefs.current[pageIdx];
      if (el) el.scrollIntoView({behavior: 'smooth', block: 'center'});
    }
  }, [activeMatchIdx, searchMatches]);

  const renderWidthPx = useMemo(() => {
    const base = Math.min(760, Math.max(300, viewportWidth - 32));
    return Math.round(base * zoomScale);
  }, [viewportWidth, zoomScale]);

  const hasUnsavedEdits =
    currentSnapshot.textEdits.length > 0 ||
    currentSnapshot.annotations.length > 0 ||
    currentSnapshot.signatures.length > 0 ||
    Object.keys(currentSnapshot.pageOps.rotations).length > 0 ||
    currentSnapshot.pageOps.pageOrder.some((v, idx) => v !== idx);

  const triggerDownload = (bytes: Uint8Array, filename: string) => {
    const blob = new Blob([bytes.slice().buffer], {type: 'application/pdf'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename.endsWith('.pdf') ? filename : `${filename}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleSaveToLibrary = async () => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      const {bytes, sha256, pageCount} = await savePdfWithEdits({
        originalBytes: workingBytes,
        textEdits: currentSnapshot.textEdits,
        annotations: currentSnapshot.annotations,
        signatures: currentSnapshot.signatures,
        pageOps: currentSnapshot.pageOps,
        title: file.name,
      });

      const nextBuffer = bytes.slice().buffer;
      const nextSigned = isSignedDoc || currentSnapshot.signatures.length > 0;
      const updatedFile: StoredPdfFile = {
        ...file,
        data: nextBuffer,
        pageCount,
        sizeBytes: bytes.byteLength,
        updatedAt: Date.now(),
        lastOpenedAt: Date.now(),
        isSigned: nextSigned,
        sha256,
      };

      await onSaveDocument(updatedFile);
      setWorkingBytes(nextBuffer);
      setCurrentSha256(sha256);
      setIsSignedDoc(nextSigned);
      setHistory([
        {
          textEdits: [],
          annotations: [],
          signatures: [],
          pageOps: createInitialPageOps(pageCount),
        },
      ]);
      setHistoryIndex(0);
      showToast(t.savedNotice);
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmSaveAs = async (options: {
    newName: string;
    saveToLibrary: boolean;
    downloadFile: boolean;
  }) => {
    const {bytes, sha256, pageCount} = await savePdfWithEdits({
      originalBytes: workingBytes,
      textEdits: currentSnapshot.textEdits,
      annotations: currentSnapshot.annotations,
      signatures: currentSnapshot.signatures,
      pageOps: currentSnapshot.pageOps,
      title: options.newName,
    });

    if (options.downloadFile) {
      triggerDownload(bytes, options.newName);
    }

    if (options.saveToLibrary) {
      const now = Date.now();
      const nextSigned = isSignedDoc || currentSnapshot.signatures.length > 0;
      const newCopy: StoredPdfFile = {
        id: `pdf-copy-${now}-${Math.random().toString(36).slice(2, 6)}`,
        name: options.newName,
        data: bytes.slice().buffer,
        pageCount,
        sizeBytes: bytes.byteLength,
        lastOpenedAt: now,
        updatedAt: now,
        isSigned: nextSigned,
        sha256,
      };
      await onSaveAsDocument(newCopy);
    }
    setShowSaveAsModal(false);
    showToast(t.savedAsNotice);
  };

  const buildExportBytes = async (): Promise<Uint8Array> => {
    if (!hasUnsavedEdits) {
      return new Uint8Array(workingBytes.slice(0));
    }
    const {bytes} = await savePdfWithEdits({
      originalBytes: workingBytes,
      textEdits: currentSnapshot.textEdits,
      annotations: currentSnapshot.annotations,
      signatures: currentSnapshot.signatures,
      pageOps: currentSnapshot.pageOps,
      title: file.name,
    });
    return bytes;
  };

  const handleExportDownload = async () => {
    const bytes = await buildExportBytes();
    triggerDownload(bytes, file.name);
  };

  const handleSharePdf = async () => {
    const bytes = await buildExportBytes();
    const pdfFile = new File([bytes.slice().buffer], file.name, {type: 'application/pdf'});
    if (navigator.share && navigator.canShare?.({files: [pdfFile]})) {
      await navigator.share({
        title: file.name,
        files: [pdfFile],
      }).catch(() => undefined);
    } else {
      await handleExportDownload();
    }
  };

  const handleSelectTextToEdit = (item: ExtractedTextItem | TextEditOverlay) => {
    if ('originalText' in item && !('text' in item)) {
      setEditingTextDraft({
        id: `edit-${item.id}`,
        sourceItemId: item.id,
        pageIndex: item.pageIndex,
        text: item.originalText,
        originalText: item.originalText,
        xRatio: item.xRatio,
        yRatio: item.yRatio,
        widthRatio: item.widthRatio,
        heightRatio: item.heightRatio,
        fontSizePt: item.fontSizePt,
        color: '#111827',
        bold: item.isBold,
        italic: item.isItalic,
        isNew: false,
        coverBackground: true,
      });
    } else {
      setEditingTextDraft(item as TextEditOverlay);
    }
  };

  const handleAddNewTextBlock = () => {
    setEditingTextDraft({
      id: `new-txt-${Date.now()}`,
      pageIndex: 0,
      text: 'New Text',
      originalText: '',
      xRatio: 0.14,
      yRatio: 0.16,
      widthRatio: 0.25,
      heightRatio: 0.035,
      fontSizePt: 13,
      color: '#111827',
      bold: false,
      italic: false,
      isNew: true,
      coverBackground: false,
    });
  };

  const handlePlaceSignatureAt = (pageIndex: number, xRatio: number, yRatio: number) => {
    if (!pendingSignature) return;
    const widthRatio = 0.28;
    const heightRatio = 0.095;
    const clampedX = Math.max(0.02, Math.min(1 - widthRatio, xRatio - widthRatio / 2));
    const clampedY = Math.max(0.02, Math.min(1 - heightRatio, yRatio - heightRatio / 2));
    const sig: PlacedSignature = {
      id: `psig-${Date.now()}`,
      pageIndex,
      dataUrl: pendingSignature.dataUrl,
      signerName: pendingSignature.signerName,
      signedAtIso: new Date().toISOString(),
      xRatio: clampedX,
      yRatio: clampedY,
      widthRatio,
      heightRatio,
      includeVerificationStamp: pendingSignature.includeVerificationStamp,
    };
    commitSnapshot((prev) => ({
      ...prev,
      signatures: [...prev.signatures, sig],
    }));
    setPendingSignature(null);
    showToast(t.signatureAppliedNotice);
  };

  const handleMergePdfFile = async (extraFile: File) => {
    const extraBuf = await extraFile.arrayBuffer();
    const {bytes, pageCount, sha256} = await mergeAnotherPdf(workingBytes, extraBuf);
    const nextBuffer = bytes.slice().buffer;
    setWorkingBytes(nextBuffer);
    setCurrentSha256(sha256);
    setHistory([
      {
        textEdits: [],
        annotations: [],
        signatures: [],
        pageOps: createInitialPageOps(pageCount),
      },
    ]);
    setHistoryIndex(0);
  };

  const handleDeletePagePos = (pos: number) => {
    if (currentSnapshot.pageOps.pageOrder.length <= 1) {
      showToast(t.cannotDeleteLastPage);
      return;
    }
    commitSnapshot((prev) => ({
      ...prev,
      pageOps: deletePageAtPosition(prev.pageOps, pos),
    }));
  };

  const drawTools: Array<{id: AnnotationTool; label: string; icon: React.ReactNode}> = [
    {id: 'pen', label: t.toolPen, icon: <Pen className="h-4 w-4" />},
    {id: 'line', label: t.toolLine, icon: <Minus className="h-4 w-4" />},
    {id: 'rect', label: t.toolRect, icon: <Square className="h-4 w-4" />},
    {id: 'circle', label: t.toolCircle, icon: <Circle className="h-4 w-4" />},
    {id: 'whiteout', label: t.toolWhiteout, icon: <Eraser className="h-4 w-4" />},
  ];

  const annotationTools: Array<{id: AnnotationTool; label: string; icon: React.ReactNode}> = [
    {id: 'highlight', label: t.toolHighlight, icon: <Highlighter className="h-4 w-4" />},
    {id: 'note', label: t.toolNote, icon: <MessageSquare className="h-4 w-4" />},
    {id: 'rect', label: t.toolRect, icon: <Square className="h-4 w-4" />},
    {id: 'whiteout', label: t.toolWhiteout, icon: <Eraser className="h-4 w-4" />},
  ];

  return (
    <div className="flex h-dvh flex-col bg-slate-100 dark:bg-slate-950">
      {/* Top Contextual Toolbar */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            aria-label={t.back}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          >
            <ArrowLeft className="h-5 w-5 rtl:rotate-180" />
          </button>
          <div className="min-w-0">
            <h1 className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100 max-w-[110px] sm:max-w-[240px]">
              {file.name}
            </h1>
            {(isSignedDoc || currentSha256) && (
              <p className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {isSignedDoc && (
                  <span className="inline-flex items-center gap-0.5 text-emerald-700 dark:text-emerald-400 font-medium">
                    <ShieldCheck className="h-3 w-3" />
                    {t.signedBadge}
                  </span>
                )}
                {currentSha256 && (
                  <span className="hidden md:inline font-mono">
                    {isSignedDoc ? '· ' : ''}
                    {formatShortHexHash(currentSha256, 8)}
                  </span>
                )}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            disabled={!canUndo}
            onClick={() => setHistoryIndex((i) => Math.max(0, i - 1))}
            aria-label={t.undo}
            className="min-h-[40px] min-w-[36px] inline-flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={() => setHistoryIndex((i) => Math.min(history.length - 1, i + 1))}
            aria-label={t.redo}
            className="min-h-[40px] min-w-[36px] inline-flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
          >
            <Redo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setShowSearch((s) => !s)}
            aria-label={t.searchInPdf}
            aria-pressed={showSearch}
            className={`hidden sm:inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl transition-colors ${
              showSearch
                ? 'accent-soft-bg accent-text'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Search className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setNightPaper((n) => !n)}
            aria-label={t.nightPaper}
            aria-pressed={nightPaper}
            className={`hidden md:inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl transition-colors ${
              nightPaper
                ? 'accent-soft-bg accent-text'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Moon className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => void handleSaveToLibrary()}
            disabled={isSaving}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl accent-bg px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{t.save}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowSaveAsModal(true)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <FileDown className="h-3.5 w-3.5" />
            <span>{t.saveAs}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleExportDownload()}
            aria-label={t.exportPdf}
            className="hidden sm:inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Download className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => void handleSharePdf()}
            aria-label={t.sharePdf}
            className="hidden lg:inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Share2 className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Expandable Search Bar */}
      {showSearch && (
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2">
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setActiveMatchIdx(0);
            }}
            placeholder={t.searchPlaceholder}
            autoFocus
            className="min-h-[40px] flex-1 min-w-[180px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100"
          />
          <span className="text-xs font-medium tabular-nums text-slate-500 dark:text-slate-400">
            {searchQuery.trim()
              ? searchMatches.length === 0
                ? t.noMatches
                : `${activeMatchIdx + 1} / ${searchMatches.length} ${t.matchesFound}`
              : ''}
          </span>
          {searchMatches.length > 1 && (
            <button
              type="button"
              onClick={() => setActiveMatchIdx((i) => (i + 1) % searchMatches.length)}
              className="min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 px-3 text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              Next
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setShowSearch(false);
              setSearchQuery('');
            }}
            aria-label={t.close}
            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-500"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Contextual Mode Sub-bar */}
      {mode === 'editText' && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 px-4 py-2">
          <p className="text-xs text-slate-600 dark:text-slate-300">
            {t.editTextHint} ({allExtractedItems.length} {t.editableBlocksCount})
          </p>
          <button
            type="button"
            onClick={handleAddNewTextBlock}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl accent-bg px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{t.addNewText}</span>
          </button>
        </div>
      )}

      {mode === 'draw' && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 px-4 py-2">
          <div className="flex flex-wrap items-center gap-1">
            {drawTools.map((tool) => (
              <button
                key={tool.id}
                type="button"
                onClick={() => setActiveAnnotationTool(tool.id)}
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  activeAnnotationTool === tool.id
                    ? 'accent-bg text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                {tool.icon}
                <span>{tool.label}</span>
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            {['#111827', '#dc2626', '#2563eb', '#059669', '#d97706'].map((col) => (
              <button
                key={col}
                type="button"
                onClick={() => setAnnotationColor(col)}
                aria-label={`Draw color ${col}`}
                className={`h-6 w-6 rounded-full border-2 ${
                  annotationColor === col
                    ? 'border-slate-900 dark:border-white scale-110'
                    : 'border-transparent'
                }`}
                style={{backgroundColor: col}}
              />
            ))}
            <select
              value={annotationStroke}
              onChange={(e) => setAnnotationStroke(Number(e.target.value))}
              aria-label={t.strokeSize}
              className="min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 text-xs text-slate-800 dark:text-slate-200"
            >
              <option value={2}>2px</option>
              <option value={3}>3px</option>
              <option value={6}>6px</option>
              <option value={10}>10px</option>
            </select>
            {currentSnapshot.annotations.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  commitSnapshot((prev) => ({
                    ...prev,
                    annotations: [],
                  }))
                }
                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-red-200 dark:border-red-900/50 px-2.5 text-xs font-medium text-red-600 dark:text-red-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{t.clearDrawings}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {mode === 'sign' && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 px-4 py-2">
          <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
            {pendingSignature ? t.tapPageToPlaceSignature : t.signDocumentTitle}
          </p>
          <button
            type="button"
            onClick={() => setShowSignatureModal(true)}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl accent-bg px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap"
          >
            <PenTool className="h-3.5 w-3.5" />
            <span>{t.signDocumentTitle}</span>
          </button>
        </div>
      )}

      {mode === 'annotate' && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 px-4 py-2">
          <div className="flex flex-wrap items-center gap-1">
            {annotationTools.map((tool) => (
              <button
                key={tool.id}
                type="button"
                onClick={() => {
                  setActiveAnnotationTool(tool.id);
                  if (tool.id === 'highlight') setAnnotationColor('#facc15');
                  else if (tool.id === 'rect') setAnnotationColor('#dc2626');
                }}
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  activeAnnotationTool === tool.id
                    ? 'accent-bg text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                {tool.icon}
                <span>{tool.label}</span>
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            {['#facc15', '#dc2626', '#2563eb', '#059669'].map((col) => (
              <button
                key={col}
                type="button"
                onClick={() => setAnnotationColor(col)}
                aria-label={`Annotation color ${col}`}
                className={`h-6 w-6 rounded-full border-2 ${
                  annotationColor === col
                    ? 'border-slate-900 dark:border-white scale-110'
                    : 'border-transparent'
                }`}
                style={{backgroundColor: col}}
              />
            ))}
          </div>
        </div>
      )}

      {/* Main PDF Scroll Viewport */}
      <div
        ref={scrollContainerRef}
        className="relative flex-1 overflow-y-auto overflow-x-auto px-3 py-5"
      >
        <div className="mx-auto flex flex-col items-center gap-6 pb-8">
          {!parsed ? (
            <div className="py-20 text-sm text-slate-500 dark:text-slate-400">
              Loading PDF...
            </div>
          ) : (
            currentSnapshot.pageOps.pageOrder.map((origIdx, pos) => {
              const pageInfo = origIdx >= 0 ? parsed.pages[origIdx] : undefined;
              return (
                <div
                  key={`page-pos-${pos}-${origIdx}`}
                  ref={(el) => {
                    pageWrapperRefs.current[origIdx >= 0 ? origIdx : pos] = el;
                  }}
                >
                  <PdfPageCanvas
                    pdfProxy={parsed.pdfProxy}
                    sourcePageIndex={origIdx}
                    displayPageNumber={pos + 1}
                    totalPages={currentSnapshot.pageOps.pageOrder.length}
                    rotationDeg={currentSnapshot.pageOps.rotations[pos] ?? 0}
                    renderWidthPx={renderWidthPx}
                    nightPaper={nightPaper}
                    mode={mode}
                    activeAnnotationTool={activeAnnotationTool}
                    annotationColor={annotationColor}
                    annotationStroke={annotationStroke}
                    extractedItems={pageInfo?.textItems ?? []}
                    textEdits={currentSnapshot.textEdits}
                    annotations={currentSnapshot.annotations}
                    signatures={currentSnapshot.signatures}
                    hasPendingSignature={Boolean(pendingSignature)}
                    highlightedItemIds={highlightedItemIds}
                    deletePageLabel={t.deletePageShort}
                    onSelectTextToEdit={handleSelectTextToEdit}
                    onAddAnnotation={(ann: PdfAnnotation) => {
                      commitSnapshot((prev) => ({
                        ...prev,
                        annotations: [...prev.annotations, ann],
                      }));
                    }}
                    onDeleteAnnotation={(id: string) => {
                      commitSnapshot((prev) => ({
                        ...prev,
                        annotations: prev.annotations.filter((a) => a.id !== id),
                      }));
                    }}
                    onPlaceSignatureAt={handlePlaceSignatureAt}
                    onDeleteSignature={(id: string) => {
                      commitSnapshot((prev) => ({
                        ...prev,
                        signatures: prev.signatures.filter((s) => s.id !== id),
                      }));
                    }}
                    onRequestNoteText={(pageIndex, xRatio, yRatio) => {
                      setPendingNoteCoords({pageIndex, xRatio, yRatio});
                      setNoteDraft('');
                    }}
                    onDeleteThisPage={() => handleDeletePagePos(pos)}
                  />
                </div>
              );
            })
          )}
        </div>

        {/* Floating Zoom Control */}
        <div className="fixed bottom-20 end-4 z-30 flex items-center gap-1 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-1 shadow-lg backdrop-blur-md">
          <button
            type="button"
            onClick={() => setZoomScale((z) => Math.max(0.6, Number((z - 0.15).toFixed(2))))}
            aria-label={t.zoomOut}
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setZoomScale(1)}
            aria-label={t.fitWidth}
            className="min-h-[40px] px-2 text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-200"
          >
            {Math.round(zoomScale * 100)}%
          </button>
          <button
            type="button"
            onClick={() => setZoomScale((z) => Math.min(2.2, Number((z + 0.15).toFixed(2))))}
            aria-label={t.zoomIn}
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
        </div>

        {statusToast && (
          <div
            role="status"
            className="fixed top-16 start-1/2 -translate-x-1/2 rtl:translate-x-1/2 z-40 flex items-center gap-2 rounded-xl bg-slate-900 dark:bg-slate-100 px-4 py-2 text-xs font-medium text-white dark:text-slate-900 shadow-lg"
          >
            <Check className="h-4 w-4 text-emerald-400 dark:text-emerald-600" />
            <span>{statusToast}</span>
          </div>
        )}
      </div>

      {/* Bottom Editor Dock */}
      <nav
        aria-label="PDF Editor tools"
        className="grid h-16 shrink-0 grid-cols-6 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pb-safe"
      >
        <button
          type="button"
          onClick={() => {
            setMode('read');
            setPendingSignature(null);
          }}
          className={`flex flex-col items-center justify-center gap-0.5 text-[10px] sm:text-[11px] font-medium transition-colors ${
            mode === 'read' ? 'accent-text font-semibold' : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <BookOpen className="h-5 w-5" />
          <span className="truncate max-w-full px-0.5">{t.modeRead}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setMode('editText');
            setPendingSignature(null);
          }}
          className={`flex flex-col items-center justify-center gap-0.5 text-[10px] sm:text-[11px] font-medium transition-colors ${
            mode === 'editText'
              ? 'accent-text font-semibold'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Type className="h-5 w-5" />
          <span className="truncate max-w-full px-0.5">{t.modeEditText}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setMode('draw');
            setActiveAnnotationTool('pen');
            setAnnotationColor('#dc2626');
            setPendingSignature(null);
          }}
          className={`flex flex-col items-center justify-center gap-0.5 text-[10px] sm:text-[11px] font-medium transition-colors ${
            mode === 'draw' ? 'accent-text font-semibold' : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Brush className="h-5 w-5" />
          <span className="truncate max-w-full px-0.5">{t.modeDraw}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setMode('sign');
            setShowSignatureModal(true);
          }}
          className={`flex flex-col items-center justify-center gap-0.5 text-[10px] sm:text-[11px] font-medium transition-colors ${
            mode === 'sign' ? 'accent-text font-semibold' : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <PenTool className="h-5 w-5" />
          <span className="truncate max-w-full px-0.5">{t.modeSign}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setMode('annotate');
            setActiveAnnotationTool('highlight');
            setAnnotationColor('#facc15');
            setPendingSignature(null);
          }}
          className={`flex flex-col items-center justify-center gap-0.5 text-[10px] sm:text-[11px] font-medium transition-colors ${
            mode === 'annotate'
              ? 'accent-text font-semibold'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Highlighter className="h-5 w-5" />
          <span className="truncate max-w-full px-0.5">{t.modeAnnotate}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setShowOrganizer(true);
          }}
          className={`flex flex-col items-center justify-center gap-0.5 text-[10px] sm:text-[11px] font-medium transition-colors ${
            showOrganizer
              ? 'accent-text font-semibold'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Layers className="h-5 w-5" />
          <span className="truncate max-w-full px-0.5">{t.modePages}</span>
        </button>
      </nav>

      {/* Modals */}
      {showSaveAsModal && (
        <SaveAsModal
          t={t}
          currentName={file.name}
          onClose={() => setShowSaveAsModal(false)}
          onConfirmSaveAs={handleConfirmSaveAs}
        />
      )}

      {editingTextDraft && (
        <TextEditModal
          t={t}
          draft={editingTextDraft}
          onClose={() => setEditingTextDraft(null)}
          onApply={(updated) => {
            commitSnapshot((prev) => ({
              ...prev,
              textEdits: mergeTextOverlay(prev.textEdits, updated),
            }));
            setEditingTextDraft(null);
          }}
          onRevertOrDelete={(id) => {
            commitSnapshot((prev) => ({
              ...prev,
              textEdits: prev.textEdits.filter((e) => e.id !== id),
            }));
            setEditingTextDraft(null);
          }}
        />
      )}

      {showSignatureModal && (
        <SignatureModal
          t={t}
          savedSignatures={savedSignatures}
          requirePin={requirePinToSign}
          signingPinHash={signingPinHash}
          pinUnlocked={pinUnlocked}
          onUnlockPin={() => setPinUnlocked(true)}
          onClose={() => setShowSignatureModal(false)}
          onConfirmSignature={async (payload) => {
            if (payload.saveForReuse) {
              await onSaveSignatureForReuse(payload.signerName, payload.dataUrl);
            }
            setPendingSignature({
              dataUrl: payload.dataUrl,
              signerName: payload.signerName,
              includeVerificationStamp: payload.includeVerificationStamp,
            });
            setShowSignatureModal(false);
            setMode('sign');
          }}
        />
      )}

      {showOrganizer && (
        <PageOrganizerPanel
          t={t}
          pageOps={currentSnapshot.pageOps}
          onMovePage={(fromPos, toPos) => {
            commitSnapshot((prev) => ({
              ...prev,
              pageOps: movePageInOrder(prev.pageOps, fromPos, toPos),
            }));
          }}
          onRotatePage={(pos) => {
            commitSnapshot((prev) => ({
              ...prev,
              pageOps: rotatePageAtPosition(prev.pageOps, pos, 90),
            }));
          }}
          onInsertBlankAfter={(pos) => {
            commitSnapshot((prev) => ({
              ...prev,
              pageOps: insertBlankPageAfter(prev.pageOps, pos),
            }));
          }}
          onDeletePage={(pos) => handleDeletePagePos(pos)}
          onMergePdfFile={(f) => {
            void handleMergePdfFile(f);
            setShowOrganizer(false);
          }}
          onClose={() => setShowOrganizer(false)}
        />
      )}

      {pendingNoteCoords && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={t.toolNote}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (noteDraft.trim()) {
                commitSnapshot((prev) => ({
                  ...prev,
                  annotations: [
                    ...prev.annotations,
                    {
                      id: `note-${Date.now()}`,
                      pageIndex: pendingNoteCoords.pageIndex,
                      type: 'note',
                      color: '#facc15',
                      strokeWidth: 2,
                      xRatio: pendingNoteCoords.xRatio,
                      yRatio: pendingNoteCoords.yRatio,
                      widthRatio: 0.2,
                      heightRatio: 0.04,
                      noteText: noteDraft.trim(),
                    },
                  ],
                }));
              }
              setPendingNoteCoords(null);
            }}
            className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xl space-y-4"
          >
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 accent-text" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t.notePrompt}
              </h3>
            </div>
            <input
              type="text"
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              autoFocus
              className="min-h-[44px] w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingNoteCoords(null)}
                className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                {t.close}
              </button>
              <button
                type="submit"
                className="min-h-[40px] rounded-xl accent-bg px-4 text-xs font-semibold text-white"
              >
                {t.applyEdit}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
