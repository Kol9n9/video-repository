const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  // --- Вызовы (invoke) ---
  selectFolder:   ()     => ipcRenderer.invoke('select-folder'),
  startDownload:  (data) => ipcRenderer.invoke('start-download', data),
  cancelDownload: (id)   => ipcRenderer.invoke('cancel-download', id),
  fetchFormats:   (url)  => ipcRenderer.invoke('fetch-formats', url), // NEW

  // --- Подписки (on) с возвратом функции отписки ---
  onProgress: (callback) => {
    const handler = (_event, data) => callback(data);
    ipcRenderer.on('download-progress', handler);
    return () => ipcRenderer.removeListener('download-progress', handler);
  },

  onDownloadStatus: (callback) => {
    const handler = (_event, data) => callback(data);
    ipcRenderer.on('download-status', handler);
    return () => ipcRenderer.removeListener('download-status', handler);
  }
});