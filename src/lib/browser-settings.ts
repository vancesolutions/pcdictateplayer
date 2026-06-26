import type { AppSettings, FootPedalBindings } from "./electron-api";

export const DEFAULT_ENCRYPTION_KEY = "PCDictateDefault";
export const PEDABLE_INSTALLER_URL = "https://www.nch.com.au/footpedal/pedablesetup.exe";

const STORAGE_KEY = "pc-dictate-settings";

function defaultFootPedal(): FootPedalBindings {
  return {
    recordKey: "F5",
    pauseRecordKey: "F6",
    stopRecordKey: "F7",
    playFromBeginningKey: "F8",
    pausePlaybackKey: "F9",
    goToEndKey: "F10",
  };
}

export function defaultBrowserSettings(): AppSettings {
  return {
    defaultDirectory: "",
    uploadDestination: null,
    ftpServer: "",
    ftpLogin: "",
    ftpPassword: "",
    encryptionKey: DEFAULT_ENCRYPTION_KEY,
    workTypes: [],
    filenamePrefix: "",
    footPedal: defaultFootPedal(),
  };
}

function normalizeEncryptionKey(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";
  return /^[a-zA-Z0-9]+$/.test(trimmed) ? trimmed : "";
}

function resolveEncryptionKey(raw: Record<string, unknown>): string {
  if (!("encryptionKey" in raw)) return DEFAULT_ENCRYPTION_KEY;
  if (raw.encryptionKey === "") return "";
  const normalized = normalizeEncryptionKey(raw.encryptionKey);
  return normalized || DEFAULT_ENCRYPTION_KEY;
}

function normalizeFootPedal(raw: unknown): FootPedalBindings {
  const defaults = defaultFootPedal();
  if (!raw || typeof raw !== "object") return defaults;
  const value = raw as Partial<FootPedalBindings>;
  return {
    recordKey: value.recordKey?.trim() || defaults.recordKey,
    pauseRecordKey: value.pauseRecordKey?.trim() || defaults.pauseRecordKey,
    stopRecordKey: value.stopRecordKey?.trim() || defaults.stopRecordKey,
    playFromBeginningKey: value.playFromBeginningKey?.trim() || defaults.playFromBeginningKey,
    pausePlaybackKey: value.pausePlaybackKey?.trim() || defaults.pausePlaybackKey,
    goToEndKey: value.goToEndKey?.trim() || defaults.goToEndKey,
  };
}

function normalizeSettings(raw: Record<string, unknown>): AppSettings {
  const defaults = defaultBrowserSettings();
  const uploadDestination = raw.uploadDestination === "ftp" ? "ftp" : null;

  return {
    ...defaults,
    ...raw,
    uploadDestination,
    encryptionKey: resolveEncryptionKey(raw),
    footPedal: normalizeFootPedal(raw.footPedal),
  } as AppSettings;
}

export function loadBrowserSettings(): AppSettings {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Record<string, unknown> | null;
    if (!raw) {
      const settings = defaultBrowserSettings();
      saveBrowserSettings(settings);
      return settings;
    }
    return normalizeSettings(raw);
  } catch {
    const settings = defaultBrowserSettings();
    saveBrowserSettings(settings);
    return settings;
  }
}

export function saveBrowserSettings(settings: AppSettings): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(settings, null, 2));
}

export function updateBrowserSettings(partial: Partial<AppSettings>): AppSettings {
  const next = normalizeSettings({ ...loadBrowserSettings(), ...partial });
  saveBrowserSettings(next);
  return next;
}
