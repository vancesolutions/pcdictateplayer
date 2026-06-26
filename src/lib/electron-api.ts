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
  uploadDestination: "ftp" | null;
  ftpServer: string;
  ftpLogin: string;
  ftpPassword: string;
  encryptionKey: string;
  workTypes: string[];
  filenamePrefix: string;
  footPedal: FootPedalBindings;
}

export interface PcDictateApi {
  isElectron: true;
  getSettings: () => Promise<AppSettings>;
  saveSettings: (partial: Partial<AppSettings>) => Promise<AppSettings>;
  pickDirectory: () => Promise<string | null>;
  saveRecording: (payload: {
    directory: string;
    filename: string;
    pcm: ArrayBuffer;
    sampleRate: number;
  }) => Promise<{ filePath: string; mp3: ArrayBuffer }>;
  testFtp: (credentials: { server: string; login: string; password: string }) => Promise<boolean>;
  uploadFile: (filePath: string) => Promise<{ message: string; settings: AppSettings }>;
  deleteRecording: (filePath: string) => Promise<boolean>;
  getPedableInstallerUrl: () => Promise<string>;
  openPedableInstaller: () => Promise<boolean>;
  windowMinimize: () => void;
  windowMaximize: () => void;
  windowClose: () => void;
}

function hasElectronUserAgent(): boolean {
  return typeof navigator !== "undefined" && navigator.userAgent.includes("Electron");
}

export function isElectron(): boolean {
  if (typeof window === "undefined") return false;
  if (window.pcDictate?.isElectron === true) return true;
  return hasElectronUserAgent();
}

export function getApi(): PcDictateApi | null {
  return window.pcDictate ?? null;
}

export function requireApi(): PcDictateApi {
  const api = getApi();
  if (api) return api;

  if (hasElectronUserAgent()) {
    throw new Error(
      "PC Dictate desktop bridge failed to load. Close the app and run: npm start",
    );
  }

  throw new Error(
    "Saving recordings requires the PC Dictate desktop app. Run: npm start",
  );
}

declare global {
  interface Window {
    pcDictate?: PcDictateApi;
  }
}
