import React, {useEffect, useRef, useState} from 'react';
import type * as pdfjsLib from 'pdfjs-dist';
import {MessageSquare, Trash2, X} from 'lucide-react';
import type {
  AnnotationTool,
  EditorMode,
  ExtractedTextItem,
  PdfAnnotation,
  PlacedSignature,
  TextEditOverlay,
} from '../types/pdf';
import {normalizeRect} from '../utils/pdfGeometry';
import {renderPdfPage} from '../utils/pdfEngine';

interface PdfPageCanvasProps {
  pdfProxy: pdfjsLib.PDFDocumentProxy | null;
  sourcePageIndex: number; // -1 for inserted blank page
  displayPageNumber: number;
  totalPages: number;
  rotationDeg: number;
  renderWidthPx: number;
  nightPaper: boolean;
  mode: EditorMode;
  activeAnnotationTool: AnnotationTool;
  annotationColor: string;
  annotationStroke: number;
  extractedItems: ExtractedTextItem[];
  textEdits: TextEditOverlay[];
  annotations: PdfAnnotation[];
  signatures: PlacedSignature[];
  hasPendingSignature: boolean;
  highlightedItemIds: Set<string>;
  deletePageLabel: string;
  onSelectTextToEdit: (item: ExtractedTextItem | TextEditOverlay) => void;
  onAddAnnotation: (ann: PdfAnnotation) => void;
  onDeleteAnnotation: (id: string) => void;
  onPlaceSignatureAt: (pageIndex: number, xRatio: number, yRatio: number) => void;
  onDeleteSignature: (id: string) => void;
  onRequestNoteText: (pageIndex: number, xRatio: number, yRatio: number) => void;
  onDeleteThisPage: () => void;
}

export const PdfPageCanvas: React.FC<PdfPageCanvasProps> = ({
  pdfProxy,
  sourcePageIndex,
  displayPageNumber,
  totalPages,
  rotationDeg,
  renderWidthPx,
  nightPaper,
  mode,
  activeAnnotationTool,
  annotationColor,
  annotationStroke,
  extractedItems,
  textEdits,
  annotations,
  signatures,
  hasPendingSignature,
  highlightedItemIds,
  deletePageLabel,
  onSelectTextToEdit,
  onAddAnnotation,
  onDeleteAnnotation,
  onPlaceSignatureAt,
  onDeleteSignature,
  onRequestNoteText,
  onDeleteThisPage,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);

  const [pageSize, setPageSize] = useState({
    width: renderWidthPx,
    height: Math.round(renderWidthPx * 1.414),
  });
  const [dragStart, setDragStart] = useState<{x: number; y: number} | null>(null);
  const [dragCurrent, setDragCurrent] = useState<{x: number; y: number} | null>(null);
  const [penPoints, setPenPoints] = useState<Array<{x: number; y: number}>>([]);

  useEffect(() => {
    let cancelled = false;
    const draw = async () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      if (sourcePageIndex === -1 || !pdfProxy) {
        const w = renderWidthPx;
        const h = Math.round(renderWidthPx * 1.414);
        canvas.width = w;
        canvas.height = h;
        canvas.style.width = `${w}px`;
        canvas.style.height = `${h}px`;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
        }
        if (!cancelled) setPageSize({width: w, height: h});
        return;
      }

      const {cssWidth, cssHeight} = await renderPdfPage(
        pdfProxy,
        sourcePageIndex + 1,
        canvas,
        renderWidthPx,
      );
      if (!cancelled) setPageSize({width: cssWidth, height: cssHeight});
    };

    void draw();
    return () => {
      cancelled = true;
    };
  }, [pdfProxy, sourcePageIndex, renderWidthPx]);

  const effectivePageIndex = sourcePageIndex === -1 ? displayPageNumber - 1 : sourcePageIndex;

  const pageTextEdits = textEdits.filter((e) => e.pageIndex === effectivePageIndex);
  const editedBySourceId = new Map<string, TextEditOverlay>();
  for (const e of pageTextEdits) {
    if (e.sourceItemId) editedBySourceId.set(e.sourceItemId, e);
  }
  const newTextBlocks = pageTextEdits.filter((e) => e.isNew);
  const pageAnnotations = annotations.filter((a) => a.pageIndex === effectivePageIndex);
  const pageSignatures = signatures.filter((s) => s.pageIndex === effectivePageIndex);

  const isPointerDrawingMode = mode === 'draw' || mode === 'annotate';

  const getRelativePoint = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = overlayRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return {x: 0.5, y: 0.5};
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handleOverlayPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const pt = getRelativePoint(e);
    if (mode === 'sign' && hasPendingSignature) {
      onPlaceSignatureAt(effectivePageIndex, pt.x, pt.y);
      return;
    }
    if (!isPointerDrawingMode) return;
    if (activeAnnotationTool === 'note') {
      onRequestNoteText(effectivePageIndex, pt.x, pt.y);
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragStart(pt);
    setDragCurrent(pt);
    if (activeAnnotationTool === 'pen') {
      setPenPoints([pt]);
    }
  };

  const handleOverlayPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isPointerDrawingMode || !dragStart) return;
    const pt = getRelativePoint(e);
    setDragCurrent(pt);
    if (activeAnnotationTool === 'pen') {
      setPenPoints((prev) => [...prev, pt]);
    }
  };

  const handleOverlayPointerUp = () => {
    if (!isPointerDrawingMode || !dragStart || !dragCurrent) {
      setDragStart(null);
      setDragCurrent(null);
      setPenPoints([]);
      return;
    }

    const id = `ann-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    if (activeAnnotationTool === 'pen' && penPoints.length > 1) {
      onAddAnnotation({
        id,
        pageIndex: effectivePageIndex,
        type: 'pen',
        color: annotationColor,
        strokeWidth: annotationStroke,
        xRatio: 0,
        yRatio: 0,
        widthRatio: 1,
        heightRatio: 1,
        points: penPoints,
      });
    } else if (activeAnnotationTool === 'line') {
      const dist = Math.hypot(dragCurrent.x - dragStart.x, dragCurrent.y - dragStart.y);
      if (dist > 0.012) {
        onAddAnnotation({
          id,
          pageIndex: effectivePageIndex,
          type: 'line',
          color: annotationColor,
          strokeWidth: annotationStroke,
          xRatio: Math.min(dragStart.x, dragCurrent.x),
          yRatio: Math.min(dragStart.y, dragCurrent.y),
          widthRatio: Math.abs(dragCurrent.x - dragStart.x),
          heightRatio: Math.abs(dragCurrent.y - dragStart.y),
          points: [dragStart, dragCurrent],
        });
      }
    } else if (activeAnnotationTool !== 'pen') {
      const box = normalizeRect(dragStart.x, dragStart.y, dragCurrent.x, dragCurrent.y);
      if (box.widthRatio > 0.015 || box.heightRatio > 0.012) {
        onAddAnnotation({
          id,
          pageIndex: effectivePageIndex,
          type: activeAnnotationTool,
          color: activeAnnotationTool === 'whiteout' ? '#ffffff' : annotationColor,
          strokeWidth: annotationStroke,
          ...box,
        });
      }
    }

    setDragStart(null);
    setDragCurrent(null);
    setPenPoints([]);
  };

  const previewRect =
    dragStart &&
    dragCurrent &&
    activeAnnotationTool !== 'pen' &&
    activeAnnotationTool !== 'line'
      ? normalizeRect(dragStart.x, dragStart.y, dragCurrent.x, dragCurrent.y)
      : null;

  return (
    <div className="flex flex-col items-center">
      <div
        ref={overlayRef}
        data-testid={`pdf-page-${displayPageNumber}`}
        onPointerDown={handleOverlayPointerDown}
        onPointerMove={handleOverlayPointerMove}
        onPointerUp={handleOverlayPointerUp}
        style={{
          width: `${pageSize.width}px`,
          height: `${pageSize.height}px`,
          transform: rotationDeg ? `rotate(${rotationDeg}deg)` : undefined,
        }}
        className={`relative overflow-hidden rounded-lg bg-white shadow-md ring-1 ring-slate-200 dark:ring-slate-700 select-none ${
          isPointerDrawingMode
            ? 'cursor-crosshair touch-none'
            : mode === 'sign' && hasPendingSignature
            ? 'cursor-cell'
            : ''
        }`}
      >
        <canvas
          ref={canvasRef}
          className={`block ${nightPaper ? 'invert hue-rotate-180 contrast-90' : ''}`}
        />

        {/* Search Match Highlights */}
        {extractedItems
          .filter((item) => highlightedItemIds.has(item.id))
          .map((item) => (
            <div
              key={`match-${item.id}`}
              style={{
                left: `${item.xRatio * 100}%`,
                top: `${item.yRatio * 100}%`,
                width: `${item.widthRatio * 100}%`,
                height: `${item.heightRatio * 100}%`,
              }}
              className="pointer-events-none absolute bg-amber-300/50 ring-2 ring-amber-500 rounded-xs"
            />
          ))}

        {/* Rendered Edited Text Overlays */}
        {pageTextEdits.map((edit) => (
          <div
            key={`render-${edit.id}`}
            style={{
              left: `${edit.xRatio * 100}%`,
              top: `${edit.yRatio * 100}%`,
              minWidth: `${edit.widthRatio * 100}%`,
              minHeight: `${edit.heightRatio * 100}%`,
              fontSize: `${Math.max(8, (edit.fontSizePt * pageSize.width) / 595)}px`,
              color: edit.color,
              fontWeight: edit.bold ? 700 : 400,
              fontStyle: edit.italic ? 'italic' : 'normal',
            }}
            className={`pointer-events-none absolute z-10 px-0.5 leading-tight whitespace-pre-wrap ${
              edit.coverBackground ? 'bg-white' : ''
            }`}
          >
            {edit.text}
          </div>
        ))}

        {/* Interactive Clickable Text Blocks in Edit Text mode */}
        {mode === 'editText' && (
          <div className="absolute inset-0 z-20">
            {extractedItems.map((item) => {
              const edited = editedBySourceId.get(item.id);
              const label = edited ? edited.text : item.originalText;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectTextToEdit(edited ?? item);
                  }}
                  aria-label={`Edit text: ${label}`}
                  style={{
                    left: `${item.xRatio * 100}%`,
                    top: `${item.yRatio * 100}%`,
                    width: `${Math.max(item.widthRatio * 100, 4)}%`,
                    height: `${Math.max(item.heightRatio * 100, 2.2)}%`,
                  }}
                  className={`absolute rounded-xs border transition-colors text-transparent ${
                    edited
                      ? 'border-emerald-500 bg-emerald-400/15 hover:bg-emerald-400/25'
                      : 'border-dashed border-blue-500/70 bg-blue-400/10 hover:bg-blue-400/25'
                  }`}
                >
                  {label}
                </button>
              );
            })}

            {newTextBlocks.map((block) => (
              <button
                key={block.id}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectTextToEdit(block);
                }}
                aria-label={`Edit added text: ${block.text}`}
                style={{
                  left: `${block.xRatio * 100}%`,
                  top: `${block.yRatio * 100}%`,
                  minWidth: `${Math.max(block.widthRatio * 100, 14)}%`,
                  minHeight: `${Math.max(block.heightRatio * 100, 3.2)}%`,
                }}
                className="absolute rounded-xs border border-emerald-600 bg-emerald-400/15 hover:bg-emerald-400/25 text-transparent"
              >
                {block.text}
              </button>
            ))}
          </div>
        )}

        {/* Vector SVG Annotation & Drawing Layer */}
        <svg
          className="pointer-events-none absolute inset-0 z-15 h-full w-full"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
        >
          {pageAnnotations.map((ann) => {
            if (ann.type === 'highlight') {
              return (
                <rect
                  key={ann.id}
                  x={ann.xRatio * 100}
                  y={ann.yRatio * 100}
                  width={ann.widthRatio * 100}
                  height={ann.heightRatio * 100}
                  fill={ann.color}
                  fillOpacity={0.35}
                />
              );
            }
            if (ann.type === 'whiteout') {
              return (
                <rect
                  key={ann.id}
                  x={ann.xRatio * 100}
                  y={ann.yRatio * 100}
                  width={ann.widthRatio * 100}
                  height={ann.heightRatio * 100}
                  fill="#ffffff"
                />
              );
            }
            if (ann.type === 'rect') {
              return (
                <rect
                  key={ann.id}
                  x={ann.xRatio * 100}
                  y={ann.yRatio * 100}
                  width={ann.widthRatio * 100}
                  height={ann.heightRatio * 100}
                  fill="none"
                  stroke={ann.color}
                  strokeWidth={Math.max(0.35, ann.strokeWidth * 0.2)}
                />
              );
            }
            if (ann.type === 'circle') {
              return (
                <ellipse
                  key={ann.id}
                  cx={(ann.xRatio + ann.widthRatio / 2) * 100}
                  cy={(ann.yRatio + ann.heightRatio / 2) * 100}
                  rx={(ann.widthRatio * 100) / 2}
                  ry={(ann.heightRatio * 100) / 2}
                  fill="none"
                  stroke={ann.color}
                  strokeWidth={Math.max(0.35, ann.strokeWidth * 0.2)}
                />
              );
            }
            if (ann.type === 'line' && ann.points && ann.points.length >= 2) {
              const p1 = ann.points[0];
              const p2 = ann.points[ann.points.length - 1];
              return (
                <line
                  key={ann.id}
                  x1={p1.x * 100}
                  y1={p1.y * 100}
                  x2={p2.x * 100}
                  y2={p2.y * 100}
                  stroke={ann.color}
                  strokeWidth={Math.max(0.35, ann.strokeWidth * 0.22)}
                  strokeLinecap="round"
                />
              );
            }
            if (ann.type === 'pen' && ann.points && ann.points.length > 1) {
              const pts = ann.points.map((p) => `${p.x * 100},${p.y * 100}`).join(' ');
              return (
                <polyline
                  key={ann.id}
                  points={pts}
                  fill="none"
                  stroke={ann.color}
                  strokeWidth={Math.max(0.35, ann.strokeWidth * 0.22)}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              );
            }
            return null;
          })}

          {previewRect && activeAnnotationTool === 'circle' && (
            <ellipse
              cx={(previewRect.xRatio + previewRect.widthRatio / 2) * 100}
              cy={(previewRect.yRatio + previewRect.heightRatio / 2) * 100}
              rx={(previewRect.widthRatio * 100) / 2}
              ry={(previewRect.heightRatio * 100) / 2}
              fill="none"
              stroke={annotationColor}
              strokeWidth={0.4}
              strokeDasharray="1 1"
            />
          )}

          {previewRect && activeAnnotationTool !== 'circle' && (
            <rect
              x={previewRect.xRatio * 100}
              y={previewRect.yRatio * 100}
              width={previewRect.widthRatio * 100}
              height={previewRect.heightRatio * 100}
              fill={
                activeAnnotationTool === 'highlight'
                  ? annotationColor
                  : activeAnnotationTool === 'whiteout'
                  ? '#ffffff'
                  : 'none'
              }
              fillOpacity={activeAnnotationTool === 'highlight' ? 0.35 : 1}
              stroke={activeAnnotationTool === 'rect' ? annotationColor : '#64748b'}
              strokeWidth={0.4}
              strokeDasharray="1 1"
            />
          )}

          {dragStart && dragCurrent && activeAnnotationTool === 'line' && (
            <line
              x1={dragStart.x * 100}
              y1={dragStart.y * 100}
              x2={dragCurrent.x * 100}
              y2={dragCurrent.y * 100}
              stroke={annotationColor}
              strokeWidth={Math.max(0.35, annotationStroke * 0.22)}
              strokeDasharray="1 1"
            />
          )}

          {penPoints.length > 1 && (
            <polyline
              points={penPoints.map((p) => `${p.x * 100},${p.y * 100}`).join(' ')}
              fill="none"
              stroke={annotationColor}
              strokeWidth={Math.max(0.35, annotationStroke * 0.22)}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
        </svg>

        {/* Sticky Notes */}
        {pageAnnotations
          .filter((a) => a.type === 'note')
          .map((note) => (
            <div
              key={note.id}
              style={{left: `${note.xRatio * 100}%`, top: `${note.yRatio * 100}%`}}
              className="absolute z-25 flex items-center gap-1 rounded-lg border border-amber-400 bg-amber-100 px-2 py-1 text-[11px] font-medium text-amber-950 shadow-sm max-w-[180px]"
            >
              <MessageSquare className="h-3 w-3 shrink-0" />
              <span className="truncate">{note.noteText}</span>
              {isPointerDrawingMode && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteAnnotation(note.id);
                  }}
                  aria-label="Remove note"
                  className="ms-1 text-amber-800 hover:text-red-700"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          ))}

        {/* Placed Signatures */}
        {pageSignatures.map((sig) => (
          <div
            key={sig.id}
            style={{
              left: `${sig.xRatio * 100}%`,
              top: `${sig.yRatio * 100}%`,
              width: `${sig.widthRatio * 100}%`,
            }}
            className="absolute z-25 group"
          >
            <img
              src={sig.dataUrl}
              alt={`Signature by ${sig.signerName}`}
              className="w-full h-auto object-contain pointer-events-none"
            />
            {sig.includeVerificationStamp && (
              <p className="text-[8px] leading-tight text-slate-600 bg-white/85 px-1 rounded-xs truncate">
                {sig.signerName} · {sig.signedAtIso.slice(0, 10)}
              </p>
            )}
            {mode === 'sign' && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteSignature(sig.id);
                }}
                aria-label={`Remove signature by ${sig.signerName}`}
                className="absolute -top-2 -end-2 flex h-6 w-6 items-center justify-center rounded-full bg-red-600 text-white shadow"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        ))}
      </div>

      <div className="mt-2 flex items-center gap-3">
        <span className="text-xs font-medium tabular-nums text-slate-500 dark:text-slate-400">
          {displayPageNumber} / {totalPages}
        </span>
        {totalPages > 1 && (
          <button
            type="button"
            onClick={onDeleteThisPage}
            aria-label={`${deletePageLabel} ${displayPageNumber}`}
            className="inline-flex min-h-[32px] items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{deletePageLabel}</span>
          </button>
        )}
      </div>
    </div>
  );
};
