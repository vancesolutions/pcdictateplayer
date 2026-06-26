export function formatFileSize(bytes: number): string {
  if (bytes > 1_000_000) return `${(bytes / 1_000_000).toFixed(1)} MB`;
  return `${Math.round(bytes / 1000)} KB`;
}

export function supportsFileSystemAccess(): boolean {
  return typeof window !== "undefined" && "showDirectoryPicker" in window;
}

const DB_NAME = "pc-dictate";
const DB_VERSION = 1;
const STORE = "settings";
const DIR_HANDLE_KEY = "saveDirectory";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function idbGet<T>(key: string): Promise<T | undefined> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const req = tx.objectStore(STORE).get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  });
}

async function idbSet(key: string, value: unknown): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(value, key);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => reject(tx.error);
  });
}

export async function persistDirectoryHandle(
  handle: FileSystemDirectoryHandle,
): Promise<void> {
  await idbSet(DIR_HANDLE_KEY, handle);
}

export async function loadDirectoryHandle(): Promise<FileSystemDirectoryHandle | null> {
  if (!supportsFileSystemAccess()) return null;

  try {
    const handle = await idbGet<FileSystemDirectoryHandle>(DIR_HANDLE_KEY);
    if (!handle) return null;

    let permission = await handle.queryPermission({ mode: "readwrite" });
    if (permission !== "granted") {
      permission = await handle.requestPermission({ mode: "readwrite" });
    }
    return permission === "granted" ? handle : null;
  } catch {
    return null;
  }
}

export async function pickSaveDirectory(): Promise<FileSystemDirectoryHandle | null> {
  if (!supportsFileSystemAccess()) return null;

  try {
    const handle = await window.showDirectoryPicker({ mode: "readwrite" });
    await persistDirectoryHandle(handle);
    return handle;
  } catch {
    return null;
  }
}

export async function saveRecordingFile(
  directory: FileSystemDirectoryHandle,
  filename: string,
  blob: Blob,
): Promise<"saved"> {
  const permission = await directory.requestPermission({ mode: "readwrite" });
  if (permission !== "granted") {
    throw new Error("Write permission denied for the selected directory.");
  }

  const fileHandle = await directory.getFileHandle(filename, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(blob);
  await writable.close();
  return "saved";
}
