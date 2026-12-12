// ============================================================================
//  ССЫЛКИ НА ЭЛЕМЕНТЫ
// ============================================================================
const urlInput       = document.getElementById('url-input');
const pasteBtn       = document.getElementById('paste-btn');
const typeSegmented  = document.getElementById('type-segmented');
const qualitySelect  = document.getElementById('quality-select');
const browseBtn      = document.getElementById('browse-btn');
const folderPathText = document.getElementById('folder-path-text');
const downloadBtn    = document.getElementById('download-btn');
const cancelBtn      = document.getElementById('cancel-btn');
const statusText     = document.getElementById('status-text');
const percentText    = document.getElementById('percent-text');
const progressFill   = document.getElementById('progress-fill');
const metaSize       = document.getElementById('meta-size');
const metaEta        = document.getElementById('meta-eta');
const metaSpeed      = document.getElementById('meta-speed');

// ============================================================================
//  СОСТОЯНИЕ
// ============================================================================
const DEFAULT_HEIGHTS = [2160, 1440, 1080, 720, 480, 360];

let currentSavePath   = '';
let currentType       = 'video';
let currentDownloadId = null;
let isDownloading     = false;

let cachedHeights     = [];
let cachedSizes       = {};
let lastFetchedUrl    = '';
let fetchFormatsTimer = null;

let progressState = null;
let lastUiUpdate  = 0;

// ============================================================================
//  ФОРМАТИРОВАНИЕ
// ============================================================================
function fmtBytes(bytes) {
    if (!bytes || bytes <= 0) return '—';
    if (bytes < 1024) return bytes + ' Б';
    if (bytes < 1024 ** 2) return (bytes / 1024).toFixed(1) + ' КБ';
    if (bytes < 1024 ** 3) return (bytes / 1024 ** 2).toFixed(1) + ' МБ';
    return (bytes / 1024 ** 3).toFixed(2) + ' ГБ';
}

// ============================================================================
//  UI-ХЕЛПЕРЫ
// ============================================================================
function setStatus(text, iconClass = 'fa-hourglass-start', mode = '') {
    statusText.className = 'status' + (mode ? ' ' + mode : '');
    statusText.innerHTML = `<i class="fas ${iconClass}"></i> ${text}`;
}

function setProgress(percent) {
    const clamped = Math.max(0, Math.min(100, percent));
    progressFill.style.width = `${clamped}%`;
    percentText.textContent = `${clamped.toFixed(1)}%`;
}

function resetProgressUI() {
    setProgress(0);
    progressFill.classList.remove('done', 'error');
    setStatus('Ожидание', 'fa-hourglass-start');
    metaSize.innerHTML  = '<i class="fas fa-download"></i> — / —';
    metaEta.innerHTML   = '<i class="fas fa-clock"></i> —';
    metaSpeed.innerHTML = '<i class="fas fa-tachometer-alt"></i> —';
}

function resetProgressState() {
    progressState = { maxTotal: 0 };
    lastUiUpdate  = 0;
}

function setBusy(busy) {
    isDownloading = busy;
    downloadBtn.disabled = busy;
    cancelBtn.disabled = !busy;
    browseBtn.disabled = busy;
    pasteBtn.disabled = busy;
    typeSegmented.querySelectorAll('button').forEach(b => (b.disabled = busy));
    qualitySelect.disabled = busy || currentType === 'audio';
}

// ============================================================================
//  СЕЛЕКТ КАЧЕСТВА
// ============================================================================
function formatQualityLabel(h) {
    if (h >= 4320) return `${h}p · 8K`;
    if (h >= 2160) return `${h}p · 4K`;
    if (h >= 1440) return `${h}p · 2K`;
    if (h >= 1080) return `${h}p · Full HD`;
    if (h >= 720)  return `${h}p · HD`;
    if (h >= 480)  return `${h}p · SD`;
    return `${h}p`;
}

function populateQualitySelect(heights) {
    const prevValue = qualitySelect.value;
    qualitySelect.innerHTML = '';

    if (currentType === 'audio') {
        const opt = document.createElement('option');
        opt.value = 'audio';
        const size = cachedSizes['audio'];
        opt.textContent = size > 0 ? `Аудио · ~${fmtBytes(size)}` : 'Аудио · лучшее качество';
        qualitySelect.appendChild(opt);
        qualitySelect.value = 'audio';
        qualitySelect.disabled = isDownloading;
        return;
    }

    const list = (heights && heights.length > 0) ? heights : DEFAULT_HEIGHTS;

    list.forEach(h => {
        const opt = document.createElement('option');
        opt.value = `${h}p`;
        let label = formatQualityLabel(h);
        const size = cachedSizes[`${h}p`];
        if (size > 0) label += ` · ~${fmtBytes(size)}`;
        opt.textContent = label;
        qualitySelect.appendChild(opt);
    });

    if (list.map(h => `${h}p`).includes(prevValue)) {
        qualitySelect.value = prevValue;
    } else {
        qualitySelect.value = `${list[0]}p`;
    }
    qualitySelect.disabled = isDownloading;
}

function setQualityLoading() {
    if (currentType !== 'video') return;
    qualitySelect.innerHTML = '<option>Определение качеств…</option>';
    qualitySelect.disabled = true;
}

// ============================================================================
//  ЗАПРОС ФОРМАТОВ
// ============================================================================
async function fetchFormats(url) {
    if (isDownloading || !url || !/^https?:\/\//i.test(url) || url === lastFetchedUrl) return;

    lastFetchedUrl = url;
    setQualityLoading();

    try {
        const result = await window.electronAPI.fetchFormats(url);
        if (lastFetchedUrl !== url) return;

        if (result.success) {
            cachedHeights = result.heights || [];
            cachedSizes   = result.sizes || {};
        } else {
            cachedHeights = [];
            cachedSizes   = {};
        }
        populateQualitySelect(cachedHeights);
    } catch (err) {
        if (lastFetchedUrl !== url) return;
        cachedHeights = [];
        cachedSizes   = {};
        populateQualitySelect([]);
    }
}

// ============================================================================
//  СОБЫТИЯ ИНТЕРФЕЙСА
// ============================================================================
urlInput.addEventListener('input', () => {
    clearTimeout(fetchFormatsTimer);
    const url = urlInput.value.trim();
    if (!url) {
        cachedHeights = []; cachedSizes = {}; lastFetchedUrl = '';
        populateQualitySelect([]);
        return;
    }
    if (!/^https?:\/\//i.test(url)) return;
    fetchFormatsTimer = setTimeout(() => fetchFormats(url), 800);
});

pasteBtn.addEventListener('click', async () => {
    try {
        const text = await navigator.clipboard.readText();
        if (text && text.trim()) {
            urlInput.value = text.trim();
            clearTimeout(fetchFormatsTimer);
            fetchFormats(urlInput.value.trim());
        }
    } catch (err) { }
});

typeSegmented.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-type]');
    if (!btn || btn.disabled) return;
    currentType = btn.dataset.type;
    typeSegmented.querySelectorAll('button').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    populateQualitySelect(cachedHeights);
});

browseBtn.addEventListener('click', async () => {
    const folder = await window.electronAPI.selectFolder();
    if (folder) {
        currentSavePath = folder;
        folderPathText.textContent = folder;
        folderPathText.title = folder;
    }
});

// ============================================================================
//  СТАРТ ЗАГРУЗКИ
// ============================================================================
downloadBtn.addEventListener('click', async () => {
    const url = urlInput.value.trim();
    if (!url) {
        urlInput.focus();
        setStatus('Введите ссылку', 'fa-exclamation-triangle', 'error');
        return;
    }

    const qualityKey = currentType === 'audio' ? 'audio' : qualitySelect.value;
    const estimatedTotalSize = cachedSizes[qualityKey] || 0;

    const payload = {
        url,
        type: currentType,
        quality: qualitySelect.value,
        outputPath: currentSavePath || '',
        estimatedTotalSize
    };

    resetProgressUI();
    resetProgressState();
    setBusy(true);
    setStatus('Загрузка...', 'fa-circle-notch fa-spin');
    currentDownloadId = null;

    try {
        const result = await window.electronAPI.startDownload(payload);
        if (result?.success === false) throw new Error(result.error || 'Ошибка запуска');
        currentDownloadId = result.id;
    } catch (err) {
        console.error(err);
        progressFill.classList.add('error');
        setStatus('Ошибка запуска', 'fa-times-circle', 'error');
        setBusy(false);
        currentDownloadId = null;
    }
});

cancelBtn.addEventListener('click', async () => {
    if (!isDownloading || !currentDownloadId) return;
    try {
        await window.electronAPI.cancelDownload(currentDownloadId);
    } catch (err) {
        console.error('Ошибка отмены:', err);
    }
});

// ============================================================================
//  ПРОГРЕСС И СТАТУСЫ
// ============================================================================
function applyProgress(data) {
    if (!progressState) resetProgressState();

    if (data.totalSize && data.totalSize > progressState.maxTotal) {
        progressState.maxTotal = data.totalSize;
    }

    const now = Date.now();
    if (now - lastUiUpdate < 100 && data.percent < 100) return;
    lastUiUpdate = now;

    // Полоса прогресса
    setProgress(data.percent);

    // Отображаем общий размер, который берется как максимум из всех известных
    const displayTotal = Math.max(data.totalSize || 0, progressState.maxTotal);
    if (displayTotal > 0 || data.size > 0) {
        metaSize.innerHTML = `<i class="fas fa-download"></i> ${fmtBytes(data.size)} / ${fmtBytes(displayTotal)}`;
    }
    
    if (data.speed) {
        metaSpeed.innerHTML = `<i class="fas fa-tachometer-alt"></i> ${data.speed}`;
    }
    if (data.eta) {
        metaEta.innerHTML = `<i class="fas fa-clock"></i> Осталось ${data.eta}`;
    }
}

window.electronAPI.onProgress((data) => {
    if (currentDownloadId && data.downloadId && data.downloadId !== currentDownloadId) return;
    applyProgress(data);
});

window.electronAPI.onDownloadStatus((data) => {
    if (currentDownloadId && data.downloadId && data.downloadId !== currentDownloadId) return;

    if (data.status === 'completed') {
        setProgress(100);
        progressFill.classList.add('done');
        setStatus('Готово!', 'fa-check-circle', 'success');
        metaSize.innerHTML = '<i class="fas fa-check"></i> Файл сохранён';
        metaEta.innerHTML = '<i class="fas fa-check"></i> Завершено';
        metaSpeed.innerHTML = '<i class="fas fa-tachometer-alt"></i> —';
        setBusy(false);
        currentDownloadId = null;
    } else if (data.status === 'error') {
        progressFill.classList.add('error');
        setStatus(data.message || 'Ошибка', 'fa-times-circle', 'error');
        metaEta.innerHTML = '<i class="fas fa-times"></i> Прервано';
        setBusy(false);
        currentDownloadId = null;
    } else if (data.status === 'cancelled') {
        progressFill.classList.add('error');
        setStatus('Отменено', 'fa-ban', 'error');
        metaEta.innerHTML = '<i class="fas fa-times"></i> Прервано';
        setBusy(false);
        currentDownloadId = null;
    }
});

// ============================================================================
//  ИНИЦИАЛИЗАЦИЯ
// ============================================================================
document.addEventListener('DOMContentLoaded', () => {
    resetProgressUI();
    resetProgressState();
    cancelBtn.disabled = true;
    populateQualitySelect([]);
});