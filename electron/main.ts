import { app, BrowserWindow, dialog, ipcMain, shell } from "electron";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { testFtpConnection, uploadRecording } from "./uploads/index.js";
import { encodePcmToMp3Buffer } from "./audio/mp3.js";
import { loadSettings, updateSettings, PEDABLE_INSTALLER_URL, type AppSettings } from "./settings.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const devServerUrl = process.env.VITE_DEV_SERVER_URL;

let mainWindow: BrowserWindow | null = null;

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1100,
    height: 760,
    minWidth: 900,
    minHeight: 600,
    title: "PC Dictate",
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
    mainWindow.webContents.openDevTools({ mode: "detach" });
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

function ensureDirectory(dir: string): void {
  fs.mkdirSync(dir, { recursive: true });
}

function isPathInsideDirectory(filePath: string, directory: string): boolean {
  const resolvedFile = path.resolve(filePath);
  const resolvedDir = path.resolve(directory);
  const relative = path.relative(resolvedDir, resolvedFile);
  return relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

function registerIpcHandlers(): void {
  ipcMain.handle("settings:get", () => loadSettings());

  ipcMain.handle("settings:save", (_event, partial: Partial<AppSettings>) => {
    return updateSettings(partial);
  });

  ipcMain.handle("dialog:pickDirectory", async () => {
    const result = await dialog.showOpenDialog(mainWindow!, {
      title: "Select Default Save Directory",
      properties: ["openDirectory", "createDirectory"],
    });
    if (result.canceled || !result.filePaths[0]) return null;
    return result.filePaths[0];
  });

  ipcMain.handle(
    "recording:save",
    async (
      _event,
      payload: {
        directory: string;
        filename: string;
        pcm: ArrayBuffer;
        sampleRate: number;
      },
    ) => {
      try {
        ensureDirectory(payload.directory);
        const pcm = new Float32Array(payload.pcm);
        const mp3 = encodePcmToMp3Buffer(pcm, payload.sampleRate);
        const filePath = path.join(payload.directory, payload.filename);
        fs.writeFileSync(filePath, mp3);
        return {
          filePath,
          mp3: mp3.buffer.slice(mp3.byteOffset, mp3.byteOffset + mp3.byteLength),
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : "Failed to save recording";
        throw new Error(message);
      }
    },
  );

  ipcMain.handle(
    "ftp:test",
    async (_event, credentials: { server: string; login: string; password: string }) => {
      await testFtpConnection(credentials);
      return true;
    },
  );

  ipcMain.handle("upload:file", async (_event, filePath: string) => {
    const settings = loadSettings();
    const result = await uploadRecording(settings, filePath);
    return { message: result.message, settings: loadSettings() };
  });

  ipcMain.handle("recording:delete", (_event, filePath: string) => {
    const settings = loadSettings();
    const resolvedPath = path.resolve(filePath);

    if (!isPathInsideDirectory(resolvedPath, settings.defaultDirectory)) {
      throw new Error("Cannot delete file outside the default save directory.");
    }

    if (!fs.existsSync(resolvedPath)) {
      throw new Error("File not found.");
    }

    fs.unlinkSync(resolvedPath);
    return true;
  });

  ipcMain.handle("pedable:getInstallerUrl", () => PEDABLE_INSTALLER_URL);

  ipcMain.handle("pedable:openInstaller", () => {
    void shell.openExternal(PEDABLE_INSTALLER_URL);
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

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

process.on("uncaughtException", (error) => {
  console.error("Uncaught exception:", error);
});
