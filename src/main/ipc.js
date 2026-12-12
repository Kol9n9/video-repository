const { ipcMain, dialog } = require('electron');
const { IPC } = require('./constants');
// ОБЯЗАТЕЛЬНО: убедитесь, что getDefaultDownloadDir импортирован
const { resolveDownloadDir, getDefaultDialogPath, getDefaultDownloadDir } = require('./paths');

function registerIpcHandlers({ mainWindow, downloader }) {
  const send = (channel, data) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(channel, data);
    }
  };

  ipcMain.handle(IPC.SELECT_FOLDER, async (_event, currentPath) => {
    const result = await dialog.showOpenDialog(mainWindow, {
      properties: ['openDirectory', 'createDirectory'],
      title: 'Выберите папку для сохранения',
      defaultPath: currentPath || getDefaultDialogPath(),
    });
    return result.canceled ? null : result.filePaths[0];
  });

  ipcMain.handle(IPC.GET_DEFAULT_PATH, () => {
    try {
      return getDefaultDownloadDir(); // Теперь функция точно определена
    } catch (err) {
      console.error('Ошибка получения пути по умолчанию:', err);
      return '';
    }
  });

  ipcMain.handle(IPC.FETCH_FORMATS, async (_event, url) => {
    try {
      const info = await downloader.fetchFormats(url);
      return { success: true, ...info };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  ipcMain.handle(IPC.START_DOWNLOAD, async (_event, payload) => {
    if (!payload?.url || typeof payload.url !== 'string') {
      return { success: false, error: 'Некорректная ссылка' };
    }

    let downloadDir;
    try {
      downloadDir = resolveDownloadDir(payload.outputPath);
    } catch (err) {
      return { success: false, error: `Не удалось создать папку: ${err.message}` };
    }

    const job = downloader.createJob(payload, downloadDir);

    job.on('progress', (data) =>
      send(IPC.DOWNLOAD_PROGRESS, { downloadId: job.id, ...data })
    );
    job.on('completed', () =>
      send(IPC.DOWNLOAD_STATUS, { downloadId: job.id, status: 'completed' })
    );
    job.on('cancelled', () =>
      send(IPC.DOWNLOAD_STATUS, { downloadId: job.id, status: 'cancelled' })
    );
    job.on('error', (err) =>
      send(IPC.DOWNLOAD_STATUS, {
        downloadId: job.id,
        status: 'error',
        message: err.message,
      })
    );

    job.start();
    return { success: true, id: job.id };
  });

  ipcMain.handle(IPC.CANCEL_DOWNLOAD, (_event, downloadId) => {
    const ok = downloader.cancelJob(downloadId);
    return ok ? { success: true } : { success: false, error: 'Загрузка не найдена' };
  });
}

module.exports = { registerIpcHandlers };