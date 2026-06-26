import { app } from "electron";
import fs from "node:fs";
import path from "node:path";

export type AutoDownloadInterval = 5 | 15 | 30;
export type AutoDownloadMode = "single" | "all";

export interface FootPedalBindings {
  playKey: string;
  pauseKey: string;
  rewindKey: string;
  fastForwardKey: string;
}

export interface PlayerSettings {
  defaultDirectory: string;
  ftpServer: string;
  ftpLogin: string;
  ftpPassword: string;
  decryptionKeys: string[];
  autoDownloadEnabled: boolean;
  autoDownloadIntervalMinutes: AutoDownloadInterval;
  autoDownloadMode: AutoDownloadMode;
  footPedal: FootPedalBindings;
}

export interface LocalAudioFile {
  name: string;
  filePath: string;
  modifiedAt: string;
}

const PEDABLE_INSTALLER_URL = "https://www.nch.com.au/footpedal/pedablesetup.exe";

export function getPedableInstallerUrl(): string {
  return PEDABLE_INSTALLER_URL;
}

function defaultSettings(): PlayerSettings {
  return {
    defaultDirectory: path.join(app.getPath("documents"), "PC Dictate Player"),
    ftpServer: "",
    ftpLogin: "",
    ftpPassword: "",
    decryptionKeys: ["PCDictateDefault"],
    autoDownloadEnabled: false,
    autoDownloadIntervalMinutes: 15,
    autoDownloadMode: "single",
    footPedal: {
      playKey: "F9",
      pauseKey: "F10",
      rewindKey: "F11",
      fastForwardKey: "F12",
    },
  };
}

function settingsPath(): string {
  return path.join(app.getPath("userData"), "settings.json");
}

function normalizeDecryptionKeys(raw: unknown): string[] {
  if (!Array.isArray(raw)) return defaultSettings().decryptionKeys;
  const keys = raw
    .filter((value): value is string => typeof value === "string")
    .map((value) => value.trim())
    .filter((value) => /^[a-zA-Z0-9]+$/.test(value));
  return keys.length > 0 ? keys : defaultSettings().decryptionKeys;
}

function normalizeInterval(raw: unknown): AutoDownloadInterval {
  return raw === 5 || raw === 30 ? raw : 15;
}

function normalizeMode(raw: unknown): AutoDownloadMode {
  return raw === "all" ? "all" : "single";
}

function normalizeFootPedal(raw: unknown): FootPedalBindings {
  const defaults = defaultSettings().footPedal;
  if (!raw || typeof raw !== "object") return defaults;
  const value = raw as Partial<FootPedalBindings>;
  return {
    playKey: value.playKey?.trim() || defaults.playKey,
    pauseKey: value.pauseKey?.trim() || defaults.pauseKey,
    rewindKey: value.rewindKey?.trim() || defaults.rewindKey,
    fastForwardKey: value.fastForwardKey?.trim() || defaults.fastForwardKey,
  };
}

function normalizeSettings(raw: Record<string, unknown>): PlayerSettings {
  const defaults = defaultSettings();
  return {
    ...defaults,
    ...raw,
    decryptionKeys: normalizeDecryptionKeys(raw.decryptionKeys),
    autoDownloadEnabled: raw.autoDownloadEnabled === true,
    autoDownloadIntervalMinutes: normalizeInterval(raw.autoDownloadIntervalMinutes),
    autoDownloadMode: normalizeMode(raw.autoDownloadMode),
    footPedal: normalizeFootPedal(raw.footPedal),
  } as PlayerSettings;
}

export function loadSettings(): PlayerSettings {
  try {
    const raw = JSON.parse(fs.readFileSync(settingsPath(), "utf8")) as Record<string, unknown>;
    return normalizeSettings(raw);
  } catch {
    const settings = defaultSettings();
    saveSettings(settings);
    return settings;
  }
}

export function saveSettings(settings: PlayerSettings): void {
  fs.mkdirSync(path.dirname(settingsPath()), { recursive: true });
  fs.writeFileSync(settingsPath(), JSON.stringify(settings, null, 2), "utf8");
}

export function updateSettings(partial: Partial<PlayerSettings>): PlayerSettings {
  const next = normalizeSettings({ ...loadSettings(), ...partial });
  saveSettings(next);
  return next;
}

export function listLocalAudioFiles(defaultDirectory: string): LocalAudioFile[] {
  if (!defaultDirectory.trim() || !fs.existsSync(defaultDirectory)) {
    return [];
  }

  return fs
    .readdirSync(defaultDirectory)
    .filter((name) => name.toLowerCase().endsWith(".mp3"))
    .map((name) => {
      const filePath = path.join(defaultDirectory, name);
      const stats = fs.statSync(filePath);
      return {
        name,
        filePath,
        modifiedAt: stats.mtime.toISOString(),
      };
    })
    .sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
}
