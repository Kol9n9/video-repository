const path = require('path');
const { EventEmitter } = require('events');
const {
    parseSizeString,
    parseSpeedString,
    formatBytes,
    formatTime,
} = require('./utils');

const PROGRESS_LINE_RE = /\[download\]\s+([\d.]+)%\s+of\s+~?\s*([\d.]+\s*[A-Za-z]+)\s+(?:at|in)\s+([\d.]+\s*[A-Za-z/]+|Unknown\s*[A-Za-z/]+)(?:\s+ETA\s+([\d:]+|Unknown))?/i;

let idCounter = 0;

class DownloadJob extends EventEmitter {
    constructor({ url, type, quality, downloadDir, estimatedTotalSize, ytdlp, ffmpegPath }) {
        super();
        this.id = `dl_${++idCounter}_${Date.now()}`;
        this.url = url;
        this.type = type;
        this.quality = quality;
        this.downloadDir = downloadDir;
        this.ytdlp = ytdlp;
        this.ffmpegPath = ffmpegPath;

        this.cancelled = false;
        this.subprocess = null;

        this.state = {
            totalEstimatedSize: estimatedTotalSize || 0,
            completedBytes: 0,
            currentFile: null,
            currentFileBytes: 0,
            currentFileTotal: 0,
            maxTotal: 0,
        };
    }

    start() {
        try {
            this.subprocess = this.ytdlp.exec(this.url, this._buildFlags());
        } catch (err) {
            process.nextTick(() => this.emit('error', err));
            return this;
        }

        let buffer = '';
        const onData = (chunk) => {
            buffer += chunk.toString();
            const lines = buffer.split(/[\r\n]+/);
            buffer = lines.pop() || '';
            for (const line of lines) this._handleLine(line.trim());
        };

        this.subprocess.stdout.on('data', onData);
        this.subprocess.stderr.on('data', onData);

        this._waitForCompletion();
        return this;
    }

    cancel() {
        this.cancelled = true;
        try { this.subprocess?.kill('SIGKILL'); } catch (_) { /* ignore */ }
    }

    // ---------------------------------------------------------------------------

    _buildFlags() {
        const flags = {
            output: path.join(this.downloadDir, '%(title)s.%(ext)s'),
            noWarnings: true,
            newline: true,
            progress: true,
            ffmpegLocation: this.ffmpegPath,
        };

        if (this.type === 'audio') {
            Object.assign(flags, {
                extractAudio: true,
                audioFormat: 'mp3',
                audioQuality: '0',
            });
        } else {
            const h = String(this.quality).replace(/p$/, '');
            flags.format = `bestvideo[height<=${h}]+bestaudio/best[height<=${h}]`;
            flags.mergeOutputFormat = 'mp4';
        }

        return flags;
    }

    _waitForCompletion() {
        (async () => {
            try {
                await this.subprocess;
                this.emit(this.cancelled ? 'cancelled' : 'completed');
            } catch (err) {
                if (this.cancelled) {
                    this.emit('cancelled');
                } else {
                    const message = err?.shortMessage || err?.message || 'yt-dlp error';
                    this.emit('error', new Error(message));
                }
            }
        })();
    }

    _handleLine(line) {
        if (!line) return;

        if (line.startsWith('[download] Destination:')) {
            if (this.state.currentFile) {
                this.state.completedBytes +=
                    this.state.currentFileTotal || this.state.currentFileBytes;
            }
            this.state.currentFile = line.replace('[download] Destination:', '').trim();
            this.state.currentFileBytes = 0;
            this.state.currentFileTotal = 0;
            return;
        }

        const m = line.match(PROGRESS_LINE_RE);
        if (!m) return;

        this._emitProgress({
            percent: parseFloat(m[1]),
            totalBytes: parseSizeString(m[2]),
            speed: parseSpeedString(m[3]),
            etaStr: m[4],
        });
    }

    _emitProgress({ percent, totalBytes, speed, etaStr }) {
        const currentBytes = totalBytes * (percent / 100);

        this.state.currentFileTotal = totalBytes;
        this.state.currentFileBytes = currentBytes;

        const sum = this.state.completedBytes + totalBytes;
        if (sum > this.state.totalEstimatedSize) this.state.totalEstimatedSize = sum;
        if (this.state.totalEstimatedSize > this.state.maxTotal) {
            this.state.maxTotal = this.state.totalEstimatedSize;
        }

        let total = this.state.maxTotal;
        let size = this.state.completedBytes + currentBytes;
        if (size > total) total = size;

        let finalPercent = total > 0 ? (size / total) * 100 : percent;
        if (finalPercent > 100) finalPercent = 100;

        let eta = null;
        if (speed > 0 && total > size) {
            eta = formatTime(Math.ceil((total - size) / speed));
        } else if (etaStr && etaStr.toUpperCase() !== 'UNKNOWN') {
            eta = etaStr;
        }

        this.emit('progress', {
            percent: finalPercent,
            size,
            totalSize: total,
            speed: speed > 0 ? formatBytes(speed) + '/s' : null,
            eta,
        });
    }
}

module.exports = { DownloadJob };