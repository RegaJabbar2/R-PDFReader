import type {LanguageCode} from '../types/pdf';

export interface TranslationStrings {
  appName: string;
  versionLabel: string;
  navPdfFiles: string;
  navCombine: string;
  navScan: string;
  navSettings: string;
  openPdf: string;
  recentOpenedPdfs: string;
  searchFilesPlaceholder: string;
  noRecentPdfsTitle: string;
  noRecentPdfsDesc: string;
  loadSamplePdf: string;
  pageLabel: string;
  pagesLabel: string;
  signedBadge: string;
  deleteFile: string;
  renameFile: string;
  installApp: string;
  installIosTitle: string;
  installIosStep1: string;
  installIosStep2: string;
  close: string;

  // Combine PDF Files
  combineTitle: string;
  combineSubtitle: string;
  addFromDevice: string;
  addFromLibrary: string;
  selectedForCombine: string;
  combinedFileName: string;
  combineAction: string;
  needTwoFiles: string;
  noLibraryFilesToCombine: string;
  combineMoveUp: string;
  combineMoveDown: string;
  combineRemove: string;

  // Settings
  settingsTitle: string;
  appearanceSection: string;
  darkMode: string;
  darkModeDesc: string;
  colorTheme: string;
  colorThemeDesc: string;
  languageSection: string;
  languageLabel: string;
  languageEnglish: string;
  languageKurdish: string;
  securitySection: string;
  requirePinToSign: string;
  requirePinDesc: string;
  setPin: string;
  changePin: string;
  enterPinPrompt: string;
  pinMismatch: string;
  pinSaved: string;
  storageSection: string;
  clearSavedSignatures: string;
  restoreSampleDoc: string;
  themeIndigo: string;
  themeEmerald: string;
  themeCrimson: string;
  themeAmber: string;
  themePlum: string;

  // Scanner
  scanTitle: string;
  cameraUnavailableTitle: string;
  cameraUnavailableDesc: string;
  capturePage: string;
  importPhoto: string;
  useSampleScan: string;
  scannedPagesCount: string;
  filterOriginal: string;
  filterDocumentBw: string;
  filterMagicColor: string;
  filterGrayscale: string;
  rotatePage: string;
  removePage: string;
  saveAsPdf: string;
  scanDocumentName: string;
  clearAllScans: string;

  // Reader & Editor
  back: string;
  save: string;
  saveAs: string;
  saveAsTitle: string;
  newFileName: string;
  saveToLibraryCopy: string;
  downloadToDevice: string;
  saveAsConfirm: string;
  savedAsNotice: string;
  exportPdf: string;
  sharePdf: string;
  savedNotice: string;
  undo: string;
  redo: string;
  searchInPdf: string;
  searchPlaceholder: string;
  noMatches: string;
  matchesFound: string;
  nightPaper: string;
  zoomIn: string;
  zoomOut: string;
  fitWidth: string;
  modeRead: string;
  modeEditText: string;
  modeDraw: string;
  modeSign: string;
  modeAnnotate: string;
  modePages: string;

  // Edit Text
  editTextHint: string;
  addNewText: string;
  editTextElement: string;
  textContent: string;
  fontSize: string;
  textColor: string;
  bold: string;
  italic: string;
  applyEdit: string;
  resetEdit: string;
  deleteTextBlock: string;
  editableBlocksCount: string;

  // Sign
  signDocumentTitle: string;
  drawSignature: string;
  typeSignature: string;
  savedSignatures: string;
  signerName: string;
  signerNamePlaceholder: string;
  inkColor: string;
  clearCanvas: string;
  includeSecuritySeal: string;
  saveSignatureForReuse: string;
  placeSignature: string;
  tapPageToPlaceSignature: string;
  securityPinRequired: string;
  unlockAndSign: string;
  wrongPin: string;
  signatureAppliedNotice: string;
  documentHashLabel: string;

  // Draw & Annotate
  toolHighlight: string;
  toolPen: string;
  toolRect: string;
  toolCircle: string;
  toolLine: string;
  toolWhiteout: string;
  toolNote: string;
  notePrompt: string;
  strokeSize: string;
  clearDrawings: string;
  drawHint: string;

  // Pages & Delete Pages
  organizePagesTitle: string;
  moveUp: string;
  moveDown: string;
  rotate90: string;
  insertBlankPage: string;
  mergePdf: string;
  deletePage: string;
  deletePageShort: string;
  cannotDeleteLastPage: string;
}

const en: TranslationStrings = {
  appName: 'R-PDFReader',
  versionLabel: 'Version 0.1.0',
  navPdfFiles: 'Pdf Files',
  navCombine: 'Combine PDF Files',
  navScan: 'Scan',
  navSettings: 'Settings',
  openPdf: 'Open PDF',
  recentOpenedPdfs: 'Recent Opened PDF Files',
  searchFilesPlaceholder: 'Search recent PDF files...',
  noRecentPdfsTitle: 'No recent PDF files',
  noRecentPdfsDesc: 'Tap Open PDF at the top left to read, edit text, draw, or sign any local PDF document offline.',
  loadSamplePdf: 'Load Sample PDF',
  pageLabel: 'page',
  pagesLabel: 'pages',
  signedBadge: 'Signed',
  deleteFile: 'Delete file',
  renameFile: 'Rename file',
  installApp: 'Install App',
  installIosTitle: 'Install R-PDFReader',
  installIosStep1: 'Tap the Share button in your browser toolbar.',
  installIosStep2: 'Choose Add to Home Screen for offline access.',
  close: 'Close',

  combineTitle: 'Combine PDF Files',
  combineSubtitle: 'Select two or more PDF files, arrange their order, and merge them into a single PDF offline.',
  addFromDevice: 'Add PDFs from Device',
  addFromLibrary: 'Add from Recent PDFs',
  selectedForCombine: 'Files to Combine',
  combinedFileName: 'Combined_Document',
  combineAction: 'Combine PDF Files',
  needTwoFiles: 'Select at least 2 PDF files to combine.',
  noLibraryFilesToCombine: 'No saved PDFs available yet.',
  combineMoveUp: 'Move up',
  combineMoveDown: 'Move down',
  combineRemove: 'Remove',

  settingsTitle: 'Settings',
  appearanceSection: 'Appearance',
  darkMode: 'Dark Mode',
  darkModeDesc: 'Switch between light paper and dark slate surfaces',
  colorTheme: 'Color Theme',
  colorThemeDesc: 'Choose your accent palette across buttons and tools',
  languageSection: 'Language',
  languageLabel: 'App Language',
  languageEnglish: 'English',
  languageKurdish: 'Kurdish (کوردی)',
  securitySection: 'Signature Security',
  requirePinToSign: 'Require PIN to Sign',
  requirePinDesc: 'Protect saved signatures with a 4-digit local PIN',
  setPin: 'Set 4-digit PIN',
  changePin: 'Change PIN',
  enterPinPrompt: 'Enter a 4-digit PIN',
  pinMismatch: 'PIN must be 4 digits',
  pinSaved: 'Signing PIN saved locally',
  storageSection: 'Offline Storage',
  clearSavedSignatures: 'Clear Saved Signatures',
  restoreSampleDoc: 'Add Sample Editable PDF',
  themeIndigo: 'Indigo',
  themeEmerald: 'Emerald',
  themeCrimson: 'Crimson',
  themeAmber: 'Amber',
  themePlum: 'Plum',

  scanTitle: 'Document Scanner',
  cameraUnavailableTitle: 'Camera preview unavailable',
  cameraUnavailableDesc: 'Allow camera permission or import a document photo from your device to convert it into a crisp offline PDF.',
  capturePage: 'Capture Page',
  importPhoto: 'Import Photo',
  useSampleScan: 'Scan Demo Page',
  scannedPagesCount: 'Scanned Pages',
  filterOriginal: 'Original',
  filterDocumentBw: 'B&W Crisp',
  filterMagicColor: 'Enhanced',
  filterGrayscale: 'Grayscale',
  rotatePage: 'Rotate',
  removePage: 'Remove',
  saveAsPdf: 'Save as PDF',
  scanDocumentName: 'Scanned_Document',
  clearAllScans: 'Clear All',

  back: 'Back',
  save: 'Save',
  saveAs: 'Save As',
  saveAsTitle: 'Save PDF As',
  newFileName: 'New File Name',
  saveToLibraryCopy: 'Save as a new document in Recent PDFs',
  downloadToDevice: 'Download PDF file to device',
  saveAsConfirm: 'Save Copy',
  savedAsNotice: 'Saved new PDF copy locally',
  exportPdf: 'Export PDF',
  sharePdf: 'Share',
  savedNotice: 'Saved to local library with SHA-256 integrity seal',
  undo: 'Undo',
  redo: 'Redo',
  searchInPdf: 'Search',
  searchPlaceholder: 'Search text inside PDF...',
  noMatches: 'No matches',
  matchesFound: 'matches',
  nightPaper: 'Night Paper',
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  fitWidth: 'Fit',
  modeRead: 'Read',
  modeEditText: 'Edit Text',
  modeDraw: 'Draw',
  modeSign: 'Sign',
  modeAnnotate: 'Annotate',
  modePages: 'Pages',

  editTextHint: 'Tap any highlighted text block on the page to edit it, or add new text.',
  addNewText: 'Add Text',
  editTextElement: 'Edit Text Element',
  textContent: 'Text Content',
  fontSize: 'Size (pt)',
  textColor: 'Color',
  bold: 'Bold',
  italic: 'Italic',
  applyEdit: 'Apply',
  resetEdit: 'Revert',
  deleteTextBlock: 'Remove',
  editableBlocksCount: 'editable text elements',

  signDocumentTitle: 'Secure Digital Signature',
  drawSignature: 'Draw',
  typeSignature: 'Type',
  savedSignatures: 'Saved',
  signerName: 'Signer Full Name',
  signerNamePlaceholder: 'e.g. Azad Mohammed',
  inkColor: 'Ink Color',
  clearCanvas: 'Clear',
  includeSecuritySeal: 'Embed SHA-256 verification stamp & timestamp',
  saveSignatureForReuse: 'Save signature for future documents',
  placeSignature: 'Place Signature on Page',
  tapPageToPlaceSignature: 'Tap anywhere on the PDF page to stamp your signature',
  securityPinRequired: 'Enter Signing PIN to Unlock',
  unlockAndSign: 'Unlock',
  wrongPin: 'Incorrect 4-digit PIN',
  signatureAppliedNotice: 'Signature placed with local verification metadata',
  documentHashLabel: 'SHA-256 Digest',

  toolHighlight: 'Highlight',
  toolPen: 'Freehand',
  toolRect: 'Rectangle',
  toolCircle: 'Circle',
  toolLine: 'Line',
  toolWhiteout: 'Eraser',
  toolNote: 'Note',
  notePrompt: 'Enter sticky note text:',
  strokeSize: 'Stroke',
  clearDrawings: 'Clear Drawings',
  drawHint: 'Drag directly on any PDF page to draw freehand, lines, or shapes.',

  organizePagesTitle: 'Organize & Delete Pages',
  moveUp: 'Move Up',
  moveDown: 'Move Down',
  rotate90: 'Rotate 90°',
  insertBlankPage: 'Add Blank Page',
  mergePdf: 'Merge PDF',
  deletePage: 'Delete Page',
  deletePageShort: 'Delete Page',
  cannotDeleteLastPage: 'Cannot delete the only remaining page',
};

const ku: TranslationStrings = {
  appName: 'R-PDFReader',
  versionLabel: 'وەشانی 0.1.0',
  navPdfFiles: 'فایلەکانی PDF',
  navCombine: 'تێکەڵکردنی PDF',
  navScan: 'سکانکردن',
  navSettings: 'ڕێکخستنەکان',
  openPdf: 'کردنەوەی PDF',
  recentOpenedPdfs: 'دوایین فایلە PDFە کراوەکان',
  searchFilesPlaceholder: 'گەڕان لە فایلە PDFەکاندا...',
  noRecentPdfsTitle: 'هیچ فایلێکی PDFی نوێ نییە',
  noRecentPdfsDesc: 'پەنجە بنێ بە کردنەوەی PDF لە سەرەوە بۆ خوێندنەوە، دەستکاریکردنی دەق، کێشان، یان واژۆکردنی بەبێ ئینتەرنێت.',
  loadSamplePdf: 'کردنەوەی نموونەی PDF',
  pageLabel: 'لاپەڕە',
  pagesLabel: 'لاپەڕە',
  signedBadge: 'واژۆکراو',
  deleteFile: 'سڕینەوەی فایل',
  renameFile: 'گۆڕینی ناو',
  installApp: 'دامەزراندنی ئەپ',
  installIosTitle: 'دامەزراندنی R-PDFReader',
  installIosStep1: 'پەنجە بنێ بە دوگمەی Share لە وێبگەڕەکەت.',
  installIosStep2: 'Add to Home Screen هەڵبژێرە بۆ بەکارهێنانی بێ ئینتەرنێت.',
  close: 'داخستن',

  combineTitle: 'تێکەڵکردنی فایلە PDFەکان',
  combineSubtitle: 'دوو یان زیاتر لە فایلە PDFەکان هەڵبژێرە و بە ڕیزبەندی تێکەڵیان بکە بۆ یەک PDF.',
  addFromDevice: 'زیادکردنی PDF لە ئامێر',
  addFromLibrary: 'زیادکردن لە دوایین فایلەکان',
  selectedForCombine: 'فایلە هەڵبژێردراوەکان',
  combinedFileName: 'فایلی_تێکەڵکراو',
  combineAction: 'تێکەڵکردنی PDFەکان',
  needTwoFiles: 'تکایە لانیکەم ٢ فایلی PDF هەڵبژێرە.',
  noLibraryFilesToCombine: 'هیچ فایلی پاشەکەوتکراو نییە.',
  combineMoveUp: 'بۆ سەرەوە',
  combineMoveDown: 'بۆ خوارەوە',
  combineRemove: 'لابردن',

  settingsTitle: 'ڕێکخستنەکان',
  appearanceSection: 'ڕووکار',
  darkMode: 'دۆخی تاریک',
  darkModeDesc: 'گۆڕین لە نێوان ڕووکاری ڕووناک و تاریک',
  colorTheme: 'ڕەنگی ڕووکار',
  colorThemeDesc: 'ڕەنگی سەرەکی بۆ دوگمە و ئامرازەکان هەڵبژێرە',
  languageSection: 'زمان',
  languageLabel: 'زمانی ئەپ',
  languageEnglish: 'ئینگلیزی (English)',
  languageKurdish: 'کوردی',
  securitySection: 'پاراستنی واژۆ',
  requirePinToSign: 'داواکردنی کۆدی نهێنی بۆ واژۆ',
  requirePinDesc: 'پاراستنی واژۆ پاشەکەوتکراوەکان بە کۆدی ٤ ژمارەیی',
  setPin: 'دانانی کۆدی ٤ ژمارەیی',
  changePin: 'گۆڕینی کۆدی نهێنی',
  enterPinPrompt: 'کۆدێکی ٤ ژمارەیی بنووسە',
  pinMismatch: 'کۆدەکە دەبێت ٤ ژمارە بێت',
  pinSaved: 'کۆدی واژۆکردن بە سەرکەوتوویی پاشەکەوتکرا',
  storageSection: 'بیرگەی ناوخۆیی',
  clearSavedSignatures: 'سڕینەوەی واژۆ پاشەکەوتکراوەکان',
  restoreSampleDoc: 'زیادکردنی نموونەی PDF',
  themeIndigo: 'نیلی',
  themeEmerald: 'زومڕوتی',
  themeCrimson: 'سوور',
  themeAmber: 'زەردی گەرم',
  themePlum: 'مۆر',

  scanTitle: 'سکانەری بەڵگەنامە',
  cameraUnavailableTitle: 'کامێرا بەردەست نییە',
  cameraUnavailableDesc: 'ڕێگە بە کامێرا بدە یان وێنەی بەڵگەنامە لە ئامێرەکەتەوە بهێنە بۆ گۆڕینی بۆ PDF.',
  capturePage: 'وێنەگرتنی لاپەڕە',
  importPhoto: 'هێنانی وێنە',
  useSampleScan: 'نموونەی سکان',
  scannedPagesCount: 'لاپەڕە سکانکراوەکان',
  filterOriginal: 'ڕەسەن',
  filterDocumentBw: 'ڕەش و سپی ڕوون',
  filterMagicColor: 'باشترکراو',
  filterGrayscale: 'خۆڵەمێشی',
  rotatePage: 'سوڕاندن',
  removePage: 'لابردن',
  saveAsPdf: 'پاشەکەوتکردن وەک PDF',
  scanDocumentName: 'بەڵگەنامەی_سکانکراو',
  clearAllScans: 'سڕینەوەی هەمووی',

  back: 'گەڕانەوە',
  save: 'پاشەکەوتکردن',
  saveAs: 'پاشەکەوت وەک',
  saveAsTitle: 'پاشەکەوتکردنی PDF وەک',
  newFileName: 'ناوی فایلی نوێ',
  saveToLibraryCopy: 'پاشەکەوتکردن وەک کۆپیەکی نوێ لە دوایین فایلەکان',
  downloadToDevice: 'داگرتنی فایلی PDF بۆ ئامێر',
  saveAsConfirm: 'پاشەکەوتکردنی کۆپی',
  savedAsNotice: 'کۆپیەکی نوێی PDF پاشەکەوتکرا',
  exportPdf: 'داگرتنی PDF',
  sharePdf: 'هاوبەشکردن',
  savedNotice: 'لە بیرگەی ناوخۆیی پاشەکەوتکرا بە مۆری SHA-256',
  undo: 'گەڕانەوە',
  redo: 'پێشەوە',
  searchInPdf: 'گەڕان',
  searchPlaceholder: 'گەڕان بۆ دەق لە ناو PDF...',
  noMatches: 'هیچ نەدۆزرایەوە',
  matchesFound: 'ئەنجام',
  nightPaper: 'کاغەزی شەو',
  zoomIn: 'گەورەکردن',
  zoomOut: 'بچووککردنەوە',
  fitWidth: 'گونجاندن',
  modeRead: 'خوێندنەوە',
  modeEditText: 'دەستکاری دەق',
  modeDraw: 'کێشان',
  modeSign: 'واژۆکردن',
  modeAnnotate: 'تێبینی',
  modePages: 'لاپەڕەکان',

  editTextHint: 'پەنجە بنێ بە هەر دەقێکی دیاریکراودا بۆ دەستکاریکردنی یان دەقی نوێ زیاد بکە.',
  addNewText: 'زیادکردنی دەق',
  editTextElement: 'دەستکاریکردنی دەق',
  textContent: 'ناوەڕۆکی دەق',
  fontSize: 'قەبارە',
  textColor: 'ڕەنگ',
  bold: 'تۆخ',
  italic: 'لار',
  applyEdit: 'جێبەجێکردن',
  resetEdit: 'گەڕاندنەوە',
  deleteTextBlock: 'سڕینەوە',
  editableBlocksCount: 'دەقی دەستکاریکراو',

  signDocumentTitle: 'واژۆی دیجیتاڵی پارێزراو',
  drawSignature: 'کێشان',
  typeSignature: 'نووسین',
  savedSignatures: 'پاشەکەوتکراو',
  signerName: 'ناوی تەواوی واژۆکار',
  signerNamePlaceholder: 'نموونە: ئازاد محەمەد',
  inkColor: 'ڕەنگی مەرەکەب',
  clearCanvas: 'سڕینەوە',
  includeSecuritySeal: 'دانانی مۆری دڵنیایی SHA-256 و کات',
  saveSignatureForReuse: 'پاشەکەوتکردنی واژۆ بۆ جاری داهاتوو',
  placeSignature: 'دانانی واژۆ لەسەر لاپەڕە',
  tapPageToPlaceSignature: 'پەنجە بنێ بە هەر شوێنێکی لاپەڕەکەدا بۆ دانانی واژۆ',
  securityPinRequired: 'کۆدی واژۆ بنووسە بۆ کردنەوە',
  unlockAndSign: 'کردنەوە',
  wrongPin: 'کۆدی ٤ ژمارەیی هەڵەیە',
  signatureAppliedNotice: 'واژۆ بە مۆری دڵنیایی ناوخۆییەوە دانرا',
  documentHashLabel: 'پەنجەمۆری SHA-256',

  toolHighlight: 'دیاریکردن',
  toolPen: 'قەڵەمی ئازاد',
  toolRect: 'چوارگۆشە',
  toolCircle: 'بازنە',
  toolLine: 'هێڵ',
  toolWhiteout: 'سڕینەوە',
  toolNote: 'تێبینی',
  notePrompt: 'دەقی تێبینی بنووسە:',
  strokeSize: 'ئەستووری',
  clearDrawings: 'سڕینەوەی کێشانەکان',
  drawHint: 'پەنجە بهێنە بەسەر لاپەڕەکەدا بۆ کێشانی ئازاد، هێڵ، یان شێوەکان.',

  organizePagesTitle: 'ڕێکخستن و سڕینەوەی لاپەڕەکان',
  moveUp: 'بۆ سەرەوە',
  moveDown: 'بۆ خوارەوە',
  rotate90: 'سوڕاندن ٩٠°',
  insertBlankPage: 'لاپەڕەی بەتاڵ',
  mergePdf: 'تێکەڵکردنی PDF',
  deletePage: 'سڕینەوەی لاپەڕە',
  deletePageShort: 'سڕینەوەی لاپەڕە',
  cannotDeleteLastPage: 'ناتوانرێت تاکە لاپەڕەی ماوە بسڕدرێتەوە',
};

export function getTranslations(lang: LanguageCode): TranslationStrings {
  return lang === 'ku' ? ku : en;
}

export function isRtlLanguage(lang: LanguageCode): boolean {
  return lang === 'ku';
}
