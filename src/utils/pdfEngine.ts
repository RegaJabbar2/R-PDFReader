import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerRaw from 'pdfjs-dist/build/pdf.worker.min.mjs?raw';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {degrees, PDFDict, PDFDocument, PDFName, rgb, StandardFonts} from 'pdf-lib';
import type {
  BlankPageTemplate,
  ExtractedTextItem,
  PageOperationState,
  PdfAnnotation,
  PdfMetadataInfo,
  PlacedSignature,
  ScanFilter,
  ScannedPage,
  ScanPaperSize,
  ScanQuality,
  TextAlign,
  TextEditOverlay,
  TextFontFamily,
  WatermarkConfig,
} from '../types/pdf';
import {calculatePdfLineBaselineY, getFontFamilyCssStack} from './pdfGeometry';

if (
  typeof window !== 'undefined' &&
  typeof Blob !== 'undefined' &&
  typeof URL !== 'undefined' &&
  typeof URL.createObjectURL === 'function'
) {
  const workerBlob = new Blob([pdfWorkerRaw], {type: 'text/javascript'});
  pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(workerBlob);
} else {
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
}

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
  detectedFonts: string[];
}

export function cleanPdfFontName(rawName: string): string {
  if (!rawName) return '';
  let name = rawName.replace(/^\//, '').trim();
  // Strip PDF subset tag e.g. "ABCDEF+TimesNewRomanPSMT"
  name = name.replace(/^[A-Z]{6}\+/, '');
  // Strip style/encoding suffixes while keeping the recognizable family name
  name = name
    .replace(/(?:PS)?(?:Bold|Black|Heavy|Semibold|SemiBold|Demi|Medium|Light|Regular|Italic|Oblique|Slant|Roman|MT|Std|Pro|PS)+$/gi, '')
    .replace(/[-_,]+$/g, '')
    .trim();
  if (/^times\s*new\s*roman|^times$/i.test(name.replace(/\s+/g, ''))) return 'Times New Roman';
  if (/^courier\s*new|^courier$/i.test(name.replace(/\s+/g, ''))) return 'Courier New';
  if (/^arial/i.test(name)) return 'Arial';
  if (/^helvetica/i.test(name)) return 'Helvetica';
  if (/^palatino/i.test(name)) return 'Palatino';
  if (/^trebuchet/i.test(name)) return 'Trebuchet MS';
  // Insert spaces on CamelCase e.g. NotoSansArabic -> Noto Sans Arabic
  if (!name.includes(' ') && /[a-z][A-Z]/.test(name)) {
    name = name.replace(/([a-z])([A-Z])/g, '$1 $2');
  }
  return name.trim();
}

export function classifyPdfFontFamily(
  rawName: string,
  fallbackCssFamily?: string,
): TextFontFamily {
  const lower = (rawName || '').toLowerCase();
  if (/georgia/.test(lower)) return 'georgia';
  if (/garamond/.test(lower)) return 'garamond';
  if (/palatino|book\s*antiqua/.test(lower)) return 'palatino';
  if (/calibri|carlito/.test(lower)) return 'calibri';
  if (/trebuchet/.test(lower)) return 'trebuchet';
  if (/verdana/.test(lower)) return 'verdana';
  if (/tahoma/.test(lower)) return 'tahoma';
  if (/arabic|naskh|kufi|amiri|scheherazade/.test(lower)) return 'arabic';
  if (
    /courier|consolas|monaco|menlo|inconsolata|fira\s*code|mono/.test(lower) ||
    fallbackCssFamily === 'monospace'
  ) {
    return 'mono';
  }
  if (
    /times|cambria|baskerville|didot|bodoni|century|serif/.test(lower) ||
    fallbackCssFamily === 'serif'
  ) {
    return 'serif';
  }
  return 'sans';
}

function isStandardVectorFontName(rawName?: string): 'sans' | 'serif' | 'mono' | null {
  if (!rawName) return null;
  const lower = rawName.toLowerCase();
  if (/times/.test(lower)) return 'serif';
  if (/courier/.test(lower)) return 'mono';
  if (/helvetica|arial/.test(lower)) return 'sans';
  return null;
}

export async function computeSha256Hex(bytes: Uint8Array | ArrayBuffer): Promise<string> {
  const buffer = bytes instanceof Uint8Array ? bytes.slice().buffer : bytes;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  const view = new Uint8Array(buffer);
  let acc = 0x811c9dc5;
  for (let i = 0; i < view.length; i++) {
    acc ^= view[i];
    acc = Math.imul(acc, 0x01000193);
  }
  return (acc >>> 0).toString(16).padStart(16, '0');
}

export async function readPdfMetadata(data: ArrayBuffer): Promise<PdfMetadataInfo> {
  try {
    const doc = await PDFDocument.load(data.slice(0), {ignoreEncryption: true});
    return {
      title: doc.getTitle() ?? '',
      author: doc.getAuthor() ?? '',
      subject: doc.getSubject() ?? '',
      keywords: doc.getKeywords() ?? '',
    };
  } catch {
    return {title: '', author: '', subject: '', keywords: ''};
  }
}

function rgbTupleToSafeHex(r: number, g: number, b: number): string | undefined {
  const clamp255 = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
  const rr = clamp255(r);
  const gg = clamp255(g);
  const bb = clamp255(b);
  // Skip pure white or near-white so edited text doesn't become invisible
  if (rr > 238 && gg > 238 && bb > 238) return undefined;
  return `#${rr.toString(16).padStart(2, '0')}${gg.toString(16).padStart(2, '0')}${bb
    .toString(16)
    .padStart(2, '0')}`;
}

export async function loadPdfForViewing(data: ArrayBuffer): Promise<ParsedPdfResult> {
  const copy = new Uint8Array(data.slice(0));

  // Read embedded /BaseFont descriptors from pdf-lib so we know all exact fonts in the PDF
  const allDetectedFontsSet = new Set<string>();
  const perPageBaseFonts: string[][] = [];
  try {
    const libDoc = await PDFDocument.load(copy.slice(0), {ignoreEncryption: true});
    for (const pg of libDoc.getPages()) {
      const pgFonts: string[] = [];
      const res = pg.node.Resources();
      const fontDict = res?.lookupMaybe(PDFName.of('Font'), PDFDict);
      if (fontDict) {
        for (const [, val] of fontDict.entries()) {
          const resolved = libDoc.context.lookupMaybe(val, PDFDict);
          const baseFont = resolved?.get(PDFName.of('BaseFont'));
          if (baseFont) {
            const clean = cleanPdfFontName(baseFont.toString());
            if (clean) {
              pgFonts.push(clean);
              allDetectedFontsSet.add(clean);
            }
          }
        }
      }
      perPageBaseFonts.push(pgFonts);
    }
  } catch {
    // Fallback cleanly to PDF.js font styles if pdf-lib fails to inspect font dictionary
  }

  const loadingTask = pdfjsLib.getDocument({data: copy});
  const pdfProxy = await loadingTask.promise;
  const pageCount = pdfProxy.numPages;
  const pages: ParsedPdfPage[] = [];

  for (let p = 1; p <= pageCount; p++) {
    const page = await pdfProxy.getPage(p);
    const viewport = page.getViewport({scale: 1});
    const opList = await page.getOperatorList().catch(() => null);
    const textContent = await page.getTextContent();

    // Map each fontId to its last fill color from the page operator list
    const fontColorMap = new Map<string, string>();
    if (opList) {
      let curColor = '#111827';
      for (let i = 0; i < opList.fnArray.length; i++) {
        const fn = opList.fnArray[i];
        const args = opList.argsArray[i] as unknown[];
        if (fn === pdfjsLib.OPS.setFillRGBColor && args && args.length >= 1) {
          const first = args[0];
          if (typeof first === 'string' && first.startsWith('#')) {
            if (first.toLowerCase() !== '#ffffff' && first.toLowerCase() !== '#fefefe') {
              curColor = first;
            }
          } else if (args.length >= 3 && typeof args[0] === 'number') {
            const hex = rgbTupleToSafeHex(
              Number(args[0]) > 1 ? Number(args[0]) / 255 : Number(args[0]),
              Number(args[1]) > 1 ? Number(args[1]) / 255 : Number(args[1]),
              Number(args[2]) > 1 ? Number(args[2]) / 255 : Number(args[2]),
            );
            if (hex) curColor = hex;
          }
        } else if (fn === pdfjsLib.OPS.setFillGray && args && typeof args[0] === 'number') {
          const g = Number(args[0]);
          const hex = rgbTupleToSafeHex(g, g, g);
          if (hex) curColor = hex;
        } else if (fn === pdfjsLib.OPS.setFont && args && typeof args[0] === 'string') {
          if (!fontColorMap.has(args[0])) {
            fontColorMap.set(args[0], curColor);
          }
        }
      }
    }

    const pgBaseFonts = perPageBaseFonts[p - 1] ?? [];
    const fontMetaById = new Map<
      string,
      {
        fontName: string;
        fontFamily: TextFontFamily;
        isBold: boolean;
        isItalic: boolean;
        textColor: string;
      }
    >();

    const stylesObj = (textContent.styles ?? {}) as Record<
      string,
      {fontFamily?: string}
    >;
    const allFontIds = new Set<string>(Object.keys(stylesObj));
    for (const item of textContent.items) {
      if ('fontName' in item && typeof item.fontName === 'string') {
        allFontIds.add(item.fontName);
      }
    }

    for (const fontId of allFontIds) {
      const styleInfo = stylesObj[fontId];
      const commonFont = page.commonObjs.has(fontId)
        ? (page.commonObjs.get(fontId) as {
            name?: string;
            loadedName?: string;
            bold?: boolean;
            black?: boolean;
            italic?: boolean;
          } | null)
        : null;

      const rawCandidate =
        commonFont?.name ||
        commonFont?.loadedName ||
        '';
      let cleanName = cleanPdfFontName(rawCandidate);
      const cssFallback = styleInfo?.fontFamily;

      // If PDF.js only yielded generic loadedName or empty, match against pdf-lib /BaseFont list
      if ((!cleanName || /^g_d\d+_f\d+/i.test(cleanName)) && pgBaseFonts.length > 0) {
        const matchedBase = pgBaseFonts.find(
          (bf) => classifyPdfFontFamily(bf) === classifyPdfFontFamily('', cssFallback),
        );
        cleanName = matchedBase ?? pgBaseFonts[0] ?? '';
      }

      if (cleanName && !/^g_d\d+_f\d+/i.test(cleanName)) {
        allDetectedFontsSet.add(cleanName);
      }

      const combinedCheck = `${rawCandidate} ${cleanName} ${fontId}`;
      const isBold = Boolean(
        commonFont?.bold ||
          commonFont?.black ||
          /bold|black|heavy|semibold|demi|700|800/i.test(combinedCheck),
      );
      const isItalic = Boolean(
        commonFont?.italic || /italic|oblique|slant/i.test(combinedCheck),
      );
      const fontFamily = classifyPdfFontFamily(cleanName || rawCandidate, cssFallback);
      const textColor = fontColorMap.get(fontId) ?? '#111827';

      fontMetaById.set(fontId, {
        fontName: cleanName,
        fontFamily,
        isBold,
        isItalic,
        textColor,
      });
    }

    interface RawSpan {
      str: string;
      x: number;
      y: number;
      w: number;
      h: number;
      fontSizePt: number;
      isBold: boolean;
      isItalic: boolean;
      fontFamily: TextFontFamily;
      fontName: string;
      textColor: string;
    }

    const rawSpans: RawSpan[] = [];
    for (const item of textContent.items) {
      if (!('str' in item) || !item.str || !item.str.trim()) continue;
      const m = pdfjsLib.Util.transform(viewport.transform, item.transform);
      const fontHeight = Math.hypot(m[2], m[3]) || Math.abs(m[0]) || 12;
      const x = m[4];
      const baselineY = m[5];
      const topY = baselineY - fontHeight * 0.85;
      const fontId = 'fontName' in item && typeof item.fontName === 'string' ? item.fontName : '';
      const meta = fontMetaById.get(fontId);

      rawSpans.push({
        str: item.str,
        x,
        y: topY,
        w: Math.max(8, item.width || item.str.length * fontHeight * 0.5),
        h: Math.max(8, fontHeight * 1.18),
        fontSizePt: Math.max(7, Math.min(72, Math.round(fontHeight * 10) / 10)),
        isBold: meta?.isBold ?? /bold|black/i.test(fontId),
        isItalic: meta?.isItalic ?? /italic|oblique/i.test(fontId),
        fontFamily: meta?.fontFamily ?? 'sans',
        fontName: meta?.fontName ?? '',
        textColor: meta?.textColor ?? '#111827',
      });
    }

    rawSpans.sort((a, b) => (Math.abs(a.y - b.y) < 4 ? a.x - b.x : a.y - b.y));
    const merged: RawSpan[] = [];
    for (const span of rawSpans) {
      const prev = merged[merged.length - 1];
      if (
        prev &&
        Math.abs(prev.y - span.y) <= Math.max(4, prev.h * 0.4) &&
        span.x - (prev.x + prev.w) < prev.fontSizePt * 1.2 &&
        span.x >= prev.x - 4 &&
        prev.fontFamily === span.fontFamily &&
        prev.isBold === span.isBold &&
        prev.isItalic === span.isItalic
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
      fontFamily: span.fontFamily,
      fontName: span.fontName || undefined,
      textColor: span.textColor,
    }));

    pages.push({
      pageIndex: p - 1,
      widthPt: viewport.width,
      heightPt: viewport.height,
      textItems,
    });
  }

  return {
    pdfProxy,
    pageCount,
    pages,
    detectedFonts: Array.from(allDetectedFontsSet).sort(),
  };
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

export async function renderPdfBytesPageToPngBlob(
  pdfBytes: Uint8Array,
  pageNumber1Based: number,
): Promise<Blob | null> {
  const task = pdfjsLib.getDocument({data: pdfBytes.slice(0)});
  const proxy = await task.promise;
  const clampedPage = Math.max(1, Math.min(proxy.numPages, pageNumber1Based));
  const page = await proxy.getPage(clampedPage);
  const viewport = page.getViewport({scale: 2.2});
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({canvas, canvasContext: ctx, viewport}).promise;
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), 'image/png'));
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

function renderUnicodeTextToPngBytes(params: {
  text: string;
  fontSizePt: number;
  color: string;
  bold: boolean;
  italic: boolean;
  underline?: boolean;
  fontFamily?: TextFontFamily;
  fallbackFontFamily?: TextFontFamily;
  customFontName?: string;
  align?: TextAlign;
  minWidthPt?: number;
  opacity?: number;
}): {bytes: Uint8Array; widthPt: number; heightPt: number} {
  const {
    text,
    fontSizePt,
    color,
    bold,
    italic,
    underline = false,
    fontFamily = 'sans',
    fallbackFontFamily,
    customFontName,
    align = 'left',
    minWidthPt = 40,
    opacity = 1,
  } = params;
  const scale = 4;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return {bytes: new Uint8Array(), widthPt: 60, heightPt: fontSizePt * 1.2};
  }
  const familyCss = getFontFamilyCssStack(fontFamily, customFontName, fallbackFontFamily);
  const fontStyle = `${italic ? 'italic ' : ''}${bold ? '700 ' : '400 '}${
    fontSizePt * scale
  }px ${familyCss}`;

  const lines = (text || ' ').split('\n');
  ctx.font = fontStyle;
  let maxLineWidthPx = minWidthPt * scale;
  for (const line of lines) {
    maxLineWidthPx = Math.max(maxLineWidthPx, Math.ceil(ctx.measureText(line || ' ').width + 8));
  }

  const lineHeightPx = fontSizePt * 1.2 * scale;
  const widthPx = Math.max(24, Math.ceil(maxLineWidthPx));
  const heightPx = Math.max(
    Math.ceil(lineHeightPx * lines.length),
    Math.ceil(fontSizePt * 1.2 * scale),
  );
  canvas.width = widthPx;
  canvas.height = heightPx;

  ctx.font = fontStyle;
  ctx.globalAlpha = Math.max(0.1, Math.min(1, opacity));
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.textBaseline = 'alphabetic';

  const hasRtl = /[\u0600-\u06FF\u0750-\u077F]/.test(text);

  lines.forEach((line, idx) => {
    const baselinePx = fontSizePt * 0.85 * scale + idx * lineHeightPx;
    const effectiveAlign = hasRtl && align === 'left' ? 'right' : align;
    ctx.direction = hasRtl ? 'rtl' : 'ltr';
    ctx.textAlign = effectiveAlign;
    const drawX =
      effectiveAlign === 'center'
        ? widthPx / 2
        : effectiveAlign === 'right'
        ? widthPx - 2
        : 2;
    ctx.fillText(line, drawX, baselinePx);

    if (underline && line.trim()) {
      const m = ctx.measureText(line);
      const uStart =
        effectiveAlign === 'center'
          ? drawX - m.width / 2
          : effectiveAlign === 'right'
          ? drawX - m.width
          : drawX;
      ctx.lineWidth = Math.max(1.5, fontSizePt * 0.06 * scale);
      ctx.beginPath();
      ctx.moveTo(uStart, baselinePx + fontSizePt * 0.12 * scale);
      ctx.lineTo(uStart + m.width, baselinePx + fontSizePt * 0.12 * scale);
      ctx.stroke();
    }
  });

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

function drawBlankPageTemplateOnPdfPage(
  page: ReturnType<PDFDocument['addPage']>,
  template: BlankPageTemplate | undefined,
): void {
  const {width, height} = page.getSize();
  // Always draw a crisp white page background so pdf-lib writes a valid /Contents stream
  page.drawRectangle({
    x: 0,
    y: 0,
    width,
    height,
    color: rgb(1, 1, 1),
  });
  if (!template || template === 'blank') return;
  const lineColor = rgb(0.84, 0.88, 0.94);

  if (template === 'lined') {
    const step = 28;
    for (let y = height - 60; y >= 48; y -= step) {
      page.drawLine({
        start: {x: 42, y},
        end: {x: width - 42, y},
        thickness: 0.7,
        color: lineColor,
      });
    }
    page.drawLine({
      start: {x: 68, y: 40},
      end: {x: 68, y: height - 40},
      thickness: 0.8,
      color: rgb(0.92, 0.65, 0.65),
    });
  } else if (template === 'grid') {
    const step = 24;
    for (let x = 24; x < width; x += step) {
      page.drawLine({
        start: {x, y: 24},
        end: {x, y: height - 24},
        thickness: 0.5,
        color: lineColor,
      });
    }
    for (let y = 24; y < height; y += step) {
      page.drawLine({
        start: {x: 24, y},
        end: {x: width - 24, y},
        thickness: 0.5,
        color: lineColor,
      });
    }
  }
}

export async function createBlankPdfDocument(
  template: BlankPageTemplate = 'blank',
  title = 'New_Document.pdf',
): Promise<{bytes: Uint8Array; sha256: string; pageCount: number}> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]);
  drawBlankPageTemplateOnPdfPage(page, template);
  doc.setTitle(title);
  doc.setProducer('RPDF-Editor v0.2.0');
  const bytes = await doc.save();
  const sha256 = await computeSha256Hex(bytes);
  return {bytes, sha256, pageCount: 1};
}

export async function savePdfWithEdits(params: {
  originalBytes: ArrayBuffer;
  textEdits: TextEditOverlay[];
  annotations: PdfAnnotation[];
  signatures: PlacedSignature[];
  pageOps: PageOperationState;
  watermark?: WatermarkConfig | null;
  metadata?: Partial<PdfMetadataInfo>;
  addPageNumbers?: boolean;
  title?: string;
}): Promise<{bytes: Uint8Array; sha256: string; pageCount: number}> {
  const srcDoc = await PDFDocument.load(params.originalBytes.slice(0), {
    ignoreEncryption: true,
  });
  const outDoc = await PDFDocument.create();

  const fontRegular = await outDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await outDoc.embedFont(StandardFonts.HelveticaBold);
  const fontItalic = await outDoc.embedFont(StandardFonts.HelveticaOblique);
  const fontBoldItalic = await outDoc.embedFont(StandardFonts.HelveticaBoldOblique);

  const serifRegular = await outDoc.embedFont(StandardFonts.TimesRoman);
  const serifBold = await outDoc.embedFont(StandardFonts.TimesRomanBold);
  const serifItalic = await outDoc.embedFont(StandardFonts.TimesRomanItalic);
  const serifBoldItalic = await outDoc.embedFont(StandardFonts.TimesRomanBoldItalic);

  const monoRegular = await outDoc.embedFont(StandardFonts.Courier);
  const monoBold = await outDoc.embedFont(StandardFonts.CourierBold);
  const monoItalic = await outDoc.embedFont(StandardFonts.CourierOblique);
  const monoBoldItalic = await outDoc.embedFont(StandardFonts.CourierBoldOblique);

  const pickStandardFont = (family: TextFontFamily | undefined, bold: boolean, italic: boolean) => {
    if (family === 'serif' || family === 'georgia' || family === 'garamond' || family === 'palatino') {
      if (bold && italic) return serifBoldItalic;
      if (bold) return serifBold;
      if (italic) return serifItalic;
      return serifRegular;
    }
    if (family === 'mono') {
      if (bold && italic) return monoBoldItalic;
      if (bold) return monoBold;
      if (italic) return monoItalic;
      return monoRegular;
    }
    if (bold && italic) return fontBoldItalic;
    if (bold) return fontBold;
    if (italic) return fontItalic;
    return fontRegular;
  };

  // Build ordered pages (applying reorder, blank/lined/grid insertion, deletion, and rotation)
  const origIdxToOutPages = new Map<number, ReturnType<PDFDocument['addPage']>[]>();
  const outPosToPage = new Map<number, ReturnType<PDFDocument['addPage']>>();
  for (let outPos = 0; outPos < params.pageOps.pageOrder.length; outPos++) {
    const origIdx = params.pageOps.pageOrder[outPos];
    let page;
    if (origIdx === -1) {
      page = outDoc.addPage([595.28, 841.89]);
      drawBlankPageTemplateOnPdfPage(page, params.pageOps.pageTemplates?.[outPos]);
      outPosToPage.set(outPos, page);
    } else if (origIdx >= 0 && origIdx < srcDoc.getPageCount()) {
      const [copied] = await outDoc.copyPages(srcDoc, [origIdx]);
      page = outDoc.addPage(copied);
      const list = origIdxToOutPages.get(origIdx) ?? [];
      list.push(page);
      origIdxToOutPages.set(origIdx, list);
      outPosToPage.set(outPos, page);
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
    const mapped = origIdxToOutPages.get(sourcePageIndex);
    if (mapped && mapped[0]) return mapped[0];
    const byPos = outPosToPage.get(sourcePageIndex);
    if (byPos) return byPos;
    return outPages[sourcePageIndex] ?? outPages[0];
  };

  // 1. Apply Text Edits (preserving original PDF fonts and custom rich fonts)
  for (const edit of params.textEdits) {
    const page = resolveOutPage(edit.pageIndex);
    if (!page) continue;
    const {width, height} = page.getSize();

    if (edit.coverBackground) {
      const covX = (edit.coverXRatio ?? edit.xRatio) * width;
      const covTopY = (edit.coverYRatio ?? edit.yRatio) * height;
      const covW = (edit.coverWidthRatio ?? edit.widthRatio) * width;
      const covH = (edit.coverHeightRatio ?? edit.heightRatio) * height;
      const covPdfY = height - covTopY - covH;
      page.drawRectangle({
        x: Math.max(0, covX - 1.5),
        y: Math.max(0, covPdfY - 1.5),
        width: covW + 4,
        height: covH + 3,
        color: rgb(1, 1, 1),
      });
    }

    if (!edit.text.trim()) continue;

    const x = edit.xRatio * width;
    const topY = edit.yRatio * height;
    const boxW = Math.max(20, edit.widthRatio * width);
    const lines = edit.text.split('\n');
    const lineHeightPt = edit.fontSizePt * 1.2;
    const totalTextH = Math.max(edit.heightRatio * height, lines.length * lineHeightPt);
    const opacity = Math.max(0.15, Math.min(1, edit.opacity ?? 1));

    if (edit.backgroundColor && edit.backgroundColor !== 'transparent') {
      const bg = hexToRgbTuple(edit.backgroundColor);
      page.drawRectangle({
        x: Math.max(0, x - 2),
        y: Math.max(0, height - topY - totalTextH - 2),
        width: boxW + 4,
        height: totalTextH + 4,
        color: rgb(bg.r, bg.g, bg.b),
        opacity,
      });
    }

    const {r, g, b} = hexToRgbTuple(edit.color);
    const align = edit.align ?? 'left';

    const customName =
      edit.customFontName?.trim() ||
      (edit.fontFamily === 'original' ? edit.sourceFontName?.trim() : undefined);
    const resolvedStandardFamily =
      edit.fontFamily === 'sans' || edit.fontFamily === 'serif' || edit.fontFamily === 'mono'
        ? edit.fontFamily
        : edit.fontFamily === 'original'
        ? isStandardVectorFontName(customName) ??
          (!customName ? (edit.fallbackFontFamily ?? 'sans') : null)
        : null;

    const canDrawDirectVector =
      isWinAnsiSafe(edit.text) &&
      !edit.customFontName &&
      (resolvedStandardFamily === 'sans' ||
        resolvedStandardFamily === 'serif' ||
        resolvedStandardFamily === 'mono');

    if (canDrawDirectVector) {
      const chosenFont = pickStandardFont(resolvedStandardFamily, edit.bold, edit.italic);
      lines.forEach((line, lineIdx) => {
        if (!line) return;
        const lineWidth = chosenFont.widthOfTextAtSize(line, edit.fontSizePt);
        const lineX =
          align === 'center'
            ? x + Math.max(0, (boxW - lineWidth) / 2)
            : align === 'right'
            ? x + Math.max(0, boxW - lineWidth)
            : x;
        const baselineY = calculatePdfLineBaselineY(
          height,
          edit.yRatio,
          edit.fontSizePt,
          lineIdx,
          1.2,
        );
        page.drawText(line, {
          x: lineX,
          y: baselineY,
          size: edit.fontSizePt,
          font: chosenFont,
          color: rgb(r, g, b),
          opacity,
        });
        if (edit.underline) {
          page.drawLine({
            start: {x: lineX, y: baselineY - edit.fontSizePt * 0.12},
            end: {x: lineX + lineWidth, y: baselineY - edit.fontSizePt * 0.12},
            thickness: Math.max(0.6, edit.fontSizePt * 0.06),
            color: rgb(r, g, b),
            opacity,
          });
        }
      });
    } else {
      // Render exact chosen/original font appearance at 4x DPI + invisible searchable vector layer
      if (isWinAnsiSafe(edit.text)) {
        const searchFont = pickStandardFont(
          edit.fallbackFontFamily ?? edit.fontFamily,
          edit.bold,
          edit.italic,
        );
        lines.forEach((line, lineIdx) => {
          if (!line) return;
          const lineWidth = searchFont.widthOfTextAtSize(line, edit.fontSizePt);
          const lineX =
            align === 'center'
              ? x + Math.max(0, (boxW - lineWidth) / 2)
              : align === 'right'
              ? x + Math.max(0, boxW - lineWidth)
              : x;
          const baselineY = calculatePdfLineBaselineY(
            height,
            edit.yRatio,
            edit.fontSizePt,
            lineIdx,
            1.2,
          );
          page.drawText(line, {
            x: lineX,
            y: baselineY,
            size: edit.fontSizePt,
            font: searchFont,
            color: rgb(r, g, b),
            opacity: 0,
          });
        });
      }

      const rendered = renderUnicodeTextToPngBytes({
        text: edit.text,
        fontSizePt: edit.fontSizePt,
        color: edit.color,
        bold: edit.bold,
        italic: edit.italic,
        underline: edit.underline,
        fontFamily: edit.fontFamily,
        fallbackFontFamily: edit.fallbackFontFamily,
        customFontName: customName,
        align,
        minWidthPt: boxW,
        opacity,
      });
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

  // 2. Apply Annotations (arrow, doubleArrow, dashed strokes, opacity, checkmark, stamp, note)
  for (const ann of params.annotations) {
    const page = resolveOutPage(ann.pageIndex);
    if (!page) continue;
    const {width, height} = page.getSize();
    const {r, g, b} = hexToRgbTuple(ann.color);
    const annOpacity = Math.max(0.15, Math.min(1, ann.opacity ?? 1));
    const dashArray = ann.dashed ? [6, 4] : undefined;

    if (ann.type === 'highlight') {
      page.drawRectangle({
        x: ann.xRatio * width,
        y: height - (ann.yRatio + ann.heightRatio) * height,
        width: ann.widthRatio * width,
        height: ann.heightRatio * height,
        color: rgb(r, g, b),
        opacity: Math.min(0.6, ann.opacity ?? 0.34),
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
        borderOpacity: annOpacity,
        borderDashArray: dashArray,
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
        borderOpacity: annOpacity,
      });
    } else if (ann.type === 'line' && ann.points && ann.points.length >= 2) {
      const p1 = ann.points[0];
      const p2 = ann.points[ann.points.length - 1];
      page.drawLine({
        start: {x: p1.x * width, y: height - p1.y * height},
        end: {x: p2.x * width, y: height - p2.y * height},
        thickness: Math.max(1.5, ann.strokeWidth),
        color: rgb(r, g, b),
        opacity: annOpacity,
        dashArray,
      });
    } else if (
      (ann.type === 'arrow' || ann.type === 'doubleArrow') &&
      ann.points &&
      ann.points.length >= 2
    ) {
      const p1 = ann.points[0];
      const p2 = ann.points[ann.points.length - 1];
      const sx = p1.x * width;
      const sy = height - p1.y * height;
      const ex = p2.x * width;
      const ey = height - p2.y * height;
      const thick = Math.max(1.8, ann.strokeWidth);
      page.drawLine({
        start: {x: sx, y: sy},
        end: {x: ex, y: ey},
        thickness: thick,
        color: rgb(r, g, b),
        opacity: annOpacity,
        dashArray,
      });
      const angle = Math.atan2(ey - sy, ex - sx);
      const headLen = Math.max(10, thick * 3.5);
      const a1 = angle + Math.PI * 0.82;
      const a2 = angle - Math.PI * 0.82;
      page.drawLine({
        start: {x: ex, y: ey},
        end: {x: ex + Math.cos(a1) * headLen, y: ey + Math.sin(a1) * headLen},
        thickness: thick,
        color: rgb(r, g, b),
        opacity: annOpacity,
      });
      page.drawLine({
        start: {x: ex, y: ey},
        end: {x: ex + Math.cos(a2) * headLen, y: ey + Math.sin(a2) * headLen},
        thickness: thick,
        color: rgb(r, g, b),
        opacity: annOpacity,
      });
      if (ann.type === 'doubleArrow') {
        const revAngle = angle + Math.PI;
        const r1 = revAngle + Math.PI * 0.82;
        const r2 = revAngle - Math.PI * 0.82;
        page.drawLine({
          start: {x: sx, y: sy},
          end: {x: sx + Math.cos(r1) * headLen, y: sy + Math.sin(r1) * headLen},
          thickness: thick,
          color: rgb(r, g, b),
          opacity: annOpacity,
        });
        page.drawLine({
          start: {x: sx, y: sy},
          end: {x: sx + Math.cos(r2) * headLen, y: sy + Math.sin(r2) * headLen},
          thickness: thick,
          color: rgb(r, g, b),
          opacity: annOpacity,
        });
      }
    } else if (ann.type === 'pen' && ann.points && ann.points.length > 1) {
      for (let i = 1; i < ann.points.length; i++) {
        const prev = ann.points[i - 1];
        const curr = ann.points[i];
        page.drawLine({
          start: {x: prev.x * width, y: height - prev.y * height},
          end: {x: curr.x * width, y: height - curr.y * height},
          thickness: Math.max(1.5, ann.strokeWidth),
          color: rgb(r, g, b),
          opacity: annOpacity,
        });
      }
    } else if (ann.type === 'checkmark') {
      const cx = ann.xRatio * width;
      const cy = height - (ann.yRatio + ann.heightRatio) * height;
      const cw = Math.max(14, ann.widthRatio * width);
      const ch = Math.max(14, ann.heightRatio * height);
      const thick = Math.max(2, ann.strokeWidth);
      page.drawLine({
        start: {x: cx + cw * 0.12, y: cy + ch * 0.45},
        end: {x: cx + cw * 0.42, y: cy + ch * 0.16},
        thickness: thick,
        color: rgb(r, g, b),
        opacity: annOpacity,
      });
      page.drawLine({
        start: {x: cx + cw * 0.42, y: cy + ch * 0.16},
        end: {x: cx + cw * 0.9, y: cy + ch * 0.85},
        thickness: thick,
        color: rgb(r, g, b),
        opacity: annOpacity,
      });
    } else if (ann.type === 'stamp' && ann.stampText) {
      const sx = ann.xRatio * width;
      const sw = Math.max(96, ann.widthRatio * width);
      const sh = Math.max(26, ann.heightRatio * height);
      const sy = height - ann.yRatio * height - sh;
      page.drawRectangle({
        x: sx,
        y: sy,
        width: sw,
        height: sh,
        color: rgb(r, g, b),
        opacity: 0.08,
        borderColor: rgb(r, g, b),
        borderWidth: 2,
      });
      const label = isWinAnsiSafe(ann.stampText) ? ann.stampText.toUpperCase() : 'STAMP';
      const fontSize = Math.max(9, Math.min(15, sh * 0.45));
      const tw = fontBold.widthOfTextAtSize(label, fontSize);
      page.drawText(label, {
        x: sx + Math.max(6, (sw - tw) / 2),
        y: sy + (sh - fontSize * 0.72) / 2,
        size: fontSize,
        font: fontBold,
        color: rgb(r, g, b),
      });
    } else if (ann.type === 'note' && ann.noteText) {
      const nx = ann.xRatio * width;
      const ny = height - ann.yRatio * height - 22;
      page.drawRectangle({
        x: nx,
        y: ny,
        width: 150,
        height: 24,
        color: rgb(0.99, 0.94, 0.68),
        borderColor: rgb(0.85, 0.65, 0.12),
        borderWidth: 1,
      });
      const safeNote = isWinAnsiSafe(ann.noteText)
        ? ann.noteText.slice(0, 28)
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

  // 3. Apply Signatures & Verification Stamp (with optional Signer Title)
  for (const sig of params.signatures) {
    const page = resolveOutPage(sig.pageIndex);
    if (!page) continue;
    const {width, height} = page.getSize();
    const imgBytes = dataUrlToBytes(sig.dataUrl);
    if (imgBytes.length > 0) {
      const isJpg = sig.dataUrl.startsWith('data:image/jpeg') || sig.dataUrl.startsWith('data:image/jpg');
      const img = isJpg ? await outDoc.embedJpg(imgBytes) : await outDoc.embedPng(imgBytes);
      const sigW = sig.widthRatio * width;
      const sigH = sig.heightRatio * height;
      const sx = sig.xRatio * width;
      const sy = height - sig.yRatio * height - sigH;
      page.drawImage(img, {x: sx, y: sy, width: sigW, height: sigH});

      if (sig.includeVerificationStamp) {
        const safeSigner = isWinAnsiSafe(sig.signerName) ? sig.signerName : 'Verified Signer';
        const rolePart =
          sig.signerTitle && isWinAnsiSafe(sig.signerTitle) && sig.signerTitle.trim()
            ? ` (${sig.signerTitle.trim()})`
            : '';
        const stampText = `Signed by ${safeSigner}${rolePart} | ${sig.signedAtIso
          .slice(0, 16)
          .replace('T', ' ')}`;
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

  // 4. Optional Watermark across all pages
  if (params.watermark && params.watermark.text.trim()) {
    const wmText = params.watermark.text.trim();
    const {r, g, b} = hexToRgbTuple(params.watermark.color || '#64748b');
    const wmOpacity = Math.max(0.06, Math.min(0.6, params.watermark.opacity || 0.18));
    const wmSize = Math.max(18, Math.min(84, params.watermark.fontSizePt || 44));
    for (const page of outPages) {
      const {width, height} = page.getSize();
      if (isWinAnsiSafe(wmText)) {
        const textWidth = fontBold.widthOfTextAtSize(wmText, wmSize);
        page.drawText(wmText, {
          x: width / 2 - textWidth * 0.35,
          y: height / 2 - textWidth * 0.35,
          size: wmSize,
          font: fontBold,
          color: rgb(r, g, b),
          opacity: wmOpacity,
          rotate: degrees(42),
        });
      } else {
        const rendered = renderUnicodeTextToPngBytes({
          text: wmText,
          fontSizePt: wmSize,
          color: params.watermark.color || '#64748b',
          bold: true,
          italic: false,
          opacity: wmOpacity,
        });
        if (rendered.bytes.length > 0) {
          const png = await outDoc.embedPng(rendered.bytes);
          page.drawImage(png, {
            x: (width - rendered.widthPt) / 2,
            y: (height - rendered.heightPt) / 2,
            width: rendered.widthPt,
            height: rendered.heightPt,
            rotate: degrees(35),
          });
        }
      }
    }
  }

  // 5. Optional Page Numbering Footer
  if (params.addPageNumbers && outPages.length > 0) {
    const total = outPages.length;
    outPages.forEach((p, idx) => {
      const {width} = p.getSize();
      const label = `${idx + 1} / ${total}`;
      const tw = fontRegular.widthOfTextAtSize(label, 9);
      p.drawText(label, {
        x: (width - tw) / 2,
        y: 14,
        size: 9,
        font: fontRegular,
        color: rgb(0.4, 0.44, 0.5),
      });
    });
  }

  const finalTitle = params.metadata?.title?.trim() || params.title;
  if (finalTitle) outDoc.setTitle(finalTitle);
  if (params.metadata?.subject?.trim()) outDoc.setSubject(params.metadata.subject.trim());
  if (params.metadata?.keywords?.trim()) {
    outDoc.setKeywords(
      params.metadata.keywords
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean),
    );
  }
  outDoc.setProducer('RPDF-Editor v0.2.0');
  if (params.metadata?.author?.trim()) {
    outDoc.setAuthor(params.metadata.author.trim());
  } else if (params.signatures.length > 0) {
    const signers = params.signatures.map((s) => s.signerName).join(', ');
    outDoc.setAuthor(signers);
    if (!params.metadata?.keywords?.trim()) {
      outDoc.setKeywords(['digitally-signed-offline', 'rpdf-editor']);
    }
  }

  const savedBytes = await outDoc.save();
  const sha256 = await computeSha256Hex(savedBytes);
  return {bytes: savedBytes, sha256, pageCount: outDoc.getPageCount()};
}

export async function extractPagesToPdf(
  sourceBytes: ArrayBuffer,
  selectedPositions: number[],
  pageOps: PageOperationState,
  title: string,
): Promise<{bytes: Uint8Array; sha256: string; pageCount: number}> {
  const srcDoc = await PDFDocument.load(sourceBytes.slice(0));
  const outDoc = await PDFDocument.create();
  for (const pos of selectedPositions) {
    const origIdx = pageOps.pageOrder[pos];
    if (origIdx === undefined) continue;
    let page;
    if (origIdx === -1) {
      page = outDoc.addPage([595.28, 841.89]);
      drawBlankPageTemplateOnPdfPage(page, pageOps.pageTemplates?.[pos]);
    } else if (origIdx >= 0 && origIdx < srcDoc.getPageCount()) {
      const [copied] = await outDoc.copyPages(srcDoc, [origIdx]);
      page = outDoc.addPage(copied);
    } else {
      continue;
    }
    const extraRot = pageOps.rotations[pos] ?? 0;
    if (extraRot !== 0) {
      page.setRotation(degrees((page.getRotation().angle + extraRot) % 360));
    }
  }
  outDoc.setTitle(title);
  outDoc.setProducer('RPDF-Editor v0.2.0');
  const bytes = await outDoc.save();
  const sha256 = await computeSha256Hex(bytes);
  return {bytes, sha256, pageCount: outDoc.getPageCount()};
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
  page1.drawText('Document Reference: KGP-2026-020', {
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
  page1.drawText('Effective Date: December 12, 2026', {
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
  doc.setProducer('RPDF-Editor v0.2.0');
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
  sources: Array<{name: string; bytes: ArrayBuffer; pageIndices?: number[]}>,
  outputTitle: string,
  options?: {
    addPageNumbers?: boolean;
    normalizeToA4?: boolean;
    interleave?: boolean;
  },
): Promise<{bytes: Uint8Array; pageCount: number; sha256: string}> {
  const outDoc = await PDFDocument.create();
  const loadedDocs: Array<{doc: PDFDocument; indices: number[]}> = [];

  for (const src of sources) {
    const loaded = await PDFDocument.load(src.bytes.slice(0));
    const allIndices = loaded.getPageIndices();
    const chosen =
      src.pageIndices && src.pageIndices.length > 0
        ? src.pageIndices.filter((idx) => idx >= 0 && idx < allIndices.length)
        : allIndices;
    loadedDocs.push({doc: loaded, indices: chosen.length > 0 ? chosen : allIndices});
  }

  const appendPage = async (srcDoc: PDFDocument, pageIdx: number) => {
    if (options?.normalizeToA4) {
      const a4W = 595.28;
      const a4H = 841.89;
      const srcPage = srcDoc.getPage(pageIdx);
      const {width: srcW, height: srcH} = srcPage.getSize();
      if (Math.abs(srcW - a4W) < 1 && Math.abs(srcH - a4H) < 1) {
        const [copied] = await outDoc.copyPages(srcDoc, [pageIdx]);
        outDoc.addPage(copied);
        return;
      }
      try {
        const [embedded] = await outDoc.embedPdf(srcDoc, [pageIdx]);
        const page = outDoc.addPage([a4W, a4H]);
        const scale = Math.min(a4W / embedded.width, a4H / embedded.height);
        const drawW = embedded.width * scale;
        const drawH = embedded.height * scale;
        page.drawPage(embedded, {
          x: (a4W - drawW) / 2,
          y: (a4H - drawH) / 2,
          width: drawW,
          height: drawH,
        });
      } catch {
        // Fallback for blank/empty source pages without a /Contents stream
        const blankPage = outDoc.addPage([a4W, a4H]);
        drawBlankPageTemplateOnPdfPage(blankPage, 'blank');
      }
    } else {
      const [copied] = await outDoc.copyPages(srcDoc, [pageIdx]);
      outDoc.addPage(copied);
    }
  };

  if (options?.interleave && loadedDocs.length > 1) {
    const maxLen = Math.max(...loadedDocs.map((d) => d.indices.length));
    for (let i = 0; i < maxLen; i++) {
      for (const entry of loadedDocs) {
        if (i < entry.indices.length) {
          await appendPage(entry.doc, entry.indices[i]);
        }
      }
    }
  } else {
    for (const entry of loadedDocs) {
      for (const idx of entry.indices) {
        await appendPage(entry.doc, idx);
      }
    }
  }

  if (options?.addPageNumbers) {
    const font = await outDoc.embedFont(StandardFonts.Helvetica);
    const pages = outDoc.getPages();
    const total = pages.length;
    pages.forEach((p, idx) => {
      const {width} = p.getSize();
      const label = `${idx + 1} / ${total}`;
      const tw = font.widthOfTextAtSize(label, 9);
      p.drawText(label, {
        x: (width - tw) / 2,
        y: 16,
        size: 9,
        font,
        color: rgb(0.4, 0.44, 0.5),
      });
    });
  }

  outDoc.setTitle(outputTitle);
  outDoc.setProducer('RPDF-Editor v0.2.0');
  const bytes = await outDoc.save();
  const sha256 = await computeSha256Hex(bytes);
  return {bytes, pageCount: outDoc.getPageCount(), sha256};
}

export async function processScannedImage(
  sourceDataUrl: string,
  filter: ScanFilter,
  rotationDeg: number,
  brightness = 0,
  contrast = 0,
  trimPercent = 0,
  quality: ScanQuality = 'hd',
): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const trimRatio = Math.max(0, Math.min(0.15, trimPercent / 100));
      const srcX = Math.round(img.width * trimRatio);
      const srcY = Math.round(img.height * trimRatio);
      const srcW = Math.max(10, Math.round(img.width * (1 - trimRatio * 2)));
      const srcH = Math.max(10, Math.round(img.height * (1 - trimRatio * 2)));

      const swap = rotationDeg % 180 !== 0;
      const w = swap ? srcH : srcW;
      const h = swap ? srcW : srcH;
      const maxDim = quality === 'standard' ? 1900 : 2600;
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

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.save();
      ctx.translate(targetW / 2, targetH / 2);
      ctx.rotate((rotationDeg * Math.PI) / 180);
      const drawW = swap ? targetH : targetW;
      const drawH = swap ? targetW : targetH;
      ctx.drawImage(img, srcX, srcY, srcW, srcH, -drawW / 2, -drawH / 2, drawW, drawH);
      ctx.restore();

      const needsPixelPass = filter !== 'original' || brightness !== 0 || contrast !== 0;
      if (needsPixelPass) {
        const imgData = ctx.getImageData(0, 0, targetW, targetH);
        const d = imgData.data;
        const cFactor = (259 * (contrast + 255)) / (255 * (259 - contrast));
        const clamp = (n: number) => (n < 0 ? 0 : n > 255 ? 255 : n);

        // Estimate local page illumination on a fast 48x48 grid to remove uneven phone shadows
        const needsIlluminationNorm =
          filter === 'document_bw' || filter === 'magic_color';
        const gW = 48;
        const gH = 48;
        const bgGrid = needsIlluminationNorm ? new Float32Array(gW * gH) : null;
        if (bgGrid) {
          for (let gy = 0; gy < gH; gy++) {
            const sy = Math.min(targetH - 1, Math.floor(((gy + 0.5) * targetH) / gH));
            for (let gx = 0; gx < gW; gx++) {
              const sx = Math.min(targetW - 1, Math.floor(((gx + 0.5) * targetW) / gW));
              // Sample max luminance in a small neighborhood so ink strokes don't darken background estimate
              let maxLum = 40;
              for (let dy = -2; dy <= 2; dy++) {
                const yy = Math.max(0, Math.min(targetH - 1, sy + dy * 4));
                for (let dx = -2; dx <= 2; dx++) {
                  const xx = Math.max(0, Math.min(targetW - 1, sx + dx * 4));
                  const idx = (yy * targetW + xx) * 4;
                  const l = 0.299 * d[idx] + 0.587 * d[idx + 1] + 0.114 * d[idx + 2];
                  if (l > maxLum) maxLum = l;
                }
              }
              bgGrid[gy * gW + gx] = maxLum;
            }
          }
        }

        const lumArr =
          filter === 'document_bw' || filter === 'magic_color'
            ? new Float32Array(targetW * targetH)
            : null;

        for (let y = 0; y < targetH; y++) {
          const gy = bgGrid ? Math.min(gH - 1.001, (y / targetH) * (gH - 1)) : 0;
          const gy0 = Math.floor(gy);
          const wy = gy - gy0;

          for (let x = 0; x < targetW; x++) {
            const i = (y * targetW + x) * 4;
            let r = clamp(cFactor * (d[i] + brightness - 128) + 128);
            let g = clamp(cFactor * (d[i + 1] + brightness - 128) + 128);
            let b = clamp(cFactor * (d[i + 2] + brightness - 128) + 128);

            if (bgGrid) {
              const gx = Math.min(gW - 1.001, (x / targetW) * (gW - 1));
              const gx0 = Math.floor(gx);
              const wx = gx - gx0;
              const b00 = bgGrid[gy0 * gW + gx0];
              const b10 = bgGrid[gy0 * gW + gx0 + 1];
              const b01 = bgGrid[(gy0 + 1) * gW + gx0];
              const b11 = bgGrid[(gy0 + 1) * gW + gx0 + 1];
              const localBg =
                b00 * (1 - wx) * (1 - wy) +
                b10 * wx * (1 - wy) +
                b01 * (1 - wx) * wy +
                b11 * wx * wy;
              const gain = Math.min(2.2, 244 / Math.max(70, localBg));
              r = clamp(r * (filter === 'document_bw' ? gain : 1 + (gain - 1) * 0.72));
              g = clamp(g * (filter === 'document_bw' ? gain : 1 + (gain - 1) * 0.72));
              b = clamp(b * (filter === 'document_bw' ? gain : 1 + (gain - 1) * 0.72));
            }

            const lum = 0.299 * r + 0.587 * g + 0.114 * b;
            if (lumArr) lumArr[y * targetW + x] = lum;

            if (filter === 'grayscale') {
              r = lum;
              g = lum;
              b = lum;
            } else if (filter === 'document_bw') {
              const v = lum > 176 ? 255 : lum < 96 ? 12 : clamp(((lum - 96) / 80) * 255);
              r = v;
              g = v;
              b = v;
            } else if (filter === 'magic_color') {
              const boost = (c: number) => clamp((c - 128) * 1.24 + 136);
              r = boost(r);
              g = boost(g);
              b = boost(b);
            }
            d[i] = r;
            d[i + 1] = g;
            d[i + 2] = b;
          }
        }

        // Subtle edge sharpening for crisp scanned text
        if (lumArr && quality === 'hd' && targetW >= 16 && targetH >= 16) {
          const sharpAmount = filter === 'document_bw' ? 0.32 : 0.26;
          for (let y = 1; y < targetH - 1; y++) {
            const row = y * targetW;
            for (let x = 1; x < targetW - 1; x++) {
              const p = row + x;
              const avgNeighbor =
                (lumArr[p - 1] +
                  lumArr[p + 1] +
                  lumArr[p - targetW] +
                  lumArr[p + targetW]) *
                0.25;
              const detail = (lumArr[p] - avgNeighbor) * sharpAmount;
              const idx = p * 4;
              d[idx] = clamp(d[idx] + detail);
              d[idx + 1] = clamp(d[idx + 1] + detail);
              d[idx + 2] = clamp(d[idx + 2] + detail);
            }
          }
        }

        ctx.putImageData(imgData, 0, 0);
      }

      const jpegQuality = quality === 'standard' ? 0.88 : 0.95;
      resolve(canvas.toDataURL('image/jpeg', jpegQuality));
    };
    img.onerror = () => resolve(sourceDataUrl);
    img.src = sourceDataUrl;
  });
}

export async function createSampleScanDataUrl(): Promise<string> {
  const canvas = document.createElement('canvas');
  canvas.width = 1240;
  canvas.height = 1754;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = '#f9fafb';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 4;
  ctx.strokeRect(56, 56, 1128, 1642);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 44px system-ui, sans-serif';
  ctx.fillText('SCANNED RECEIPT & FORM', 112, 175);

  ctx.fillStyle = '#475569';
  ctx.font = '28px system-ui, sans-serif';
  ctx.fillText('Captured via RPDF-Editor v0.2.0 Offline Scanner', 112, 236);
  ctx.fillText('Date: 2026-12-12   Ref: #SCN-4092', 112, 286);

  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(112, 344, 1016, 3);

  const lines = [
    'Item 01 — Document Digitization ................. $120.00',
    'Item 02 — Archival Indexing ..................... $85.00',
    'Item 03 — Verification Stamp .................... $45.00',
    'Total Due ....................................... $250.00',
  ];
  ctx.fillStyle = '#1e293b';
  ctx.font = '30px system-ui, sans-serif';
  lines.forEach((line, i) => {
    ctx.fillText(line, 112, 430 + i * 74);
  });

  return canvas.toDataURL('image/jpeg', 0.95);
}

export async function scannedPagesToPdf(
  pages: ScannedPage[],
  title: string,
  paperSize: ScanPaperSize = 'auto',
): Promise<{bytes: Uint8Array; sha256: string; pageCount: number}> {
  const doc = await PDFDocument.create();
  for (const p of pages) {
    const bytes = dataUrlToBytes(p.processedDataUrl);
    const isPng = p.processedDataUrl.startsWith('data:image/png');
    const embedded = isPng ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);

    const isLandscape = embedded.width > embedded.height;
    let pageW = isLandscape ? 841.89 : 595.28;
    let pageH = isLandscape ? 595.28 : 841.89;
    if (paperSize === 'a4') {
      pageW = isLandscape ? 841.89 : 595.28;
      pageH = isLandscape ? 595.28 : 841.89;
    } else if (paperSize === 'letter') {
      pageW = isLandscape ? 792 : 612;
      pageH = isLandscape ? 612 : 792;
    }

    const page = doc.addPage([pageW, pageH]);
    page.drawRectangle({
      x: 0,
      y: 0,
      width: pageW,
      height: pageH,
      color: rgb(1, 1, 1),
    });
    const margin = 8;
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
  doc.setCreator('RPDF-Editor HD Scanner');
  doc.setProducer('RPDF-Editor v0.2.0 Offline Scanner');
  const bytes = await doc.save();
  const sha256 = await computeSha256Hex(bytes);
  return {bytes, sha256, pageCount: doc.getPageCount()};
}
