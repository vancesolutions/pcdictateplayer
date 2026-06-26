const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("pcDictatePlayer", {
  isElectron: true,
  getSettings: () => ipcRenderer.invoke("settings:get"),
  saveSettings: (partial) => ipcRenderer.invoke("settings:save", partial),
  pickDirectory: () => ipcRenderer.invoke("dialog:pickDirectory"),
  pickMp3Files: () => ipcRenderer.invoke("dialog:pickMp3Files"),
  testFtp: (credentials) => ipcRenderer.invoke("ftp:test", credentials),
  listLocalFiles: () => ipcRenderer.invoke("files:listLocal"),
  readLocalFile: (filePath) => ipcRenderer.invoke("files:read", filePath),
  readExternalFile: (filePath) => ipcRenderer.invoke("files:readExternal", filePath),
  downloadSingle: () => ipcRenderer.invoke("download:single"),
  downloadAll: () => ipcRenderer.invoke("download:all"),
  getPedableInstallerUrl: () => ipcRenderer.invoke("pedable:getInstallerUrl"),
  openPedableInstaller: () => ipcRenderer.invoke("pedable:openInstaller"),
  onDownloadResult: (callback) => {
    const listener = (_event, result) => callback(result);
    ipcRenderer.on("download:result", listener);
    return () => ipcRenderer.removeListener("download:result", listener);
  },
  windowMinimize: () => ipcRenderer.send("window:minimize"),
  windowMaximize: () => ipcRenderer.send("window:maximize"),
  windowClose: () => ipcRenderer.send("window:close"),
});
