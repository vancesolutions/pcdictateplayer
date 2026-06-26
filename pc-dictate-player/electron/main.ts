import { app, BrowserWindow, dialog, ipcMain, shell } from "electron";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  downloadAllFiles,
  downloadSingleFile,
  runAutoDownload,
  testFtpConnection,
} from "./downloads/service.js";
import {
  getPedableInstallerUrl,
  listLocalAudioFiles,
  loadSettings,
  updateSettings,
  type PlayerSettings,
} from "./settings.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const devServerUrl = process.env.VITE_DEV_SERVER_URL;

let mainWindow: BrowserWindow | null = null;
let autoDownloadTimer: ReturnType<typeof setInterval> | null = null;

function notifyDownloadResult(result: Awaited<ReturnType<typeof downloadSingleFile>>): void {
  mainWindow?.webContents.send("download:result", result);
}

function restartAutoDownloadTimer(): void {
  if (autoDownloadTimer) {
    clearInterval(autoDownloadTimer);
    autoDownloadTimer = null;
  }

  const settings = loadSettings();
  if (!settings.autoDownloadEnabled) return;

  const intervalMs = settings.autoDownloadIntervalMinutes * 60 * 1000;
  autoDownloadTimer = setInterval(() => {
    void runAutoDownload().then(notifyDownloadResult);
  }, intervalMs);
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1100,
    height: 760,
    minWidth: 900,
    minHeight: 600,
    title: "PC Dictate Player",
    backgroundColor: "#1a1d23",
    autoHideMenuBar: true,
    frame: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  if (devServerUrl) {
    void mainWindow.loadURL(devServerUrl);
  } else {
    void mainWindow.loadFile(path.join(__dirname, "../dist/index.html"));
  }

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("http://") || url.startsWith("https://")) {
      void shell.openExternal(url);
    }
    return { action: "deny" };
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

function registerIpcHandlers(): void {
  ipcMain.handle("settings:get", () => loadSettings());

  ipcMain.handle("settings:save", (_event, partial: Partial<PlayerSettings>) => {
    const next = updateSettings(partial);
    restartAutoDownloadTimer();
    return next;
  });

  ipcMain.handle("dialog:pickDirectory", async () => {
    const result = await dialog.showOpenDialog(mainWindow!, {
      title: "Select Default Save Directory",
      properties: ["openDirectory", "createDirectory"],
    });
    if (result.canceled || !result.filePaths[0]) return null;
    return result.filePaths[0];
  });

  ipcMain.handle("dialog:pickMp3Files", async () => {
    const result = await dialog.showOpenDialog(mainWindow!, {
      title: "Open MP3 Files",
      properties: ["openFile", "multiSelections"],
      filters: [{ name: "MP3 Audio", extensions: ["mp3"] }],
    });
    if (result.canceled || result.filePaths.length === 0) return [];

    return result.filePaths
      .filter((filePath) => filePath.toLowerCase().endsWith(".mp3"))
      .map((filePath) => {
        const stats = fs.statSync(filePath);
        return {
          name: path.basename(filePath),
          filePath,
          modifiedAt: stats.mtime.toISOString(),
        };
      });
  });

  ipcMain.handle(
    "ftp:test",
    async (_event, credentials: { server: string; login: string; password: string }) => {
      await testFtpConnection(credentials);
      return true;
    },
  );

  ipcMain.handle("files:listLocal", () => {
    const settings = loadSettings();
    return listLocalAudioFiles(settings.defaultDirectory);
  });

  ipcMain.handle("files:read", (_event, filePath: string) => {
    const settings = loadSettings();
    const resolved = path.resolve(filePath);
    const baseDir = path.resolve(settings.defaultDirectory);
    const relative = path.relative(baseDir, resolved);
    if (relative.startsWith("..") || path.isAbsolute(relative)) {
      throw new Error("Cannot read file outside the default save directory.");
    }
    const data = fs.readFileSync(resolved);
    return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
  });

  ipcMain.handle("files:readExternal", (_event, filePath: string) => {
    const resolved = path.resolve(filePath);
    if (!resolved.toLowerCase().endsWith(".mp3")) {
      throw new Error("Only MP3 files can be opened.");
    }
    if (!fs.existsSync(resolved)) {
      throw new Error("File not found.");
    }
    const data = fs.readFileSync(resolved);
    return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
  });

  ipcMain.handle("download:single", async () => downloadSingleFile());
  ipcMain.handle("download:all", async () => downloadAllFiles());

  ipcMain.handle("pedable:getInstallerUrl", () => getPedableInstallerUrl());

  ipcMain.handle("pedable:openInstaller", () => {
    void shell.openExternal(getPedableInstallerUrl());
    return true;
  });

  ipcMain.on("window:minimize", () => mainWindow?.minimize());
  ipcMain.on("window:maximize", () => {
    if (mainWindow?.isMaximized()) mainWindow.unmaximize();
    else mainWindow?.maximize();
  });
  ipcMain.on("window:close", () => mainWindow?.close());
}

app.whenReady().then(() => {
  registerIpcHandlers();
  createWindow();
  restartAutoDownloadTimer();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("will-quit", () => {
  if (autoDownloadTimer) clearInterval(autoDownloadTimer);
});
