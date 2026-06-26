import { app } from "electron";
import fs from "node:fs";
import path from "node:path";

export type UploadDestination = "ftp" | null;

/** Default FTP encryption key for new installs and settings without an explicit key. */
export const DEFAULT_ENCRYPTION_KEY = "PCDictateDefault";

export const PEDABLE_INSTALLER_URL = "https://www.nch.com.au/footpedal/pedablesetup.exe";

export interface FootPedalBindings {
  recordKey: string;
  pauseRecordKey: string;
  stopRecordKey: string;
  playFromBeginningKey: string;
  pausePlaybackKey: string;
  goToEndKey: string;
}

export interface AppSettings {
  defaultDirectory: string;
  uploadDestination: UploadDestination;
  ftpServer: string;
  ftpLogin: string;
  ftpPassword: string;
  encryptionKey: string;
  workTypes: string[];
  filenamePrefix: string;
  footPedal: FootPedalBindings;
}

function defaultSettings(): AppSettings {
  return {
    defaultDirectory: path.join(app.getPath("documents"), "PC Dictate Recordings"),
    uploadDestination: null,
    ftpServer: "",
    ftpLogin: "",
    ftpPassword: "",
    encryptionKey: DEFAULT_ENCRYPTION_KEY,
    workTypes: [],
    filenamePrefix: "",
    footPedal: {
      recordKey: "F5",
      pauseRecordKey: "F6",
      stopRecordKey: "F7",
      playFromBeginningKey: "F8",
      pausePlaybackKey: "F9",
      goToEndKey: "F10",
    },
  };
}

function normalizeEncryptionKey(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";
  return /^[a-zA-Z0-9]+$/.test(trimmed) ? trimmed : "";
}

function resolveEncryptionKey(raw: Record<string, unknown>): string {
  if (!("encryptionKey" in raw)) {
    return DEFAULT_ENCRYPTION_KEY;
  }
  if (raw.encryptionKey === "") {
    return "";
  }
  const normalized = normalizeEncryptionKey(raw.encryptionKey);
  return normalized || DEFAULT_ENCRYPTION_KEY;
}

function normalizeFootPedal(raw: unknown): FootPedalBindings {
  const defaults = defaultSettings().footPedal;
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

function settingsPath(): string {
  return path.join(app.getPath("userData"), "settings.json");
}

function normalizeSettings(raw: Record<string, unknown>): AppSettings {
  const defaults = defaultSettings();
  const uploadDestination =
    raw.uploadDestination === "ftp" ? "ftp" : null;

  return {
    ...defaults,
    ...raw,
    uploadDestination,
    encryptionKey: resolveEncryptionKey(raw),
    footPedal: normalizeFootPedal(raw.footPedal),
  } as AppSettings;
}

export function loadSettings(): AppSettings {
  try {
    const raw = JSON.parse(fs.readFileSync(settingsPath(), "utf8")) as Record<string, unknown>;
    const settings = normalizeSettings(raw);
    if (!("encryptionKey" in raw)) {
      saveSettings(settings);
    }
    return settings;
  } catch {
    const settings = defaultSettings();
    saveSettings(settings);
    return settings;
  }
}

export function saveSettings(settings: AppSettings): void {
  fs.mkdirSync(path.dirname(settingsPath()), { recursive: true });
  fs.writeFileSync(settingsPath(), JSON.stringify(settings, null, 2), "utf8");
}

export function updateSettings(partial: Partial<AppSettings>): AppSettings {
  const current = loadSettings();
  const next = normalizeSettings({ ...current, ...partial });
  saveSettings(next);
  return next;
}
