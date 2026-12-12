import { App } from './js/app.js';
import { resetProgressUI } from './js/ui.js';
import { populateQuality } from './js/quality.js';

document.addEventListener('DOMContentLoaded', () => {
    resetProgressUI();
    populateQuality({ heights: [], sizes: {}, type: 'video', isDownloading: false });
    document.getElementById('cancel-btn').disabled = true;
    const app = new App();
    app.init();
});