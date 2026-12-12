const { create: createYoutubeDl } = require('youtube-dl-exec');
const { DownloadJob } = require('./download-job');
const { getYtDlpPath, getFfmpegPath } = require('./paths');

const FETCH_FORMATS_TIMEOUT_MS = 25_000;

class Downloader {
    constructor() {
        this.ytdlp = createYoutubeDl(getYtDlpPath());
        this.ffmpegPath = getFfmpegPath();
        this.jobs = new Map();
    }

    async fetchFormats(url) {
        if (!url || !/^https?:\/\//i.test(url)) {
            throw new Error('Некорректная ссылка');
        }

        let subprocess;
        let timer;

        try {
            subprocess = this.ytdlp.exec(url, {
                dumpSingleJson: true,
                noWarnings: true,
                noPlaylist: true,
            });

            const timeoutPromise = new Promise((_, reject) => {
                timer = setTimeout(() => {
                    this._killProcess(subprocess);
                    reject(new Error('Превышено время ожидания (25 сек)'));
                }, FETCH_FORMATS_TIMEOUT_MS);
            });

            const result = await Promise.race([subprocess, timeoutPromise]);
            clearTimeout(timer);
            timer = null;

            let info = result.stdout;
            if (typeof info === 'string') info = JSON.parse(info);

            return this._parseFormatsInfo(info);
        } finally {
            if (timer) clearTimeout(timer);
        }
    }

    createJob(payload, downloadDir) {
        const job = new DownloadJob({
            ...payload,
            downloadDir,
            ytdlp: this.ytdlp,
            ffmpegPath: this.ffmpegPath,
        });

        this.jobs.set(job.id, job);
        const cleanup = () => this.jobs.delete(job.id);
        job.once('completed', cleanup);
        job.once('cancelled', cleanup);
        job.once('error', cleanup);

        return job;
    }

    cancelJob(id) {
        const job = this.jobs.get(id);
        if (!job) return false;
        job.cancel();
        return true;
    }

    killAll() {
        for (const job of this.jobs.values()) job.cancel();
        this.jobs.clear();
    }

    // ---------------------------------------------------------------------------

    _killProcess(subprocess) {
        try {
            if (process.platform === 'win32') {
                require('child_process').execSync(
                    `taskkill /pid ${subprocess.pid} /T /F`,
                    { stdio: 'ignore' }
                );
            } else {
                subprocess.kill('SIGKILL');
            }
        } catch (_) { /* ignore */ }
    }

    _parseFormatsInfo(info) {
        const formats = Array.isArray(info.formats) ? info.formats : [];

        const heightSet = new Set();
        for (const f of formats) {
            if (f.height > 0) heightSet.add(f.height);
        }
        if (heightSet.size === 0 && info.height) heightSet.add(info.height);
        const heights = Array.from(heightSet).sort((a, b) => b - a);

        const audioFormats = formats.filter(
            (f) => f.acodec !== 'none' && f.vcodec === 'none'
        );
        const bestAudio = audioFormats.sort((a, b) => (b.abr || 0) - (a.abr || 0))[0];
        const audioSize = bestAudio
            ? bestAudio.filesize || bestAudio.filesize_approx || 0
            : 0;

        const sizes = { audio: audioSize };
        for (const h of heights) {
            const videoFormats = formats.filter(
                (f) => f.height === h && f.vcodec !== 'none'
            );
            const best = videoFormats.sort(
                (a, b) =>
                    (b.filesize || b.filesize_approx || 0) -
                    (a.filesize || a.filesize_approx || 0)
            )[0];
            sizes[`${h}p`] = (best?.filesize || best?.filesize_approx || 0) + audioSize;
        }

        return { heights, sizes };
    }
}

module.exports = { Downloader };