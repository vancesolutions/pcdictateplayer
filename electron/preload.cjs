const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("pcDictate", {
  isElectron: true,
  getSettings: () => ipcRenderer.invoke("settings:get"),
  saveSettings: (partial) => ipcRenderer.invoke("settings:save", partial),
  pickDirectory: () => ipcRenderer.invoke("dialog:pickDirectory"),
  saveRecording: (payload) => ipcRenderer.invoke("recording:save", payload),
  testFtp: (credentials) => ipcRenderer.invoke("ftp:test", credentials),
  uploadFile: (filePath) => ipcRenderer.invoke("upload:file", filePath),
  deleteRecording: (filePath) => ipcRenderer.invoke("recording:delete", filePath),
  getPedableInstallerUrl: () => ipcRenderer.invoke("pedable:getInstallerUrl"),
  openPedableInstaller: () => ipcRenderer.invoke("pedable:openInstaller"),
  windowMinimize: () => ipcRenderer.send("window:minimize"),
  windowMaximize: () => ipcRenderer.send("window:maximize"),
  windowClose: () => ipcRenderer.send("window:close"),
});
