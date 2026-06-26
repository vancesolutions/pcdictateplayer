import fs from "node:fs";
import type { AppSettings } from "../settings.js";
import { createEncryptedPcdFile } from "../encryption/pcd.js";
import { uploadViaFtp } from "./ftp.js";

export async function uploadRecording(
  settings: AppSettings,
  filePath: string,
): Promise<{ message: string; settingsPatch: Partial<AppSettings> }> {
  if (settings.uploadDestination !== "ftp") {
    return { message: "No upload destination configured", settingsPatch: {} };
  }

  if (!settings.ftpServer.trim() || !settings.ftpLogin.trim()) {
    return {
      message: "FTP upload skipped — enter FTP credentials in Setup → Upload Destination",
      settingsPatch: {},
    };
  }

  const encryptionKey = settings.encryptionKey.trim();
  let uploadPath = filePath;
  let tempPcdPath: string | null = null;

  if (encryptionKey) {
    tempPcdPath = createEncryptedPcdFile(filePath, encryptionKey);
    uploadPath = tempPcdPath;
  }

  try {
    const remotePath = await uploadViaFtp(
      {
        server: settings.ftpServer,
        login: settings.ftpLogin,
        password: settings.ftpPassword,
      },
      uploadPath,
    );

    const suffix = encryptionKey ? " (encrypted .pcd)" : "";
    return { message: `Uploaded via FTP${suffix} (${remotePath})`, settingsPatch: {} };
  } finally {
    if (tempPcdPath) {
      try {
        fs.unlinkSync(tempPcdPath);
      } catch {
        // Best-effort cleanup of temporary encrypted upload file.
      }
    }
  }
}

export { testFtpConnection } from "./ftp.js";
