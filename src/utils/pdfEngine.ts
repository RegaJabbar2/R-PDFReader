import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {degrees, PDFDocument, rgb, StandardFonts} from 'pdf-lib';
import type {
  ExtractedTextItem,
  PageOperationState,
  PdfAnnotation,
  PlacedSignature,
  ScanFilter,
  ScannedPage,
  TextEditOverlay,
} from '../types/pdf';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface ParsedPdfPage {
  pageIndex: number;
  widthPt: number;
  heightPt: number;
  textItems: ExtractedTextItem[];
}

export interface ParsedPdfResult {
  pdfProxy: pdfjsLib.PDFDocumentProxy;
  pageCount: number;
  pages: ParsedPdfPage[];
}

export async function computeSha256Hex(bytes: Uint8Array | ArrayBuffer): Promise<string> {
  const buffer = bytes instanceof Uint8Array ? bytes.slice().buffer : bytes;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback deterministic checksum if subtle is unavailable
  const view = new Uint8Array(buffer);
  let acc = 0x811c9dc5;
  for (let i = 0; i < view.length; i++) {
    acc ^= view[i];
    acc = Math.imul(acc, 0x01000193);
  }
  return (acc >>> 0).toString(16).padStart(16, '0');
}

export async function loadPdfForViewing(data: ArrayBuffer): Promise<ParsedPdfResult> {
  const copy = new Uint8Array(data.slice(0));
  const loadingTask = pdfjsLib.getDocument({data: copy});
  const pdfProxy = await loadingTask.promise;
  const pageCount = pdfProxy.numPages;
  const pages: ParsedPdfPage[] = [];

  for (let p = 1; p <= pageCount; p++) {
    const page = await pdfProxy.getPage(p);
    const viewport = page.getViewport({scale: 1});
    const textContent = await page.getTextContent();

    interface RawSpan {
      str: string;
      x: number;
      y: number;
      w: number;
      h: number;
      fontSizePt: number;
      isBold: boolean;
      isItalic: boolean;
    }

    const rawSpans: RawSpan[] = [];
    for (const item of textContent.items) {
      if (!('str' in item) || !item.str || !item.str.trim()) continue;
      const m = pdfjsLib.Util.transform(viewport.transform, item.transform);
      const fontHeight = Math.hypot(m[2], m[3]) || Math.abs(m[0]) || 12;
      const x = m[4];
      const baselineY = m[5];
      const topY = baselineY - fontHeight * 0.85;
      const fontName =
        'fontName' in item && typeof item.fontName === 'string'
          ? item.fontName.toLowerCase()
          : '';
      rawSpans.push({
        str: item.str,
        x,
        y: topY,
        w: Math.max(8, item.width || item.str.length * fontHeight * 0.5),
        h: Math.max(10, fontHeight * 1.18),
        fontSizePt: Math.max(7, Math.min(48, Math.round(fontHeight))),
        isBold: fontName.includes('bold') || fontName.includes('black'),
        isItalic: fontName.includes('italic') || fontName.includes('oblique'),
      });
    }

    // Group adjacent spans on the same horizontal line into natural editable phrases
    rawSpans.sort((a, b) => (Math.abs(a.y - b.y) < 4 ? a.x - b.x : a.y - b.y));
    const merged: RawSpan[] = [];
    for (const span of rawSpans) {
      const prev = merged[merged.length - 1];
      if (
        prev &&
        Math.abs(prev.y - span.y) <= Math.max(4, prev.h * 0.4) &&
        span.x - (prev.x + prev.w) < prev.fontSizePt * 1.2 &&
        span.x >= prev.x - 4
      ) {
        const gap = span.x - (prev.x + prev.w);
        const spacer = gap > prev.fontSizePt * 0.18 ? ' ' : '';
        prev.str = `${prev.str}${spacer}${span.str}`;
        prev.w = Math.max(prev.w, span.x + span.w - prev.x);
        prev.h = Math.max(prev.h, span.h);
      } else {
        merged.push({...span});
      }
    }

    const textItems: ExtractedTextItem[] = merged.map((span, idx) => ({
      id: `p${p - 1}-t${idx}`,
      pageIndex: p - 1,
      originalText: span.str,
      xRatio: Math.max(0, Math.min(0.98, span.x / viewport.width)),
      yRatio: Math.max(0, Math.min(0.98, span.y / viewport.height)),
      widthRatio: Math.max(0.03, Math.min(0.98, span.w / viewport.width)),
      heightRatio: Math.max(0.016, Math.min(0.25, span.h / viewport.height)),
      fontSizePt: span.fontSizePt,
      isBold: span.isBold,
      isItalic: span.isItalic,
    }));

    pages.push({
      pageIndex: p - 1,
      widthPt: viewport.width,
      heightPt: viewport.height,
      textItems,
    });
  }

  return {pdfProxy, pageCount, pages};
}

export async function renderPdfPage(
  pdfProxy: pdfjsLib.PDFDocumentProxy,
  pageNumber1Based: number,
  canvas: HTMLCanvasElement,
  targetCssWidth: number,
): Promise<{cssWidth: number; cssHeight: number}> {
  const page = await pdfProxy.getPage(pageNumber1Based);
  const baseViewport = page.getViewport({scale: 1});
  const scale = targetCssWidth / baseViewport.width;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const viewport = page.getViewport({scale: scale * dpr});

  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  const cssWidth = Math.floor(baseViewport.width * scale);
  const cssHeight = Math.floor(baseViewport.height * scale);
  canvas.style.width = `${cssWidth}px`;
  canvas.style.height = `${cssHeight}px`;

  const ctx = canvas.getContext('2d');
  if (!ctx) return {cssWidth, cssHeight};
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({
    canvas,
    canvasContext: ctx,
    viewport,
  }).promise;

  return {cssWidth, cssHeight};
}

function hexToRgbTuple(hex: string): {r: number; g: number; b: number} {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const num = Number.parseInt(full, 16);
  if (Number.isNaN(num)) return {r: 0.07, g: 0.09, b: 0.15};
  return {
    r: ((num >> 16) & 255) / 255,
    g: ((num >> 8) & 255) / 255,
    b: (num & 255) / 255,
  };
}

function isWinAnsiSafe(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code > 255) return false;
  }
  return true;
}

function renderUnicodeTextToPngBytes(
  text: string,
  fontSizePt: number,
  color: string,
  bold: boolean,
  italic: boolean,
): {bytes: Uint8Array; widthPt: number; heightPt: number} {
  const scale = 3;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return {bytes: new Uint8Array(), widthPt: 60, heightPt: fontSizePt * 1.4};
  }
  const fontStyle = `${italic ? 'italic ' : ''}${bold ? '700 ' : '400 '}${
    fontSizePt * scale
  }px "Plus Jakarta Sans", "Noto Sans Arabic", system-ui, sans-serif`;
  ctx.font = fontStyle;
  const metrics = ctx.measureText(text || ' ');
  const widthPx = Math.max(24, Math.ceil(metrics.width + 12));
  const heightPx = Math.ceil(fontSizePt * 1.45 * scale);
  canvas.width = widthPx;
  canvas.height = heightPx;

  ctx.font = fontStyle;
  ctx.fillStyle = color;
  ctx.textBaseline = 'middle';
  const hasRtl = /[\u0600-\u06FF\u0750-\u077F]/.test(text);
  if (hasRtl) {
    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.fillText(text, widthPx - 4, heightPx / 2);
  } else {
    ctx.direction = 'ltr';
    ctx.textAlign = 'left';
    ctx.fillText(text, 4, heightPx / 2);
  }

  const dataUrl = canvas.toDataURL('image/png');
  const base64 = dataUrl.split(',')[1] || '';
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);

  return {
    bytes,
    widthPt: widthPx / scale,
    heightPt: heightPx / scale,
  };
}

function dataUrlToBytes(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] || '';
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export async function savePdfWithEdits(params: {
  originalBytes: ArrayBuffer;
  textEdits: TextEditOverlay[];
  annotations: PdfAnnotation[];
  signatures: PlacedSignature[];
  pageOps: PageOperationState;
  title?: string;
}): Promise<{bytes: Uint8Array; sha256: string; pageCount: number}> {
  const srcDoc = await PDFDocument.load(params.originalBytes.slice(0));
  const outDoc = await PDFDocument.create();

  const fontRegular = await outDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await outDoc.embedFont(StandardFonts.HelveticaBold);
  const fontItalic = await outDoc.embedFont(StandardFonts.HelveticaOblique);
  const fontBoldItalic = await outDoc.embedFont(StandardFonts.HelveticaBoldOblique);

  // Build ordered pages (applying reorder, blank insertion, deletion, and rotation)
  const indexToOutputPagePos = new Map<number, number>();
  for (let outPos = 0; outPos < params.pageOps.pageOrder.length; outPos++) {
    const origIdx = params.pageOps.pageOrder[outPos];
    let page;
    if (origIdx === -1) {
      page = outDoc.addPage([595.28, 841.89]);
    } else if (origIdx >= 0 && origIdx < srcDoc.getPageCount()) {
      const [copied] = await outDoc.copyPages(srcDoc, [origIdx]);
      page = outDoc.addPage(copied);
      indexToOutputPagePos.set(origIdx, outPos);
    } else {
      continue;
    }

    const extraRot = params.pageOps.rotations[outPos] ?? 0;
    if (extraRot !== 0) {
      const currentRot = page.getRotation().angle;
      page.setRotation(degrees((currentRot + extraRot) % 360));
    }
  }

  const outPages = outDoc.getPages();
  const resolveOutPage = (sourcePageIndex: number) => {
    const mappedIdx = indexToOutputPagePos.get(sourcePageIndex);
    if (mappedIdx !== undefined && outPages[mappedIdx]) return outPages[mappedIdx];
    if (outPages[sourcePageIndex]) return outPages[sourcePageIndex];
    return outPages[0];
  };

  // 1. Apply Text Edits
  for (const edit of params.textEdits) {
    const page = resolveOutPage(edit.pageIndex);
    if (!page) continue;
    const {width, height} = page.getSize();
    const x = edit.xRatio * width;
    const topY = edit.yRatio * height;
    const boxW = edit.widthRatio * width;
    const boxH = edit.heightRatio * height;
    const pdfY = height - topY - boxH;

    if (edit.coverBackground) {
      page.drawRectangle({
        x: Math.max(0, x - 2),
        y: Math.max(0, pdfY - 2),
        width: boxW + 6,
        height: boxH + 4,
        color: rgb(1, 1, 1),
      });
    }

    if (!edit.text.trim()) continue;
    const {r, g, b} = hexToRgbTuple(edit.color);

    if (isWinAnsiSafe(edit.text)) {
      const chosenFont =
        edit.bold && edit.italic
          ? fontBoldItalic
          : edit.bold
          ? fontBold
          : edit.italic
          ? fontItalic
          : fontRegular;
      page.drawText(edit.text, {
        x,
        y: height - topY - edit.fontSizePt * 0.92,
        size: edit.fontSizePt,
        font: chosenFont,
        color: rgb(r, g, b),
      });
    } else {
      const rendered = renderUnicodeTextToPngBytes(
        edit.text,
        edit.fontSizePt,
        edit.color,
        edit.bold,
        edit.italic,
      );
      if (rendered.bytes.length > 0) {
        const pngImg = await outDoc.embedPng(rendered.bytes);
        page.drawImage(pngImg, {
          x,
          y: height - topY - rendered.heightPt,
          width: rendered.widthPt,
          height: rendered.heightPt,
        });
      }
    }
  }

  // 2. Apply Annotations
  for (const ann of params.annotations) {
    const page = resolveOutPage(ann.pageIndex);
    if (!page) continue;
    const {width, height} = page.getSize();
    const {r, g, b} = hexToRgbTuple(ann.color);

    if (ann.type === 'highlight') {
      page.drawRectangle({
        x: ann.xRatio * width,
        y: height - (ann.yRatio + ann.heightRatio) * height,
        width: ann.widthRatio * width,
        height: ann.heightRatio * height,
        color: rgb(r, g, b),
        opacity: 0.32,
      });
    } else if (ann.type === 'whiteout') {
      page.drawRectangle({
        x: ann.xRatio * width,
        y: height - (ann.yRatio + ann.heightRatio) * height,
        width: ann.widthRatio * width,
        height: ann.heightRatio * height,
        color: rgb(1, 1, 1),
      });
    } else if (ann.type === 'rect') {
      page.drawRectangle({
        x: ann.xRatio * width,
        y: height - (ann.yRatio + ann.heightRatio) * height,
        width: ann.widthRatio * width,
        height: ann.heightRatio * height,
        borderColor: rgb(r, g, b),
        borderWidth: Math.max(1.5, ann.strokeWidth),
      });
    } else if (ann.type === 'circle') {
      const cx = (ann.xRatio + ann.widthRatio / 2) * width;
      const cy = height - (ann.yRatio + ann.heightRatio / 2) * height;
      page.drawEllipse({
        x: cx,
        y: cy,
        xScale: Math.max(4, (ann.widthRatio * width) / 2),
        yScale: Math.max(4, (ann.heightRatio * height) / 2),
        borderColor: rgb(r, g, b),
        borderWidth: Math.max(1.5, ann.strokeWidth),
      });
    } else if (ann.type === 'line' && ann.points && ann.points.length >= 2) {
      const p1 = ann.points[0];
      const p2 = ann.points[ann.points.length - 1];
      page.drawLine({
        start: {x: p1.x * width, y: height - p1.y * height},
        end: {x: p2.x * width, y: height - p2.y * height},
        thickness: Math.max(1.5, ann.strokeWidth),
        color: rgb(r, g, b),
      });
    } else if (ann.type === 'pen' && ann.points && ann.points.length > 1) {
      for (let i = 1; i < ann.points.length; i++) {
        const prev = ann.points[i - 1];
        const curr = ann.points[i];
        page.drawLine({
          start: {x: prev.x * width, y: height - prev.y * height},
          end: {x: curr.x * width, y: height - curr.y * height},
          thickness: Math.max(1.5, ann.strokeWidth),
          color: rgb(r, g, b),
        });
      }
    } else if (ann.type === 'note' && ann.noteText) {
      const nx = ann.xRatio * width;
      const ny = height - ann.yRatio * height - 22;
      page.drawRectangle({
        x: nx,
        y: ny,
        width: 140,
        height: 24,
        color: rgb(0.99, 0.94, 0.68),
        borderColor: rgb(0.85, 0.65, 0.12),
        borderWidth: 1,
      });
      const safeNote = isWinAnsiSafe(ann.noteText)
        ? ann.noteText.slice(0, 26)
        : 'Note attached';
      page.drawText(safeNote, {
        x: nx + 6,
        y: ny + 8,
        size: 8.5,
        font: fontRegular,
        color: rgb(0.2, 0.15, 0.05),
      });
    }
  }

  // 3. Apply Signatures & Verification Stamp
  for (const sig of params.signatures) {
    const page = resolveOutPage(sig.pageIndex);
    if (!page) continue;
    const {width, height} = page.getSize();
    const imgBytes = dataUrlToBytes(sig.dataUrl);
    if (imgBytes.length > 0) {
      const png = await outDoc.embedPng(imgBytes);
      const sigW = sig.widthRatio * width;
      const sigH = sig.heightRatio * height;
      const sx = sig.xRatio * width;
      const sy = height - sig.yRatio * height - sigH;
      page.drawImage(png, {x: sx, y: sy, width: sigW, height: sigH});

      if (sig.includeVerificationStamp) {
        const safeSigner = isWinAnsiSafe(sig.signerName) ? sig.signerName : 'Verified Signer';
        const stampText = `Signed by ${safeSigner} | ${sig.signedAtIso.slice(0, 16).replace('T', ' ')}`;
        page.drawText(stampText, {
          x: sx,
          y: Math.max(8, sy - 10),
          size: 7,
          font: fontRegular,
          color: rgb(0.32, 0.36, 0.44),
        });
      }
    }
  }

  if (params.title) outDoc.setTitle(params.title);
  outDoc.setProducer('R-PDFReader v0.1.0');
  if (params.signatures.length > 0) {
    const signers = params.signatures.map((s) => s.signerName).join(', ');
    outDoc.setAuthor(signers);
    outDoc.setKeywords(['digitally-signed-offline', 'kagaz-pdf']);
  }

  const savedBytes = await outDoc.save();
  const sha256 = await computeSha256Hex(savedBytes);
  return {bytes: savedBytes, sha256, pageCount: outDoc.getPageCount()};
}

export async function createSampleEditablePdf(): Promise<{
  bytes: Uint8Array;
  sha256: string;
  pageCount: number;
}> {
  const doc = await PDFDocument.create();
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);

  const page1 = doc.addPage([595.28, 841.89]);
  page1.drawRectangle({
    x: 48,
    y: 742,
    width: 499,
    height: 44,
    color: rgb(0.95, 0.96, 0.99),
  });
  page1.drawText('SERVICE & CONSULTING AGREEMENT', {
    x: 62,
    y: 758,
    size: 16,
    font: fontBold,
    color: rgb(0.11, 0.16, 0.35),
  });
  page1.drawText('Document Reference: KGP-2026-014', {
    x: 62,
    y: 716,
    size: 11,
    font: fontRegular,
    color: rgb(0.35, 0.39, 0.47),
  });
  page1.drawText('Client Name: Zagros Design Studio', {
    x: 62,
    y: 682,
    size: 12,
    font: fontBold,
    color: rgb(0.12, 0.14, 0.18),
  });
  page1.drawText('Project Location: Erbil, Kurdistan Region', {
    x: 62,
    y: 660,
    size: 12,
    font: fontRegular,
    color: rgb(0.12, 0.14, 0.18),
  });
  page1.drawText('Effective Date: December 11, 2026', {
    x: 62,
    y: 638,
    size: 12,
    font: fontRegular,
    color: rgb(0.12, 0.14, 0.18),
  });

  const bodyLines = [
    '1. Scope of Services: Provider agrees to deliver offline document workflows,',
    'secure digital signature integration, and mobile interface engineering.',
    '2. Compensation: Total fixed fee of $2,400 USD payable upon milestone approval.',
    '3. Confidentiality: All client materials remain strictly private on local devices.',
    '4. Editable Terms: Tap Edit Text to update any clause, amount, or party name.',
  ];
  let y = 584;
  for (const line of bodyLines) {
    page1.drawText(line, {
      x: 62,
      y,
      size: 11,
      font: fontRegular,
      color: rgb(0.16, 0.19, 0.24),
    });
    y -= 26;
  }

  page1.drawLine({
    start: {x: 62, y: 210},
    end: {x: 260, y: 210},
    thickness: 1,
    color: rgb(0.6, 0.64, 0.7),
  });
  page1.drawText('Authorized Signature (Tap Sign below)', {
    x: 62,
    y: 192,
    size: 10,
    font: fontRegular,
    color: rgb(0.4, 0.45, 0.52),
  });

  const page2 = doc.addPage([595.28, 841.89]);
  page2.drawText('SCHEDULE A — DELIVERABLES CHECKLIST', {
    x: 62,
    y: 760,
    size: 14,
    font: fontBold,
    color: rgb(0.11, 0.16, 0.35),
  });
  page2.drawText('Milestone 01: Offline PDF Viewer and Text Layer Extraction', {
    x: 62,
    y: 716,
    size: 11,
    font: fontRegular,
    color: rgb(0.16, 0.19, 0.24),
  });
  page2.drawText('Milestone 02: Document Camera Scanner to Multi-Page PDF', {
    x: 62,
    y: 686,
    size: 11,
    font: fontRegular,
    color: rgb(0.16, 0.19, 0.24),
  });
  page2.drawText('Milestone 03: Cryptographic Signature Stamp & Kurdish Support', {
    x: 62,
    y: 656,
    size: 11,
    font: fontRegular,
    color: rgb(0.16, 0.19, 0.24),
  });

  doc.setTitle('Sample_Service_Agreement.pdf');
  const bytes = await doc.save();
  const sha256 = await computeSha256Hex(bytes);
  return {bytes, sha256, pageCount: 2};
}

export async function mergeAnotherPdf(
  currentBytes: ArrayBuffer,
  extraBytes: ArrayBuffer,
): Promise<{bytes: Uint8Array; pageCount: number; sha256: string}> {
  const baseDoc = await PDFDocument.load(currentBytes.slice(0));
  const extraDoc = await PDFDocument.load(extraBytes.slice(0));
  const indices = extraDoc.getPageIndices();
  const copied = await baseDoc.copyPages(extraDoc, indices);
  for (const p of copied) baseDoc.addPage(p);
  const bytes = await baseDoc.save();
  const sha256 = await computeSha256Hex(bytes);
  return {bytes, pageCount: baseDoc.getPageCount(), sha256};
}

export async function combineMultiplePdfs(
  sources: Array<{name: string; bytes: ArrayBuffer}>,
  outputTitle: string,
): Promise<{bytes: Uint8Array; pageCount: number; sha256: string}> {
  const outDoc = await PDFDocument.create();
  for (const src of sources) {
    const loaded = await PDFDocument.load(src.bytes.slice(0));
    const copied = await outDoc.copyPages(loaded, loaded.getPageIndices());
    for (const p of copied) outDoc.addPage(p);
  }
  outDoc.setTitle(outputTitle);
  outDoc.setProducer('R-PDFReader v0.1.0');
  const bytes = await outDoc.save();
  const sha256 = await computeSha256Hex(bytes);
  return {bytes, pageCount: outDoc.getPageCount(), sha256};
}

export async function processScannedImage(
  sourceDataUrl: string,
  filter: ScanFilter,
  rotationDeg: number,
): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const swap = rotationDeg % 180 !== 0;
      const w = swap ? img.height : img.width;
      const h = swap ? img.width : img.height;
      const maxDim = 1600;
      const ratio = Math.min(1, maxDim / Math.max(w, h));
      const targetW = Math.max(1, Math.round(w * ratio));
      const targetH = Math.max(1, Math.round(h * ratio));

      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(sourceDataUrl);
        return;
      }

      ctx.save();
      ctx.translate(targetW / 2, targetH / 2);
      ctx.rotate((rotationDeg * Math.PI) / 180);
      const drawW = swap ? targetH : targetW;
      const drawH = swap ? targetW : targetH;
      ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
      ctx.restore();

      if (filter !== 'original') {
        const imgData = ctx.getImageData(0, 0, targetW, targetH);
        const d = imgData.data;
        for (let i = 0; i < d.length; i += 4) {
          const r = d[i];
          const g = d[i + 1];
          const b = d[i + 2];
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          if (filter === 'grayscale') {
            d[i] = lum;
            d[i + 1] = lum;
            d[i + 2] = lum;
          } else if (filter === 'document_bw') {
            const v = lum > 152 ? 255 : lum < 92 ? 18 : Math.min(255, (lum - 92) * 4.2);
            d[i] = v;
            d[i + 1] = v;
            d[i + 2] = v;
          } else if (filter === 'magic_color') {
            const boost = (c: number) => Math.max(0, Math.min(255, (c - 128) * 1.32 + 142));
            d[i] = boost(r);
            d[i + 1] = boost(g);
            d[i + 2] = boost(b);
          }
        }
        ctx.putImageData(imgData, 0, 0);
      }

      resolve(canvas.toDataURL('image/jpeg', 0.9));
    };
    img.onerror = () => resolve(sourceDataUrl);
    img.src = sourceDataUrl;
  });
}

export async function createSampleScanDataUrl(): Promise<string> {
  const canvas = document.createElement('canvas');
  canvas.width = 900;
  canvas.height = 1200;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = '#f9fafb';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 4;
  ctx.strokeRect(48, 48, 804, 1104);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.fillText('SCANNED RECEIPT & FORM', 96, 140);

  ctx.fillStyle = '#475569';
  ctx.font = '22px system-ui, sans-serif';
  ctx.fillText('Captured via Kagaz PDF Offline Scanner', 96, 190);
  ctx.fillText('Date: 2026-12-11   Ref: #SCN-4092', 96, 232);

  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(96, 280, 708, 2);

  const lines = [
    'Item 01 — Document Digitization ............... $120.00',
    'Item 02 — Archival Indexing ................... $85.00',
    'Item 03 — Verification Stamp .................. $45.00',
    'Total Due ..................................... $250.00',
  ];
  ctx.fillStyle = '#1e293b';
  ctx.font = '24px system-ui, sans-serif';
  lines.forEach((line, i) => {
    ctx.fillText(line, 96, 360 + i * 58);
  });

  return canvas.toDataURL('image/jpeg', 0.92);
}

export async function scannedPagesToPdf(
  pages: ScannedPage[],
  title: string,
): Promise<{bytes: Uint8Array; sha256: string; pageCount: number}> {
  const doc = await PDFDocument.create();
  for (const p of pages) {
    const bytes = dataUrlToBytes(p.processedDataUrl);
    const isPng = p.processedDataUrl.startsWith('data:image/png');
    const embedded = isPng ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);

    // Fit cleanly onto A4 portrait or landscape depending on image orientation
    const isLandscape = embedded.width > embedded.height;
    const pageW = isLandscape ? 841.89 : 595.28;
    const pageH = isLandscape ? 595.28 : 841.89;
    const page = doc.addPage([pageW, pageH]);

    const margin = 24;
    const maxW = pageW - margin * 2;
    const maxH = pageH - margin * 2;
    const scale = Math.min(maxW / embedded.width, maxH / embedded.height);
    const drawW = embedded.width * scale;
    const drawH = embedded.height * scale;

    page.drawImage(embedded, {
      x: (pageW - drawW) / 2,
      y: (pageH - drawH) / 2,
      width: drawW,
      height: drawH,
    });
  }
  doc.setTitle(title);
  doc.setProducer('Kagaz PDF Offline Scanner');
  const bytes = await doc.save();
  const sha256 = await computeSha256Hex(bytes);
  return {bytes, sha256, pageCount: doc.getPageCount()};
}
