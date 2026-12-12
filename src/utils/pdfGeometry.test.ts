import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateCssFontSizePx,
  calculatePdfLineBaselineY,
  clampMovedTextBox,
  createInitialPageOps,
  createOverlayFromExtracted,
  deletePageAtPosition,
  duplicatePageAtPosition,
  findAndReplaceTextOverlays,
  formatFileSize,
  getFontFamilyCssStack,
  hashPinSync,
  insertBlankPageAfter,
  mergeTextOverlay,
  movePageInOrder,
  normalizeRect,
  parsePageRanges,
  reversePageOrder,
  rotateAllPagesInOrder,
  rotatePageAtPosition,
  searchExtractedText,
} from './pdfGeometry';

test('formatFileSize formats bytes, KB, and MB cleanly', () => {
  assert.equal(formatFileSize(0), '0 KB');
  assert.equal(formatFileSize(512), '512 B');
  assert.equal(formatFileSize(2048), '2 KB');
  assert.equal(formatFileSize(2 * 1024 * 1024), '2.0 MB');
});

test('normalizeRect clamps to [0,1] and enforces positive size', () => {
  const rect = normalizeRect(0.8, 0.7, 0.2, 0.3);
  assert.equal(rect.xRatio, 0.2);
  assert.equal(rect.yRatio, 0.3);
  assert.ok(Math.abs(rect.widthRatio - 0.6) < 1e-9);
  assert.ok(Math.abs(rect.heightRatio - 0.4) < 1e-9);
});

test('page operations reorder, rotate, reverse, rotate-all, insert templated blank, and delete safely', () => {
  let state = createInitialPageOps(3);
  assert.deepEqual(state.pageOrder, [0, 1, 2]);

  state = rotatePageAtPosition(state, 1, 90);
  assert.equal(state.rotations[1], 90);

  state = movePageInOrder(state, 1, 0);
  assert.deepEqual(state.pageOrder, [1, 0, 2]);
  assert.equal(state.rotations[0], 90);

  state = insertBlankPageAfter(state, 0, 'lined');
  assert.deepEqual(state.pageOrder, [1, -1, 0, 2]);
  assert.equal(state.rotations[0], 90);
  assert.equal(state.pageTemplates?.[1], 'lined');

  state = reversePageOrder(state);
  assert.deepEqual(state.pageOrder, [2, 0, -1, 1]);
  assert.equal(state.rotations[3], 90);
  assert.equal(state.pageTemplates?.[2], 'lined');

  state = rotateAllPagesInOrder(state, 90);
  assert.equal(state.rotations[0], 90);
  assert.equal(state.rotations[3], 180);

  state = deletePageAtPosition(state, 0);
  assert.deepEqual(state.pageOrder, [0, -1, 1]);

  // Deleting down to single page stops at 1 page
  state = deletePageAtPosition(state, 0);
  state = deletePageAtPosition(state, 0);
  const finalState = deletePageAtPosition(state, 0);
  assert.equal(finalState.pageOrder.length, 1);
});

test('mergeTextOverlay and findAndReplaceTextOverlays update text while preserving cover coords', () => {
  const items = [
    {
      id: 'p0-1',
      pageIndex: 0,
      originalText: 'Old Company Name',
      xRatio: 0.1,
      yRatio: 0.1,
      widthRatio: 0.2,
      heightRatio: 0.03,
      fontSizePt: 12,
      isBold: false,
      isItalic: false,
    },
    {
      id: 'p1-1',
      pageIndex: 1,
      originalText: 'Old Logo Inc',
      xRatio: 0.2,
      yRatio: 0.3,
      widthRatio: 0.2,
      heightRatio: 0.03,
      fontSizePt: 12,
      isBold: false,
      isItalic: false,
    },
  ];
  let edits = mergeTextOverlay([], {
    id: 'edit-1',
    sourceItemId: 'p0-1',
    pageIndex: 0,
    text: 'Zagros Tech LLC',
    originalText: 'Old Company Name',
    xRatio: 0.1,
    yRatio: 0.1,
    widthRatio: 0.2,
    heightRatio: 0.03,
    fontSizePt: 12,
    color: '#111827',
    bold: true,
    italic: false,
    isNew: false,
    coverBackground: true,
  });

  assert.equal(searchExtractedText(items, edits, 'Old Company').length, 0);
  const matches = searchExtractedText(items, edits, 'Zagros');
  assert.equal(matches.length, 1);
  assert.equal(matches[0].text, 'Zagros Tech LLC');

  const replaced = findAndReplaceTextOverlays(items, edits, 'old', 'New', false);
  assert.equal(replaced.replacedCount, 1);
  const p1Edit = replaced.nextEdits.find((e) => e.sourceItemId === 'p1-1');
  assert.equal(p1Edit?.text, 'New Logo Inc');
  assert.equal(p1Edit?.coverXRatio, 0.2);

  edits = mergeTextOverlay(edits, {
    ...edits[0],
    text: 'Erbil Studio',
  });
  assert.equal(edits.length, 1);
  assert.equal(searchExtractedText(items, edits, 'Erbil').length, 1);
});

test('hashPinSync produces consistent non-plaintext hashes', () => {
  const h1 = hashPinSync('1234');
  const h2 = hashPinSync('1234');
  const h3 = hashPinSync('4321');
  assert.equal(h1, h2);
  assert.notEqual(h1, h3);
  assert.ok(!h1.includes('1234'));
});

test('text scaling, baseline alignment, clamping, snap-to-grid, and cover preservation stay exact', () => {
  assert.equal(calculateCssFontSizePx(12, 612, 612), 12);
  assert.equal(calculateCssFontSizePx(12, 760, 595.28), (12 * 760) / 595.28);

  const pageH = 841.89;
  const fontSize = 14;
  const origBaselinePdfY = 680;
  const viewportBaselineY = pageH - origBaselinePdfY;
  const topY = viewportBaselineY - fontSize * 0.85;
  const yRatio = topY / pageH;
  const savedBaselineY = calculatePdfLineBaselineY(pageH, yRatio, fontSize, 0, 1.2);
  assert.ok(Math.abs(savedBaselineY - origBaselinePdfY) < 1e-6);

  const secondLineY = calculatePdfLineBaselineY(pageH, yRatio, fontSize, 1, 1.2);
  assert.ok(Math.abs(secondLineY - (origBaselinePdfY - fontSize * 1.2)) < 1e-6);

  const overlay = createOverlayFromExtracted({
    id: 'p0-t1',
    pageIndex: 0,
    originalText: 'Client Name',
    xRatio: 0.1,
    yRatio: 0.2,
    widthRatio: 0.25,
    heightRatio: 0.02,
    fontSizePt: 12,
    isBold: true,
    isItalic: false,
  });
  const moved = clampMovedTextBox(0.5, 0.7, overlay.widthRatio, overlay.heightRatio);
  assert.equal(moved.xRatio, 0.5);
  assert.equal(moved.yRatio, 0.7);
  assert.equal(overlay.coverXRatio, 0.1);
  assert.equal(overlay.coverYRatio, 0.2);

  const snapped = clampMovedTextBox(0.513, 0.709, 0.2, 0.03, true);
  assert.ok(Math.abs(snapped.xRatio - 0.52) < 1e-9);
  assert.ok(Math.abs(snapped.yRatio - 0.7) < 1e-9);

  const clamped = clampMovedTextBox(-0.2, 1.4, 0.2, 0.05);
  assert.equal(clamped.xRatio, 0);
  assert.ok(clamped.yRatio <= 1 - 0.05);
});

test('duplicatePageAtPosition and parsePageRanges work reliably', () => {
  let state = createInitialPageOps(3);
  state = rotatePageAtPosition(state, 1, 90);
  state = duplicatePageAtPosition(state, 1);
  assert.deepEqual(state.pageOrder, [0, 1, 1, 2]);
  assert.equal(state.rotations[1], 90);
  assert.equal(state.rotations[2], 90);

  assert.deepEqual(parsePageRanges('all', 4), [0, 1, 2, 3]);
  assert.deepEqual(parsePageRanges('1-2, 4', 5), [0, 1, 3]);
  assert.deepEqual(parsePageRanges('3-1', 5), [0, 1, 2]);
  assert.deepEqual(parsePageRanges('invalid', 3), [0, 1, 2]);
});

test('createOverlayFromExtracted and getFontFamilyCssStack preserve PDF font identity and color', () => {
  const serifItem = {
    id: 'p0-serif',
    pageIndex: 0,
    originalText: 'Legal Header',
    xRatio: 0.12,
    yRatio: 0.15,
    widthRatio: 0.3,
    heightRatio: 0.025,
    fontSizePt: 14,
    isBold: true,
    isItalic: false,
    fontFamily: 'serif' as const,
    fontName: 'Times New Roman',
    textColor: '#1d4ed8',
  };
  const overlay = createOverlayFromExtracted(serifItem);
  assert.equal(overlay.fontFamily, 'original');
  assert.equal(overlay.fallbackFontFamily, 'serif');
  assert.equal(overlay.sourceFontName, 'Times New Roman');
  assert.equal(overlay.color, '#1d4ed8');

  const stack = getFontFamilyCssStack(overlay.fontFamily, overlay.sourceFontName, overlay.fallbackFontFamily);
  assert.ok(stack.includes('Times New Roman'));
  assert.ok(stack.includes('serif'));

  const georgiaStack = getFontFamilyCssStack('georgia');
  assert.ok(georgiaStack.startsWith('Georgia'));

  const arabicStack = getFontFamilyCssStack('arabic');
  assert.ok(arabicStack.includes('Noto Sans Arabic'));

  const replaced = findAndReplaceTextOverlays([serifItem], [], 'Legal', 'Signed', true);
  assert.equal(replaced.replacedCount, 1);
  assert.equal(replaced.nextEdits[0]?.sourceFontName, 'Times New Roman');
  assert.equal(replaced.nextEdits[0]?.fontFamily, 'original');
  assert.equal(replaced.nextEdits[0]?.color, '#1d4ed8');
});
