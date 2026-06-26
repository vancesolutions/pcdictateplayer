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

export interface DownloadedFileResult {
  remoteName: string;
  localName: string;
  filePath: string;
}

export interface DownloadBatchResult {
  added: DownloadedFileResult[];
  noMatchingKeyFiles: string[];
  errors: string[];
}

export interface PcDictatePlayerApi {
  isElectron: true;
  getSettings: () => Promise<PlayerSettings>;
  saveSettings: (partial: Partial<PlayerSettings>) => Promise<PlayerSettings>;
  pickDirectory: () => Promise<string | null>;
  pickMp3Files: () => Promise<LocalAudioFile[]>;
  testFtp: (credentials: { server: string; login: string; password: string }) => Promise<boolean>;
  listLocalFiles: () => Promise<LocalAudioFile[]>;
  readLocalFile: (filePath: string) => Promise<ArrayBuffer>;
  readExternalFile: (filePath: string) => Promise<ArrayBuffer>;
  downloadSingle: () => Promise<DownloadBatchResult>;
  downloadAll: () => Promise<DownloadBatchResult>;
  getPedableInstallerUrl: () => Promise<string>;
  openPedableInstaller: () => Promise<boolean>;
  onDownloadResult: (callback: (result: DownloadBatchResult) => void) => () => void;
  windowMinimize: () => void;
  windowMaximize: () => void;
  windowClose: () => void;
}

export function getApi(): PcDictatePlayerApi | null {
  return window.pcDictatePlayer ?? null;
}

export function requireApi(): PcDictatePlayerApi {
  const api = getApi();
  if (!api) {
    throw new Error("PC Dictate Player desktop bridge failed to load. Run: npm start");
  }
  return api;
}

declare global {
  interface Window {
    pcDictatePlayer?: PcDictatePlayerApi;
  }
}
