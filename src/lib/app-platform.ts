import {
  getApi,
  isElectron,
  type AppSettings,
} from "./electron-api";
import {
  loadBrowserSettings,
  PEDABLE_INSTALLER_URL,
  updateBrowserSettings,
} from "./browser-settings";
import { deleteRecordingFromDisk } from "./audio/platform";

export type { AppSettings, FootPedalBindings } from "./electron-api";

export function isDesktopApp(): boolean {
  return isElectron();
}

export function isBrowserApp(): boolean {
  return !isElectron();
}

export async function loadAppSettings(): Promise<AppSettings> {
  if (isDesktopApp()) {
    return getApi()!.getSettings();
  }
  return loadBrowserSettings();
}

export async function persistAppSettings(partial: Partial<AppSettings>): Promise<void> {
  if (isDesktopApp()) {
    await getApi()?.saveSettings(partial);
    return;
  }
  updateBrowserSettings(partial);
}

export async function uploadRecordingFile(filePath: string): Promise<{ message: string }> {
  if (!isDesktopApp()) {
    throw new Error("FTP upload requires the PC Dictate desktop app.");
  }

  const result = await getApi()!.uploadFile(filePath);
  return { message: result.message };
}

export async function testFtpConnection(credentials: {
  server: string;
  login: string;
  password: string;
}): Promise<void> {
  if (!isDesktopApp()) {
    throw new Error("FTP testing requires the PC Dictate desktop app.");
  }

  await getApi()!.testFtp(credentials);
}

export async function deleteRecordingFile(filePath: string): Promise<void> {
  if (isDesktopApp()) {
    await getApi()!.deleteRecording(filePath);
    return;
  }

  await deleteRecordingFromDisk(filePath);
}

export function getPedableInstallerUrl(): string {
  return PEDABLE_INSTALLER_URL;
}

export function openPedableInstaller(): void {
  if (isDesktopApp()) {
    void getApi()?.openPedableInstaller();
    return;
  }

  window.open(PEDABLE_INSTALLER_URL, "_blank", "noopener,noreferrer");
}

export function minimizeWindow(): void {
  getApi()?.windowMinimize();
}

export function maximizeWindow(): void {
  getApi()?.windowMaximize();
}

export function closeWindow(): void {
  getApi()?.windowClose();
}
