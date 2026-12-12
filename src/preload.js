const { contextBridge, ipcRenderer } = require('electron');
const { IPC } = require('./main/constants');

contextBridge.exposeInMainWorld('electronAPI', {
    selectFolder: () => ipcRenderer.invoke(IPC.SELECT_FOLDER),
    getDefaultPath: () => ipcRenderer.invoke(IPC.GET_DEFAULT_PATH),
    fetchFormats: (url) => ipcRenderer.invoke(IPC.FETCH_FORMATS, url),
    startDownload: (data) => ipcRenderer.invoke(IPC.START_DOWNLOAD, data),
    cancelDownload: (id) => ipcRenderer.invoke(IPC.CANCEL_DOWNLOAD, id),

    onProgress: (cb) => {
        const handler = (_e, data) => cb(data);
        ipcRenderer.on(IPC.DOWNLOAD_PROGRESS, handler);
        return () => ipcRenderer.removeListener(IPC.DOWNLOAD_PROGRESS, handler);
    },
    onDownloadStatus: (cb) => {
        const handler = (_e, data) => cb(data);
        ipcRenderer.on(IPC.DOWNLOAD_STATUS, handler);
        return () => ipcRenderer.removeListener(IPC.DOWNLOAD_STATUS, handler);
    },
});