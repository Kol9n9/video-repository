const path = require('path');
const fs = require('fs');
const { app } = require('electron');

function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getYtDlpPath() {
  if (app.isPackaged) {
    const ext = process.platform === 'win32' ? '.exe' : '';
    return path.join(process.resourcesPath, 'bin', `yt-dlp${ext}`);
  }
  return require('youtube-dl-exec').constants.YOUTUBE_DL_PATH;
}

function getFfmpegPath() {
  const staticPath = require('ffmpeg-static');
  if (!app.isPackaged) return staticPath;
  return staticPath.replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);
}

function getDefaultDownloadDir() {
  if (!app.isPackaged) {
    // Dev: папка исходников (корень проекта) + /download
    return ensureDir(path.join(app.getAppPath(), 'download'));
  }
  
  if (process.env.PORTABLE_EXECUTABLE_DIR) {
    // Portable: папка с .exe + /download
    return ensureDir(path.join(process.env.PORTABLE_EXECUTABLE_DIR, 'download'));
  }
  
  // Установленный: системная папка "Загрузки"
  return ensureDir(app.getPath('downloads'));
}

function getDefaultDialogPath() {
  if (!app.isPackaged) {
    return app.getAppPath();
  }
  if (process.env.PORTABLE_EXECUTABLE_DIR) {
    return process.env.PORTABLE_EXECUTABLE_DIR;
  }
  return app.getPath('downloads');
}

function resolveDownloadDir(customPath) {
  return customPath ? ensureDir(customPath) : getDefaultDownloadDir();
}

// ОБЯЗАТЕЛЬНО: убедитесь, что все функции здесь перечислены
module.exports = {
  ensureDir,
  getYtDlpPath,
  getFfmpegPath,
  getDefaultDownloadDir,
  getDefaultDialogPath,
  resolveDownloadDir,
};