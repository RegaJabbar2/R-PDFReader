import type {AppSettings, SavedSignature, StoredPdfFile} from '../types/pdf';

const DB_NAME = 'kagaz_pdf_offline_db';
const DB_VERSION = 2;
const STORE_PDFS = 'pdfs';
const STORE_SIGNATURES = 'signatures';
const STORE_META = 'meta';
const SETTINGS_KEY = 'kagaz_pdf_settings_v1';
const SEEDED_LOCAL_KEY = 'r_pdfreader_sample_seeded_v1';
const DELETED_IDS_LOCAL_KEY = 'r_pdfreader_deleted_ids_v1';

export const DEFAULT_SETTINGS: AppSettings = {
  darkMode: false,
  colorTheme: 'indigo',
  language: 'en',
  requirePinToSign: false,
  signingPinHash: null,
  defaultSignerName: '',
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
      defaultSignerName:
        typeof parsed.defaultSignerName === 'string' ? parsed.defaultSignerName : '',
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

function readDeletedIdsLocal(): Set<string> {
  try {
    const raw = window.localStorage.getItem(DELETED_IDS_LOCAL_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((v) => typeof v === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

function writeDeletedIdsLocal(ids: Set<string>): void {
  try {
    window.localStorage.setItem(DELETED_IDS_LOCAL_KEY, JSON.stringify(Array.from(ids).slice(-200)));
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
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, {keyPath: 'key'});
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function wasInitialSampleSeeded(): Promise<boolean> {
  if (window.localStorage.getItem(SEEDED_LOCAL_KEY) === '1') return true;
  const db = await openDatabase();
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_META, 'readonly');
      const req = tx.objectStore(STORE_META).get('initialSampleSeeded');
      req.onsuccess = () => {
        const val = Boolean((req.result as {key: string; value?: boolean} | undefined)?.value);
        if (val) {
          try {
            window.localStorage.setItem(SEEDED_LOCAL_KEY, '1');
          } catch {
            // ignore
          }
        }
        resolve(val);
      };
      req.onerror = () => resolve(false);
      tx.oncomplete = () => db.close();
      tx.onerror = () => db.close();
    } catch {
      db.close();
      resolve(false);
    }
  });
}

export async function markInitialSampleSeeded(): Promise<void> {
  try {
    window.localStorage.setItem(SEEDED_LOCAL_KEY, '1');
  } catch {
    // ignore
  }
  const db = await openDatabase();
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_META, 'readwrite');
      tx.objectStore(STORE_META).put({key: 'initialSampleSeeded', value: true});
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function listStoredPdfs(): Promise<StoredPdfFile[]> {
  const db = await openDatabase();
  const deletedSet = readDeletedIdsLocal();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PDFS, 'readwrite');
    const store = tx.objectStore(STORE_PDFS);
    const req = store.getAll();
    req.onsuccess = () => {
      const all = req.result as StoredPdfFile[];
      const kept: StoredPdfFile[] = [];
      for (const item of all) {
        if (deletedSet.has(item.id)) {
          store.delete(item.id);
        } else {
          kept.push(item);
        }
      }
      kept.sort((a, b) => b.lastOpenedAt - a.lastOpenedAt);
      resolve(kept);
    };
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
    tx.onerror = () => db.close();
  });
}

export async function getStoredPdf(id: string): Promise<StoredPdfFile | undefined> {
  if (readDeletedIdsLocal().has(id)) return undefined;
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PDFS, 'readonly');
    const req = tx.objectStore(STORE_PDFS).get(id);
    req.onsuccess = () => resolve(req.result as StoredPdfFile | undefined);
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
    tx.onerror = () => db.close();
  });
}

export async function saveStoredPdf(file: StoredPdfFile): Promise<void> {
  const deletedSet = readDeletedIdsLocal();
  if (deletedSet.has(file.id)) {
    deletedSet.delete(file.id);
    writeDeletedIdsLocal(deletedSet);
  }
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PDFS, 'readwrite');
    tx.objectStore(STORE_PDFS).put(file);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function deleteStoredPdf(id: string): Promise<void> {
  const deletedSet = readDeletedIdsLocal();
  deletedSet.add(id);
  writeDeletedIdsLocal(deletedSet);

  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PDFS, 'readwrite');
    const store = tx.objectStore(STORE_PDFS);
    store.delete(id);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function deleteStoredPdfs(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const deletedSet = readDeletedIdsLocal();
  for (const id of ids) deletedSet.add(id);
  writeDeletedIdsLocal(deletedSet);

  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PDFS, 'readwrite');
    const store = tx.objectStore(STORE_PDFS);
    for (const id of ids) {
      store.delete(id);
    }
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function clearAllStoredPdfs(): Promise<void> {
  await markInitialSampleSeeded();
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PDFS, 'readwrite');
    const store = tx.objectStore(STORE_PDFS);
    const keyReq = store.getAllKeys();
    keyReq.onsuccess = () => {
      const deletedSet = readDeletedIdsLocal();
      for (const k of keyReq.result) {
        if (typeof k === 'string') deletedSet.add(k);
      }
      writeDeletedIdsLocal(deletedSet);
      store.clear();
    };
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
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
    tx.oncomplete = () => db.close();
    tx.onerror = () => db.close();
  });
}

export async function saveSignatureItem(sig: SavedSignature): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SIGNATURES, 'readwrite');
    tx.objectStore(STORE_SIGNATURES).put(sig);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function deleteSavedSignature(id: string): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SIGNATURES, 'readwrite');
    tx.objectStore(STORE_SIGNATURES).delete(id);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function clearAllSignatures(): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SIGNATURES, 'readwrite');
    tx.objectStore(STORE_SIGNATURES).clear();
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

