const { app, BrowserWindow, ipcMain, dialog, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const { create: createYoutubeDl } = require('youtube-dl-exec');

let mainWindow;

// ============================================================================
//  ПУТИ К БИНАРНИКАМ
// ============================================================================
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

const YTDLP_PATH = getYtDlpPath();
const FFMPEG_PATH = getFfmpegPath();
const youtubedl = createYoutubeDl(YTDLP_PATH);

// ============================================================================
//  РЕЕСТР ЗАГРУЗОК И УТИЛИТЫ
// ============================================================================
const activeDownloads = new Map();
let downloadCounter = 0;

function ensureDir(dir) {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    return dir;
}

function sendToRenderer(channel, data) {
    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send(channel, data);
    }
}

function parseNum(v) {
    if (v === null || v === undefined) return 0;
    const s = String(v).trim();
    if (!s || s === 'NA' || s === 'N/A' || s === 'None') return 0;
    const n = parseFloat(s);
    return isNaN(n) ? 0 : n;
}

function formatBytes(bytes) {
    if (!bytes || bytes <= 0) return '0 Б';
    if (bytes < 1024) return bytes + ' Б';
    if (bytes < 1024 ** 2) return (bytes / 1024).toFixed(1) + ' КБ';
    if (bytes < 1024 ** 3) return (bytes / 1024 ** 2).toFixed(1) + ' МБ';
    return (bytes / 1024 ** 3).toFixed(2) + ' ГБ';
}

function formatTime(seconds) {
    if (!seconds || seconds <= 0) return '--:--';
    const s = Math.floor(seconds % 60);
    const m = Math.floor((seconds / 60) % 60);
    const h = Math.floor(seconds / 3600);
    if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    return `${m}:${String(s).padStart(2, '0')}`;
}

// Парсит строку вида "10.00MiB" в байты
function parseSizeString(str) {
    if (!str) return 0;
    str = str.trim().toUpperCase();
    if (str.includes('UNKNOWN')) return 0;
    const match = str.match(/([\d\.]+)\s*([KMGT]?I?B)/);
    if (!match) return 0;
    const val = parseFloat(match[1]);
    const unit = match[2];
    if (unit === 'B') return val;
    if (unit === 'KB' || unit === 'KIB') return val * 1024;
    if (unit === 'MB' || unit === 'MIB') return val * 1024 ** 2;
    if (unit === 'GB' || unit === 'GIB') return val * 1024 ** 3;
    if (unit === 'TB' || unit === 'TIB') return val * 1024 ** 4;
    return 0;
}

// Парсит строку скорости вида "2.00MiB/s" в байты/сек
function parseSpeedString(str) {
    if (!str) return 0;
    const clean = str.replace(/\/s/i, '').trim();
    return parseSizeString(clean);
}

// ============================================================================
//  ОКНО
// ============================================================================
function createWindow() {
    mainWindow = new BrowserWindow({
        width: 900,
        height: 800,
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: false
        }
    });

    mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
    if (!app.isPackaged) mainWindow.webContents.openDevTools();
}

app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    createWindow();
    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
});

app.on('window-all-closed', () => {
    for (const [, entry] of activeDownloads) {
        try { entry.subprocess.kill('SIGKILL'); } catch (_) { }
    }
    activeDownloads.clear();
    if (process.platform !== 'darwin') app.quit();
});

// ============================================================================
//  ХЕНДЛЕРЫ IPC
// ============================================================================
ipcMain.handle('select-folder', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
        properties: ['openDirectory', 'createDirectory'],
        title: 'Выберите папку для сохранения'
    });
    return result.canceled ? null : result.filePaths[0];
});

ipcMain.handle('fetch-formats', async (event, url) => {
    if (!url || !/^https?:\/\//i.test(url)) {
        return { success: false, error: 'Некорректная ссылка' };
    }

    let subprocess;
    let timer;

    try {
        subprocess = youtubedl.exec(url, { dumpSingleJson: true, noWarnings: true, noPlaylist: true });
        const pid = subprocess.pid;

        const timeoutPromise = new Promise((_, reject) => {
            timer = setTimeout(() => {
                try {
                    if (process.platform === 'win32') require('child_process').execSync(`taskkill /pid ${pid} /T /F`, { stdio: 'ignore' });
                    else subprocess.kill('SIGKILL');
                } catch (_) { }
                reject(new Error('Превышено время ожидания (25 сек)'));
            }, 25000);
        });

        const result = await Promise.race([subprocess, timeoutPromise]);
        clearTimeout(timer);
        timer = null;

        let info = result.stdout;
        if (typeof info === 'string') info = JSON.parse(info);

        const formats = Array.isArray(info.formats) ? info.formats : [];
        const heightSet = new Set();
        for (const f of formats) {
            if (f.height && f.height > 0) heightSet.add(f.height);
        }
        if (heightSet.size === 0 && info.height) heightSet.add(info.height);
        const heights = Array.from(heightSet).sort((a, b) => b - a);

        const sizes = {};
        const audioFormats = formats.filter(f => f.acodec !== 'none' && f.vcodec === 'none');
        const bestAudio = audioFormats.sort((a, b) => (b.abr || 0) - (a.abr || 0))[0];
        const audioSize = bestAudio ? (bestAudio.filesize || bestAudio.filesize_approx || 0) : 0;

        for (const h of heights) {
            const videoFormats = formats.filter(f => f.height === h && f.vcodec !== 'none');
            const bestVideo = videoFormats.sort((a, b) => (b.filesize || b.filesize_approx || 0) - (a.filesize || a.filesize_approx || 0))[0];
            const videoSize = bestVideo ? (bestVideo.filesize || bestVideo.filesize_approx || 0) : 0;
            sizes[`${h}p`] = videoSize + audioSize;
        }
        sizes['audio'] = audioSize;

        return { success: true, heights, sizes };

    } catch (err) {
        if (timer) clearTimeout(timer);
        return { success: false, error: err.message || 'Не удалось получить качества' };
    }
});

ipcMain.handle('start-download', async (event, payload) => {
    const { url, type, quality, outputPath } = payload;
    if (!url || typeof url !== 'string') return { success: false, error: 'Некорректная ссылка' };

    let downloadDir;
    if (outputPath) {
        // Пользователь выбрал папку вручную
        downloadDir = ensureDir(outputPath);
    } else if (!app.isPackaged) {
        // Dev-режим
        downloadDir = ensureDir(path.join(__dirname, 'download'));
    } else if (process.env.PORTABLE_EXECUTABLE_DIR) {
        // Portable-сборка → сохраняем рядом с .exe
        downloadDir = ensureDir(path.join(process.env.PORTABLE_EXECUTABLE_DIR, 'download'));
    } else {
        // Обычная установка
        downloadDir = ensureDir(path.join(app.getPath('userData'), 'download'));
    }

    const downloadId = `dl_${++downloadCounter}_${Date.now()}`;

    const downloadState = {
        totalEstimatedSize: payload.estimatedTotalSize || 0,
        completedBytes: 0,
        currentFile: null,
        currentFileBytes: 0,
        currentFileTotal: 0,
        maxTotal: 0
    };

    const flags = {
        output: path.join(downloadDir, '%(title)s.%(ext)s'),
        noWarnings: true,
        newline: true,
        progress: true,
        ffmpegLocation: FFMPEG_PATH
    };

    if (type === 'audio') {
        flags.extractAudio = true;
        flags.audioFormat = 'mp3';
        flags.audioQuality = '0';
    } else {
        const height = String(quality).replace(/p$/, '');
        flags.format = `bestvideo[height<=${height}]+bestaudio/best[height<=${height}]`;
        flags.mergeOutputFormat = 'mp4';
    }

    try {
        const subprocess = youtubedl.exec(url, flags);
        activeDownloads.set(downloadId, { subprocess, cancelled: false });

        let buffer = '';
        const processChunk = (chunk) => {
            buffer += chunk.toString();
            const parts = buffer.split(/[\r\n]+/);
            buffer = parts.pop() || '';

            for (const rawLine of parts) {
                const line = rawLine.trim();
                if (!line) continue;

                if (line.startsWith('[download] Destination:')) {
                    if (downloadState.currentFile) {
                        downloadState.completedBytes += downloadState.currentFileTotal || downloadState.currentFileBytes;
                    }
                    downloadState.currentFile = line.replace('[download] Destination:', '').trim();
                    downloadState.currentFileBytes = 0;
                    downloadState.currentFileTotal = 0;
                    continue;
                }

                const progMatch = line.match(/\[download\]\s+([\d\.]+)%\s+of\s+~?\s*([\d\.]+\s*[A-Za-z]+)\s+(?:at|in)\s+([\d\.]+\s*[A-Za-z\/]+|Unknown\s*[A-Za-z\/]+)(?:\s+ETA\s+([\d:]+|Unknown))?/i);

                if (progMatch) {
                    const percent = parseFloat(progMatch[1]);
                    const totalSizeStr = progMatch[2];
                    const speedStr = progMatch[3];
                    const etaStr = progMatch[4];

                    const totalBytes = parseSizeString(totalSizeStr);
                    const currentFileBytes = totalBytes * (percent / 100);
                    const speed = parseSpeedString(speedStr);

                    downloadState.currentFileTotal = totalBytes;
                    downloadState.currentFileBytes = currentFileBytes;

                    // Динамически пересчитываем общий预估 размер
                    const currentSum = downloadState.completedBytes + totalBytes;
                    if (currentSum > downloadState.totalEstimatedSize) {
                        downloadState.totalEstimatedSize = currentSum;
                    }
                    if (downloadState.totalEstimatedSize > downloadState.maxTotal) {
                        downloadState.maxTotal = downloadState.totalEstimatedSize;
                    }

                    let finalTotal = downloadState.maxTotal;
                    let finalSize = downloadState.completedBytes + currentFileBytes;
                    if (finalSize > finalTotal) finalTotal = finalSize;

                    let finalPercent = finalTotal > 0 ? (finalSize / finalTotal) * 100 : percent;
                    if (finalPercent > 100) finalPercent = 100;

                    let finalEta = null;
                    if (speed > 0 && finalTotal > finalSize) {
                        finalEta = formatTime(Math.ceil((finalTotal - finalSize) / speed));
                    } else if (etaStr && etaStr.toUpperCase() !== 'UNKNOWN') {
                        finalEta = etaStr;
                    }

                    sendToRenderer('download-progress', {
                        downloadId,
                        percent: finalPercent,
                        size: finalSize,
                        totalSize: finalTotal,
                        speed: speed > 0 ? formatBytes(speed) + '/s' : null,
                        eta: finalEta
                    });
                }
            }
        };

        subprocess.stdout.on('data', processChunk);
        subprocess.stderr.on('data', processChunk);

        (async () => {
            try {
                await subprocess;
                activeDownloads.delete(downloadId);
                sendToRenderer('download-status', { downloadId, status: 'completed' });
            } catch (procErr) {
                const entry = activeDownloads.get(downloadId);
                activeDownloads.delete(downloadId);
                if (entry?.cancelled) {
                    sendToRenderer('download-status', { downloadId, status: 'cancelled' });
                } else {
                    const message = procErr?.shortMessage || procErr?.message || 'Ошибка yt-dlp';
                    sendToRenderer('download-status', { downloadId, status: 'error', message });
                }
            }
        })();

        return { success: true, id: downloadId };

    } catch (err) {
        activeDownloads.delete(downloadId);
        sendToRenderer('download-status', { downloadId, status: 'error', message: err.message });
        return { success: false, error: err.message };
    }
});

ipcMain.handle('cancel-download', async (event, downloadId) => {
    const entry = activeDownloads.get(downloadId);
    if (!entry) return { success: false, error: 'Загрузка не найдена' };

    entry.cancelled = true;
    try {
        entry.subprocess.kill('SIGKILL');
        return { success: true };
    } catch (err) {
        return { success: false, error: err.message };
    }
});