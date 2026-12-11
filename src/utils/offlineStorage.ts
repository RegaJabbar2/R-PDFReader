import type {AppSettings, SavedSignature, StoredPdfFile} from '../types/pdf';

const DB_NAME = 'kagaz_pdf_offline_db';
const DB_VERSION = 1;
const STORE_PDFS = 'pdfs';
const STORE_SIGNATURES = 'signatures';
const SETTINGS_KEY = 'kagaz_pdf_settings_v1';

export const DEFAULT_SETTINGS: AppSettings = {
  darkMode: false,
  colorTheme: 'indigo',
  language: 'en',
  requirePinToSign: false,
  signingPinHash: null,
};

export function loadSettings(): AppSettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      darkMode: Boolean(parsed.darkMode),
      colorTheme:
        parsed.colorTheme &&
        ['indigo', 'emerald', 'crimson', 'amber', 'plum'].includes(parsed.colorTheme)
          ? parsed.colorTheme
          : 'indigo',
      language: parsed.language === 'ku' ? 'ku' : 'en',
      requirePinToSign: Boolean(parsed.requirePinToSign),
      signingPinHash: typeof parsed.signingPinHash === 'string' ? parsed.signingPinHash : null,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_PDFS)) {
        db.createObjectStore(STORE_PDFS, {keyPath: 'id'});
      }
      if (!db.objectStoreNames.contains(STORE_SIGNATURES)) {
        db.createObjectStore(STORE_SIGNATURES, {keyPath: 'id'});
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function listStoredPdfs(): Promise<StoredPdfFile[]> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PDFS, 'readonly');
    const store = tx.objectStore(STORE_PDFS);
    const req = store.getAll();
    req.onsuccess = () => {
      const items = (req.result as StoredPdfFile[]).sort(
        (a, b) => b.lastOpenedAt - a.lastOpenedAt,
      );
      resolve(items);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function getStoredPdf(id: string): Promise<StoredPdfFile | undefined> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PDFS, 'readonly');
    const req = tx.objectStore(STORE_PDFS).get(id);
    req.onsuccess = () => resolve(req.result as StoredPdfFile | undefined);
    req.onerror = () => reject(req.error);
  });
}

export async function saveStoredPdf(file: StoredPdfFile): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PDFS, 'readwrite');
    tx.objectStore(STORE_PDFS).put(file);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteStoredPdf(id: string): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PDFS, 'readwrite');
    tx.objectStore(STORE_PDFS).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function listSavedSignatures(): Promise<SavedSignature[]> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SIGNATURES, 'readonly');
    const req = tx.objectStore(STORE_SIGNATURES).getAll();
    req.onsuccess = () => {
      const items = (req.result as SavedSignature[]).sort(
        (a, b) => b.createdAt - a.createdAt,
      );
      resolve(items);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function saveSignatureItem(sig: SavedSignature): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SIGNATURES, 'readwrite');
    tx.objectStore(STORE_SIGNATURES).put(sig);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function clearAllSignatures(): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SIGNATURES, 'readwrite');
    tx.objectStore(STORE_SIGNATURES).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
