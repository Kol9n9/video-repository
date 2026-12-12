import { els } from './dom.js';
import { setStatus, setProgress, resetProgressUI, setBusy } from './ui.js';
import { populateQuality, setQualityLoading } from './quality.js';
import { ProgressTracker } from './progress.js';

const api = window.electronAPI;

export class App {
    constructor() {
        this.state = {
            savePath: '',
            type: 'video',
            downloadId: null,
            downloading: false,
            heights: [],
            sizes: {},
            formatIds: {}, // <-- Храним ID форматов
            lastFetchedUrl: '',
            fetchTimer: null,
        };
        this.progress = new ProgressTracker();
        this._bindEvents();
    }

    async init() {
        try {
            const defaultPath = await api.getDefaultPath();
            if (defaultPath) {
                this.state.savePath = defaultPath;
                els.folderPathText.textContent = defaultPath;
                els.folderPathText.title = defaultPath;
            }
        } catch (err) {
            console.error('Не удалось получить путь по умолчанию:', err);
        }
    }

    // ---------------------------------------------------------------------------

    _bindEvents() {
        els.urlInput.addEventListener('input', () => this._onUrlInput());
        els.pasteBtn.addEventListener('click', () => this._onPaste());
        els.typeSegmented.addEventListener('click', (e) => this._onTypeToggle(e));
        els.browseBtn.addEventListener('click', () => this._onBrowse());
        els.downloadBtn.addEventListener('click', () => this._onDownload());
        els.cancelBtn.addEventListener('click', () => this._onCancel());

        api.onProgress((data) => this._onProgress(data));
        api.onDownloadStatus((data) => this._onStatus(data));
    }

    _setBusy(busy) {
        this.state.downloading = busy;
        setBusy(busy);
        els.qualitySelect.disabled = busy || this.state.type === 'audio';
    }

    _refreshQuality() {
        populateQuality({
            heights: this.state.heights,
            sizes: this.state.sizes,
            type: this.state.type,
            isDownloading: this.state.downloading,
        });
    }

    // ---- URL ---------------------------------------------------------------

    _onUrlInput() {
        clearTimeout(this.state.fetchTimer);
        const url = els.urlInput.value.trim();
        if (!url) {
            this.state.heights = [];
            this.state.sizes = {};
            this.state.formatIds = {};
            this.state.lastFetchedUrl = '';
            this._refreshQuality();
            return;
        }
        if (!/^https?:\/\//i.test(url)) return;
        this.state.fetchTimer = setTimeout(() => this._fetchFormats(url), 800);
    }

    async _onPaste() {
        try {
            const text = await navigator.clipboard.readText();
            if (!text?.trim()) return;
            els.urlInput.value = text.trim();
            clearTimeout(this.state.fetchTimer);
            this._fetchFormats(els.urlInput.value.trim());
        } catch (_) { /* clipboard недоступен */ }
    }

    async _fetchFormats(url) {
        if (this.state.downloading || url === this.state.lastFetchedUrl) return;
        this.state.lastFetchedUrl = url;

        if (this.state.type === 'video') setQualityLoading();

        try {
            const result = await api.fetchFormats(url);
            if (this.state.lastFetchedUrl !== url) return;
            if (result.success) {
                this.state.heights = result.heights || [];
                this.state.sizes = result.sizes || {};
                this.state.formatIds = result.formatIds || {}; // <-- Сохраняем ID
            } else {
                this.state.heights = [];
                this.state.sizes = {};
                this.state.formatIds = {};
            }
        } catch (_) {
            this.state.heights = [];
            this.state.sizes = {};
            this.state.formatIds = {};
        }
        this._refreshQuality();
    }

    // ---- Type toggle -------------------------------------------------------

    _onTypeToggle(e) {
        const btn = e.target.closest('button[data-type]');
        if (!btn || btn.disabled) return;
        this.state.type = btn.dataset.type;
        els.typeSegmented
            .querySelectorAll('button')
            .forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this._refreshQuality();
    }

    // ---- Folder ------------------------------------------------------------

    async _onBrowse() {
        const folder = await api.selectFolder();
        if (!folder) return;
        this.state.savePath = folder;
        els.folderPathText.textContent = folder;
        els.folderPathText.title = folder;
    }

    // ---- Download ----------------------------------------------------------

    async _onDownload() {
        const url = els.urlInput.value.trim();
        if (!url) {
            els.urlInput.focus();
            setStatus('Введите ссылку', 'fa-exclamation-triangle', 'error');
            return;
        }

        const qualityKey = this.state.type === 'audio' ? 'audio' : els.qualitySelect.value;
        const formatId = this.state.formatIds[qualityKey]; // <-- Берем ID

        resetProgressUI();
        this.progress.reset();
        this._setBusy(true);
        setStatus('Загрузка...', 'fa-circle-notch fa-spin');
        this.state.downloadId = null;

        try {
            const result = await api.startDownload({
                url,
                type: this.state.type,
                quality: els.qualitySelect.value,
                outputPath: this.state.savePath,
                estimatedTotalSize: this.state.sizes[qualityKey] || 0,
                formatId, // <-- Передаем ID
            });
            if (result?.success === false) throw new Error(result.error || 'Ошибка запуска');
            this.state.downloadId = result.id;
        } catch (err) {
            console.error(err);
            els.progressFill.classList.add('error');
            setStatus('Ошибка запуска', 'fa-times-circle', 'error');
            this._setBusy(false);
            this.state.downloadId = null;
        }
    }

    async _onCancel() {
        if (!this.state.downloading || !this.state.downloadId) return;
        try {
            await api.cancelDownload(this.state.downloadId);
        } catch (err) {
            console.error('Ошибка отмены:', err);
        }
    }

    // ---- IPC events --------------------------------------------------------

    _onProgress(data) {
        if (this.state.downloadId && data.downloadId && data.downloadId !== this.state.downloadId) return;
        this.progress.apply(data);
    }

    _onStatus(data) {
        if (this.state.downloadId && data.downloadId && data.downloadId !== this.state.downloadId) return;

        if (data.status === 'completed') {
            setProgress(100);
            els.progressFill.classList.add('done');
            setStatus('Готово!', 'fa-check-circle', 'success');
            els.metaSize.innerHTML = '<i class="fas fa-check"></i> Файл сохранён';
            els.metaEta.innerHTML = '<i class="fas fa-check"></i> Завершено';
            els.metaSpeed.innerHTML = '<i class="fas fa-tachometer-alt"></i> —';
        } else if (data.status === 'error') {
            els.progressFill.classList.add('error');
            setStatus(data.message || 'Ошибка', 'fa-times-circle', 'error');
            els.metaEta.innerHTML = '<i class="fas fa-times"></i> Прервано';
        } else if (data.status === 'cancelled') {
            els.progressFill.classList.add('error');
            setStatus('Отменено', 'fa-ban', 'error');
            els.metaEta.innerHTML = '<i class="fas fa-times"></i> Прервано';
        } else {
            return;
        }

        this._setBusy(false);
        this.state.downloadId = null;
    }
}