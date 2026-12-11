import type {
  EditorStateSnapshot,
  ExtractedTextItem,
  PageOperationState,
  TextEditOverlay,
} from '../types/pdf';

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(1)} MB`;
}

export function formatShortHexHash(hex: string | undefined, length = 12): string {
  if (!hex) return '';
  if (hex.length <= length) return hex;
  return `${hex.slice(0, length)}…${hex.slice(-6)}`;
}

export function normalizeRect(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): {xRatio: number; yRatio: number; widthRatio: number; heightRatio: number} {
  const left = Math.max(0, Math.min(x1, x2));
  const top = Math.max(0, Math.min(y1, y2));
  const right = Math.min(1, Math.max(x1, x2));
  const bottom = Math.min(1, Math.max(y1, y2));
  return {
    xRatio: left,
    yRatio: top,
    widthRatio: Math.max(0.01, right - left),
    heightRatio: Math.max(0.01, bottom - top),
  };
}

export function createInitialPageOps(pageCount: number): PageOperationState {
  return {
    pageOrder: Array.from({length: Math.max(1, pageCount)}, (_, i) => i),
    rotations: {},
  };
}

export function movePageInOrder(
  state: PageOperationState,
  fromPos: number,
  toPos: number,
): PageOperationState {
  if (
    fromPos < 0 ||
    toPos < 0 ||
    fromPos >= state.pageOrder.length ||
    toPos >= state.pageOrder.length ||
    fromPos === toPos
  ) {
    return state;
  }
  const nextOrder = [...state.pageOrder];
  const [moved] = nextOrder.splice(fromPos, 1);
  nextOrder.splice(toPos, 0, moved);

  const nextRotations: Record<number, number> = {};
  const oldRotList = state.pageOrder.map((_, idx) => state.rotations[idx] ?? 0);
  const [movedRot] = oldRotList.splice(fromPos, 1);
  oldRotList.splice(toPos, 0, movedRot);
  oldRotList.forEach((deg, idx) => {
    if (deg % 360 !== 0) nextRotations[idx] = deg % 360;
  });

  return {pageOrder: nextOrder, rotations: nextRotations};
}

export function rotatePageAtPosition(
  state: PageOperationState,
  pos: number,
  deltaDegrees = 90,
): PageOperationState {
  if (pos < 0 || pos >= state.pageOrder.length) return state;
  const current = state.rotations[pos] ?? 0;
  const next = (current + deltaDegrees + 360) % 360;
  const nextRotations = {...state.rotations};
  if (next === 0) {
    delete nextRotations[pos];
  } else {
    nextRotations[pos] = next;
  }
  return {pageOrder: [...state.pageOrder], rotations: nextRotations};
}

export function deletePageAtPosition(
  state: PageOperationState,
  pos: number,
): PageOperationState {
  if (state.pageOrder.length <= 1 || pos < 0 || pos >= state.pageOrder.length) {
    return state;
  }
  const nextOrder = state.pageOrder.filter((_, i) => i !== pos);
  const oldRotList = state.pageOrder
    .map((_, i) => state.rotations[i] ?? 0)
    .filter((_, i) => i !== pos);
  const nextRotations: Record<number, number> = {};
  oldRotList.forEach((deg, idx) => {
    if (deg % 360 !== 0) nextRotations[idx] = deg % 360;
  });
  return {pageOrder: nextOrder, rotations: nextRotations};
}

export function insertBlankPageAfter(
  state: PageOperationState,
  pos: number,
): PageOperationState {
  const insertAt = Math.min(state.pageOrder.length, Math.max(0, pos + 1));
  const nextOrder = [...state.pageOrder];
  nextOrder.splice(insertAt, 0, -1);

  const oldRotList = state.pageOrder.map((_, i) => state.rotations[i] ?? 0);
  oldRotList.splice(insertAt, 0, 0);
  const nextRotations: Record<number, number> = {};
  oldRotList.forEach((deg, idx) => {
    if (deg % 360 !== 0) nextRotations[idx] = deg % 360;
  });
  return {pageOrder: nextOrder, rotations: nextRotations};
}

export function mergeTextOverlay(
  existing: TextEditOverlay[],
  incoming: TextEditOverlay,
): TextEditOverlay[] {
  const idx = existing.findIndex(
    (item) =>
      item.id === incoming.id ||
      (incoming.sourceItemId && item.sourceItemId === incoming.sourceItemId),
  );
  if (idx === -1) {
    return [...existing, incoming];
  }
  const copy = [...existing];
  copy[idx] = incoming;
  return copy;
}

export function searchExtractedText(
  items: ExtractedTextItem[],
  edits: TextEditOverlay[],
  query: string,
): Array<{pageIndex: number; text: string; itemId: string}> {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return [];

  const editBySource = new Map<string, TextEditOverlay>();
  for (const edit of edits) {
    if (edit.sourceItemId) editBySource.set(edit.sourceItemId, edit);
  }

  const results: Array<{pageIndex: number; text: string; itemId: string}> = [];
  for (const item of items) {
    const edited = editBySource.get(item.id);
    const effectiveText = edited ? edited.text : item.originalText;
    if (effectiveText.toLowerCase().includes(normalized)) {
      results.push({
        pageIndex: item.pageIndex,
        text: effectiveText,
        itemId: item.id,
      });
    }
  }
  for (const edit of edits) {
    if (edit.isNew && edit.text.toLowerCase().includes(normalized)) {
      results.push({
        pageIndex: edit.pageIndex,
        text: edit.text,
        itemId: edit.id,
      });
    }
  }
  return results;
}

export function cloneSnapshot(snapshot: EditorStateSnapshot): EditorStateSnapshot {
  return JSON.parse(JSON.stringify(snapshot)) as EditorStateSnapshot;
}

export function hashPinSync(pin: string): string {
  // Deterministic lightweight hash for local PIN verification (not stored in plaintext)
  let h1 = 0x811c9dc5;
  for (let i = 0; i < pin.length; i++) {
    h1 ^= pin.charCodeAt(i);
    h1 = Math.imul(h1, 0x01000193);
  }
  return `pin_${(h1 >>> 0).toString(16)}`;
}
