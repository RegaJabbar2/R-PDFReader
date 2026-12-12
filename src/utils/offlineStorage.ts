import type {AppSettings, SavedSignature, StoredPdfFile} from '../types/pdf';

const DB_NAME = 'kagaz_pdf_offline_db';
const DB_VERSION = 2;
const STORE_PDFS = 'pdfs';
const STORE_SIGNATURES = 'signatures';
const STORE_META = 'meta';
const SETTINGS_KEY = 'kagaz_pdf_settings_v1';
const SEEDED_LOCAL_KEY = 'r_pdfreader_sample_seeded_v1';
const DELETED_IDS_LOCAL_KEY = 'r_pdfreader_deleted_ids_v1';
const MAX_TOMBSTONES = 2000;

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
    return Array.isArray(parsed)
      ? new Set(parsed.filter((v): v is string => typeof v === 'string'))
      : new Set();
  } catch {
    return new Set();
  }
}

function writeDeletedIdsLocal(ids: Set<string>): void {
  try {
    window.localStorage.setItem(
      DELETED_IDS_LOCAL_KEY,
      JSON.stringify(Array.from(ids).slice(-MAX_TOMBSTONES)),
    );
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

async function readDeletedIdsCombined(db: IDBDatabase): Promise<Set<string>> {
  const combined = readDeletedIdsLocal();
  try {
    const tx = db.transaction(STORE_META, 'readonly');
    const metaIds = await new Promise<string[]>((resolve) => {
      const req = tx.objectStore(STORE_META).get('deletedPdfIds');
      req.onsuccess = () => {
        const val = (req.result as {key: string; value?: unknown} | undefined)?.value;
        resolve(Array.isArray(val) ? val.filter((v): v is string => typeof v === 'string') : []);
      };
      req.onerror = () => resolve([]);
    });
    for (const id of metaIds) combined.add(id);
  } catch {
    // Ignore meta read error
  }
  return combined;
}

function writeDeletedIdsMetaInTx(tx: IDBTransaction, ids: Set<string>): void {
  try {
    if (tx.objectStoreNames.contains(STORE_META)) {
      tx.objectStore(STORE_META).put({
        key: 'deletedPdfIds',
        value: Array.from(ids).slice(-MAX_TOMBSTONES),
      });
    }
  } catch {
    // Ignore
  }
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
  const deletedSet = await readDeletedIdsCombined(db);
  writeDeletedIdsLocal(deletedSet);

  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_PDFS, STORE_META], 'readwrite');
    const store = tx.objectStore(STORE_PDFS);
    writeDeletedIdsMetaInTx(tx, deletedSet);
    const req = store.getAll();
    let kept: StoredPdfFile[] = [];
    req.onsuccess = () => {
      const all = req.result as StoredPdfFile[];
      kept = [];
      for (const item of all) {
        if (deletedSet.has(item.id)) {
          store.delete(item.id);
        } else {
          kept.push(item);
        }
      }
      kept.sort((a, b) => b.lastOpenedAt - a.lastOpenedAt);
    };
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => {
      db.close();
      resolve(kept);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function getStoredPdf(id: string): Promise<StoredPdfFile | undefined> {
  if (readDeletedIdsLocal().has(id)) return undefined;
  const db = await openDatabase();
  const deletedSet = await readDeletedIdsCombined(db);
  if (deletedSet.has(id)) {
    db.close();
    return undefined;
  }
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PDFS, 'readonly');
    const req = tx.objectStore(STORE_PDFS).get(id);
    req.onsuccess = () => resolve(req.result as StoredPdfFile | undefined);
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
    tx.onerror = () => db.close();
  });
}

export async function saveStoredPdf(
  file: StoredPdfFile,
  options?: {isNew?: boolean},
): Promise<boolean> {
  const db = await openDatabase();
  const deletedSet = await readDeletedIdsCombined(db);

  // Critical guard: never let an in-flight update/touch resurrect a deleted PDF
  if (deletedSet.has(file.id) && !options?.isNew) {
    db.close();
    return false;
  }

  if (options?.isNew && deletedSet.has(file.id)) {
    deletedSet.delete(file.id);
    writeDeletedIdsLocal(deletedSet);
  }

  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_PDFS, STORE_META], 'readwrite');
    if (options?.isNew) {
      writeDeletedIdsMetaInTx(tx, deletedSet);
    }
    tx.objectStore(STORE_PDFS).put(file);
    tx.oncomplete = () => {
      db.close();
      resolve(true);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function deleteStoredPdf(id: string): Promise<void> {
  const db = await openDatabase();
  const deletedSet = await readDeletedIdsCombined(db);
  deletedSet.add(id);
  writeDeletedIdsLocal(deletedSet);

  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_PDFS, STORE_META], 'readwrite');
    tx.objectStore(STORE_META).put({key: 'initialSampleSeeded', value: true});
    writeDeletedIdsMetaInTx(tx, deletedSet);
    tx.objectStore(STORE_PDFS).delete(id);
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
  const db = await openDatabase();
  const deletedSet = await readDeletedIdsCombined(db);
  for (const id of ids) deletedSet.add(id);
  writeDeletedIdsLocal(deletedSet);

  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_PDFS, STORE_META], 'readwrite');
    tx.objectStore(STORE_META).put({key: 'initialSampleSeeded', value: true});
    writeDeletedIdsMetaInTx(tx, deletedSet);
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
  try {
    window.localStorage.setItem(SEEDED_LOCAL_KEY, '1');
  } catch {
    // ignore
  }
  const db = await openDatabase();
  const deletedSet = await readDeletedIdsCombined(db);
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_PDFS, STORE_META], 'readwrite');
    const store = tx.objectStore(STORE_PDFS);
    tx.objectStore(STORE_META).put({key: 'initialSampleSeeded', value: true});
    const keyReq = store.getAllKeys();
    keyReq.onsuccess = () => {
      for (const k of keyReq.result) {
        if (typeof k === 'string') deletedSet.add(k);
      }
      writeDeletedIdsLocal(deletedSet);
      writeDeletedIdsMetaInTx(tx, deletedSet);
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
