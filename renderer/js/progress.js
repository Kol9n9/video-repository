import { els } from './dom.js';
import { setProgress } from './ui.js';
import { fmtBytes } from './format.js';

const UI_THROTTLE_MS = 100;

export class ProgressTracker {
    constructor() {
        this.reset();
    }

    reset() {
        this.maxTotal = 0;
        this.lastUpdate = 0;
    }

    apply(data) {
        if (data.totalSize > this.maxTotal) this.maxTotal = data.totalSize;

        const now = Date.now();
        if (now - this.lastUpdate < UI_THROTTLE_MS && data.percent < 100) return;
        this.lastUpdate = now;

        setProgress(data.percent);

        const displayTotal = Math.max(data.totalSize || 0, this.maxTotal);
        if (displayTotal > 0 || data.size > 0) {
            els.metaSize.innerHTML =
                `<i class="fas fa-download"></i> ${fmtBytes(data.size)} / ${fmtBytes(displayTotal)}`;
        }
        if (data.speed) {
            els.metaSpeed.innerHTML = `<i class="fas fa-tachometer-alt"></i> ${data.speed}`;
        }
        if (data.eta) {
            els.metaEta.innerHTML = `<i class="fas fa-clock"></i> Осталось ${data.eta}`;
        }
    }
}