export type AppTab = 'files' | 'combine' | 'scan' | 'settings';

export type LanguageCode = 'en' | 'ku';

export type ColorTheme = 'indigo' | 'emerald' | 'crimson' | 'amber' | 'plum';

export interface AppSettings {
  darkMode: boolean;
  colorTheme: ColorTheme;
  language: LanguageCode;
  requirePinToSign: boolean;
  signingPinHash: string | null;
}

export interface StoredPdfFile {
  id: string;
  name: string;
  data: ArrayBuffer;
  pageCount: number;
  sizeBytes: number;
  lastOpenedAt: number;
  updatedAt: number;
  isSigned: boolean;
  sha256?: string;
}

export interface SavedSignature {
  id: string;
  label: string;
  dataUrl: string;
  createdAt: number;
}

export interface ExtractedTextItem {
  id: string;
  pageIndex: number;
  originalText: string;
  xRatio: number;
  yRatio: number;
  widthRatio: number;
  heightRatio: number;
  fontSizePt: number;
  isBold: boolean;
  isItalic: boolean;
}

export interface TextEditOverlay {
  id: string;
  sourceItemId?: string;
  pageIndex: number;
  text: string;
  originalText: string;
  xRatio: number;
  yRatio: number;
  widthRatio: number;
  heightRatio: number;
  fontSizePt: number;
  color: string;
  bold: boolean;
  italic: boolean;
  isNew: boolean;
  coverBackground: boolean;
}

export type AnnotationTool =
  | 'highlight'
  | 'pen'
  | 'rect'
  | 'circle'
  | 'line'
  | 'whiteout'
  | 'note';

export interface PdfAnnotation {
  id: string;
  pageIndex: number;
  type: AnnotationTool;
  color: string;
  strokeWidth: number;
  xRatio: number;
  yRatio: number;
  widthRatio: number;
  heightRatio: number;
  points?: Array<{x: number; y: number}>;
  noteText?: string;
}

export interface PlacedSignature {
  id: string;
  pageIndex: number;
  dataUrl: string;
  signerName: string;
  signedAtIso: string;
  xRatio: number;
  yRatio: number;
  widthRatio: number;
  heightRatio: number;
  includeVerificationStamp: boolean;
}

export interface PageOperationState {
  // Ordered list of original 0-based page indices, or -1 for an inserted blank page
  pageOrder: number[];
  // Map of position index in pageOrder -> rotation in degrees (0, 90, 180, 270)
  rotations: Record<number, number>;
}

export interface EditorStateSnapshot {
  textEdits: TextEditOverlay[];
  annotations: PdfAnnotation[];
  signatures: PlacedSignature[];
  pageOps: PageOperationState;
}

export type EditorMode = 'read' | 'editText' | 'draw' | 'sign' | 'annotate' | 'pages';

export type ScanFilter = 'original' | 'document_bw' | 'magic_color' | 'grayscale';

export interface ScannedPage {
  id: string;
  originalDataUrl: string;
  processedDataUrl: string;
  filter: ScanFilter;
  rotation: number;
}
