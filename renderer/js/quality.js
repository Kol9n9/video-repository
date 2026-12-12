import { els } from './dom.js';
import { fmtBytes } from './format.js';

const DEFAULT_HEIGHTS = [2160, 1440, 1080, 720, 480, 360];

function formatQualityLabel(h) {
    if (h >= 4320) return `${h}p · 8K`;
    if (h >= 2160) return `${h}p · 4K`;
    if (h >= 1440) return `${h}p · 2K`;
    if (h >= 1080) return `${h}p · Full HD`;
    if (h >= 720) return `${h}p · HD`;
    if (h >= 480) return `${h}p · SD`;
    return `${h}p`;
}

export function populateQuality({ heights, sizes, type, isDownloading }) {
    const prevValue = els.qualitySelect.value;
    els.qualitySelect.innerHTML = '';

    if (type === 'audio') {
        const opt = document.createElement('option');
        opt.value = 'audio';
        const size = sizes.audio;
        opt.textContent = size > 0
            ? `Аудио · ~${fmtBytes(size)}`
            : 'Аудио · лучшее качество';
        els.qualitySelect.appendChild(opt);
        els.qualitySelect.value = 'audio';
        els.qualitySelect.disabled = isDownloading;
        return;
    }

    const list = heights.length > 0 ? heights : DEFAULT_HEIGHTS;
    for (const h of list) {
        const opt = document.createElement('option');
        opt.value = `${h}p`;
        let label = formatQualityLabel(h);
        const size = sizes[`${h}p`];
        if (size > 0) label += ` · ~${fmtBytes(size)}`;
        opt.textContent = label;
        els.qualitySelect.appendChild(opt);
    }

    const available = list.map((h) => `${h}p`);
    els.qualitySelect.value = available.includes(prevValue) ? prevValue : available[0];
    els.qualitySelect.disabled = isDownloading;
}

export function setQualityLoading() {
    els.qualitySelect.innerHTML = '<option>Определение качеств…</option>';
    els.qualitySelect.disabled = true;
}