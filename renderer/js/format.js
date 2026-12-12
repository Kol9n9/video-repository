export function fmtBytes(bytes) {
    if (!bytes || bytes <= 0) return '—';
    if (bytes < 1024) return bytes + ' Б';
    if (bytes < 1024 ** 2) return (bytes / 1024).toFixed(1) + ' КБ';
    if (bytes < 1024 ** 3) return (bytes / 1024 ** 2).toFixed(1) + ' МБ';
    return (bytes / 1024 ** 3).toFixed(2) + ' ГБ';
}