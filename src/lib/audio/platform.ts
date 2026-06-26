import {
  formatFileSize,
  loadDirectoryHandle,
  pickSaveDirectory,
  saveRecordingFile,
  supportsFileSystemAccess,
} from "./storage";
import { buildRecordingFilename } from "./format";
import { encodePcmToMp3Buffer } from "./mp3";
import { requireApi, isElectron } from "../electron-api";
import { updateBrowserSettings } from "../browser-settings";

export {
  formatFileSize,
  loadDirectoryHandle,
  pickSaveDirectory,
  saveRecordingFile,
  supportsFileSystemAccess,
};

export interface SaveRecordingResult {
  mode: "saved" | "downloaded";
  filePath: string;
  mp3: ArrayBuffer;
}

function downloadMp3(filename: string, mp3: ArrayBuffer): void {
  const blob = new Blob([mp3], { type: "audio/mpeg" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export async function saveRecordingToDisk(
  directory: string,
  prefix: string,
  workType: string,
  duration: number,
  pcm: Float32Array,
  sampleRate: number,
): Promise<SaveRecordingResult> {
  const filename = buildRecordingFilename(prefix, workType, duration);

  if (isElectron()) {
    if (!directory.trim()) {
      throw new Error("Set a default directory in Setup before recording.");
    }

    const result = await requireApi().saveRecording({
      directory,
      filename,
      pcm: pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.byteLength),
      sampleRate,
    });

    return {
      mode: "saved",
      filePath: result.filePath,
      mp3: result.mp3,
    };
  }

  const mp3 = encodePcmToMp3Buffer(pcm, sampleRate);

  if (supportsFileSystemAccess()) {
    const handle = await loadDirectoryHandle();
    if (!handle) {
      throw new Error(
        "Choose a save folder in Setup → Default Directory before recording.",
      );
    }

    await saveRecordingFile(handle, filename, new Blob([mp3], { type: "audio/mpeg" }));
    const filePath = `${handle.name}/${filename}`;
    updateBrowserSettings({ defaultDirectory: handle.name });

    return {
      mode: "saved",
      filePath,
      mp3,
    };
  }

  downloadMp3(filename, mp3);
  return {
    mode: "downloaded",
    filePath: filename,
    mp3,
  };
}

export async function browseSaveDirectory(currentPath: string): Promise<string | null> {
  if (isElectron()) {
    return requireApi().pickDirectory();
  }

  if (!supportsFileSystemAccess()) {
    throw new Error(
      "Folder selection requires Chrome or Edge. Your browser will download recordings instead.",
    );
  }

  const handle = await pickSaveDirectory();
  if (!handle) return null;

  updateBrowserSettings({ defaultDirectory: handle.name });
  return handle.name ?? currentPath;
}

export async function deleteRecordingFromDisk(filePath: string): Promise<void> {
  if (isElectron()) {
    await requireApi().deleteRecording(filePath);
    return;
  }

  if (!supportsFileSystemAccess()) {
    throw new Error("Downloaded recordings cannot be deleted from disk in this browser.");
  }

  const filename = filePath.split(/[/\\]/).pop();
  if (!filename) {
    throw new Error("Cannot delete — file path unavailable.");
  }

  const handle = await loadDirectoryHandle();
  if (!handle) {
    throw new Error("Cannot delete — re-select your save folder in Setup.");
  }

  await handle.removeEntry(filename);
}
