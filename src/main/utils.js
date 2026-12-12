function parseNum(v) {
    if (v === null || v === undefined) return 0;
    const s = String(v).trim();
    if (!s || s === 'NA' || s === 'N/A' || s === 'None') return 0;
    const n = parseFloat(s);
    return Number.isNaN(n) ? 0 : n;
}

const SIZE_UNITS = {
    B: 1,
    KB: 1024, KIB: 1024,
    MB: 1024 ** 2, MIB: 1024 ** 2,
    GB: 1024 ** 3, GIB: 1024 ** 3,
    TB: 1024 ** 4, TIB: 1024 ** 4,
};

function parseSizeString(str) {
    if (!str) return 0;
    const up = str.trim().toUpperCase();
    if (up.includes('UNKNOWN')) return 0;
    const m = up.match(/([\d.]+)\s*([KMGT]?I?B)/);
    if (!m) return 0;
    return parseFloat(m[1]) * (SIZE_UNITS[m[2]] || 0);
}

function parseSpeedString(str) {
    if (!str) return 0;
    return parseSizeString(str.replace(/\/s/i, '').trim());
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

module.exports = {
    parseNum,
    parseSizeString,
    parseSpeedString,
    formatBytes,
    formatTime,
};