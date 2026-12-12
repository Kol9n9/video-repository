import { els } from './dom.js';

export function setStatus(text, icon = 'fa-hourglass-start', mode = '') {
    els.statusText.className = 'status' + (mode ? ' ' + mode : '');
    els.statusText.innerHTML = `<i class="fas ${icon}"></i> ${text}`;
}

export function setProgress(percent) {
    const clamped = Math.max(0, Math.min(100, percent));
    els.progressFill.style.width = `${clamped}%`;
    els.percentText.textContent = `${clamped.toFixed(1)}%`;
}

export function resetProgressUI() {
    setProgress(0);
    els.progressFill.classList.remove('done', 'error');
    setStatus('Ожидание', 'fa-hourglass-start');
    els.metaSize.innerHTML = '<i class="fas fa-download"></i> — / —';
    els.metaEta.innerHTML = '<i class="fas fa-clock"></i> —';
    els.metaSpeed.innerHTML = '<i class="fas fa-tachometer-alt"></i> —';
}

export function setBusy(busy) {
    els.downloadBtn.disabled = busy;
    els.cancelBtn.disabled = !busy;
    els.browseBtn.disabled = busy;
    els.pasteBtn.disabled = busy;
    els.typeSegmented
        .querySelectorAll('button')
        .forEach((b) => (b.disabled = busy));
}