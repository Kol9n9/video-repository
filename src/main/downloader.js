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

    let info;
    let subprocess;
    let timer;

    try {
      subprocess = this.ytdlp.exec(url, {
        dumpSingleJson: true,
        noWarnings: true,
        noPlaylist: true,
        jsRuntimes: 'node', // <-- ВАЖНО: исправляет нехватку форматов на YouTube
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

      info = typeof result.stdout === 'string' ? JSON.parse(result.stdout) : result.stdout;
    } catch (err) {
      if (timer) clearTimeout(timer);
      throw new Error(err.message || 'Не удалось получить информацию о видео');
    }

    return this._parseFormatsInfo(info);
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

  _parseFormatsInfo(info) {
    const formats = Array.isArray(info.formats) ? info.formats : [];
    const duration = info.duration || 0;

    const getSize = (f) => {
      if (!f) return 0;
      let size = f.filesize || f.filesize_approx || 0;
      if (size === 0 && duration > 0) {
        const bitrate = f.tbr || f.vbr || f.abr || 0;
        if (bitrate > 0) size = (bitrate * 1000 * duration) / 8;
      }
      return Math.round(size);
    };

    // Приоритеты кодеков (так же, как выбирает yt-dlp)
    const videoCodecScore = (vcodec) => {
      if (!vcodec) return 0;
      if (vcodec.startsWith('av01')) return 4;
      if (vcodec.startsWith('vp9') || vcodec.startsWith('vp09')) return 3;
      if (vcodec.startsWith('avc1')) return 2;
      return 1;
    };

    const audioCodecScore = (acodec) => {
      if (!acodec) return 0;
      if (acodec.startsWith('opus')) return 3;
      if (acodec.startsWith('mp4a') || acodec.startsWith('aac')) return 2;
      return 1;
    };

    const audioFormats = formats.filter(f => f.acodec !== 'none' && f.vcodec === 'none');
    const bestAudio = audioFormats.sort((a, b) => {
      const scoreA = audioCodecScore(a.acodec);
      const scoreB = audioCodecScore(b.acodec);
      if (scoreA !== scoreB) return scoreB - scoreA;
      return (b.abr || 0) - (a.abr || 0);
    })[0];

    const sizes = {};
    const formatIds = {};

    sizes['audio'] = getSize(bestAudio);
    formatIds['audio'] = bestAudio ? bestAudio.format_id : 'bestaudio';

    const heights = [...new Set(formats.filter(f => f.height > 0).map(f => f.height))].sort((a, b) => b - a);
    if (heights.length === 0 && info.height) heights.push(info.height);

    for (const h of heights) {
      // 1. Muxed (видео+аудио) — для VK
      const muxed = formats
        .filter(f => f.height === h && f.vcodec !== 'none' && f.acodec !== 'none')
        .sort((a, b) => getSize(b) - getSize(a))[0];

      if (muxed) {
        sizes[`${h}p`] = getSize(muxed);
        formatIds[`${h}p`] = muxed.format_id;
        continue;
      }

      // 2. Video + Audio (для YouTube) — сортируем так же, как yt-dlp
      const videoFormats = formats.filter(f => f.height === h && f.vcodec !== 'none' && f.acodec === 'none');
      const bestVideo = videoFormats.sort((a, b) => {
        const scoreA = videoCodecScore(a.vcodec);
        const scoreB = videoCodecScore(b.vcodec);
        if (scoreA !== scoreB) return scoreB - scoreA;
        const fpsA = a.fps || 0;
        const fpsB = b.fps || 0;
        if (fpsA !== fpsB) return fpsB - fpsA;
        return (b.tbr || 0) - (a.tbr || 0);
      })[0];

      if (bestVideo && bestAudio) {
        sizes[`${h}p`] = getSize(bestVideo) + getSize(bestAudio);
        formatIds[`${h}p`] = `${bestVideo.format_id}+${bestAudio.format_id}`;
      } else if (bestVideo) {
        sizes[`${h}p`] = getSize(bestVideo);
        formatIds[`${h}p`] = bestVideo.format_id;
      } else {
        sizes[`${h}p`] = 0;
        formatIds[`${h}p`] = `bestvideo[height<=${h}]+bestaudio/best[height<=${h}]`;
      }
    }

    return { heights, sizes, formatIds };
  }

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
}

module.exports = { Downloader };