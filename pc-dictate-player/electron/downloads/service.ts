import fs from "node:fs";
import path from "node:path";
import { decryptPcdBuffer, decryptedFilenameFromPcd } from "../encryption/pcd.js";
import {
  deleteRemotePcdFile,
  downloadRemotePcdFile,
  listRemotePcdFiles,
  type FtpCredentials,
} from "../ftp/client.js";
import { loadSettings, type PlayerSettings } from "../settings.js";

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

function ftpCredentials(settings: PlayerSettings): FtpCredentials {
  return {
    server: settings.ftpServer,
    login: settings.ftpLogin,
    password: settings.ftpPassword,
  };
}

function ensureSaveDirectory(directory: string): void {
  fs.mkdirSync(directory, { recursive: true });
}

async function processRemoteFile(
  settings: PlayerSettings,
  credentials: FtpCredentials,
  remoteName: string,
): Promise<
  | { kind: "added"; file: DownloadedFileResult }
  | { kind: "no-key" }
  | { kind: "error"; message: string }
> {
  try {
    const pcdData = await downloadRemotePcdFile(credentials, remoteName);
    const decrypted = decryptPcdBuffer(pcdData, settings.decryptionKeys);
    if (!decrypted) {
      return { kind: "no-key" };
    }

    const localName = decryptedFilenameFromPcd(remoteName);
    ensureSaveDirectory(settings.defaultDirectory);
    const filePath = path.join(settings.defaultDirectory, localName);
    fs.writeFileSync(filePath, decrypted.mp3);
    await deleteRemotePcdFile(credentials, remoteName);

    return {
      kind: "added",
      file: { remoteName, localName, filePath },
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Download failed";
    return { kind: "error", message: `${remoteName}: ${message}` };
  }
}

export async function downloadSingleFile(): Promise<DownloadBatchResult> {
  const settings = loadSettings();
  const result: DownloadBatchResult = { added: [], noMatchingKeyFiles: [], errors: [] };

  if (!settings.ftpServer.trim() || !settings.ftpLogin.trim()) {
    result.errors.push("Configure FTP Server Login in Setup before downloading.");
    return result;
  }

  const credentials = ftpCredentials(settings);
  const remoteFiles = await listRemotePcdFiles(credentials);
  if (remoteFiles.length === 0) {
    result.errors.push("No .pcd files found on FTP server.");
    return result;
  }

  const processed = await processRemoteFile(settings, credentials, remoteFiles[0]!);
  if (processed.kind === "added") {
    result.added.push(processed.file);
  } else if (processed.kind === "no-key") {
    result.noMatchingKeyFiles.push(remoteFiles[0]!);
  } else {
    result.errors.push(processed.message);
  }

  return result;
}

export async function downloadAllFiles(): Promise<DownloadBatchResult> {
  const settings = loadSettings();
  const result: DownloadBatchResult = { added: [], noMatchingKeyFiles: [], errors: [] };

  if (!settings.ftpServer.trim() || !settings.ftpLogin.trim()) {
    result.errors.push("Configure FTP Server Login in Setup before downloading.");
    return result;
  }

  const credentials = ftpCredentials(settings);
  const remoteFiles = await listRemotePcdFiles(credentials);

  for (const remoteName of remoteFiles) {
    const processed = await processRemoteFile(settings, credentials, remoteName);
    if (processed.kind === "added") {
      result.added.push(processed.file);
    } else if (processed.kind === "no-key") {
      result.noMatchingKeyFiles.push(remoteName);
    } else {
      result.errors.push(processed.message);
    }
  }

  if (remoteFiles.length === 0) {
    result.errors.push("No .pcd files found on FTP server.");
  }

  return result;
}

export async function runAutoDownload(): Promise<DownloadBatchResult> {
  const settings = loadSettings();
  if (!settings.autoDownloadEnabled) {
    return { added: [], noMatchingKeyFiles: [], errors: [] };
  }

  return settings.autoDownloadMode === "all" ? downloadAllFiles() : downloadSingleFile();
}

export { testFtpConnection } from "../ftp/client.js";
