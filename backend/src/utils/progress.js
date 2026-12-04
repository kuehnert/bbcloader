// Progress of the current download, shown in the web UI.
// phase: download | merge | move
let state = null;

const num = (v) => (v === undefined || v === null || v === 'NA' || v === 'None' || v === '' ? null : Number(v));

const progress = {
  get: () => state,

  start: () => {
    state = { phase: 'download', stream: null, streams: {}, downloadedBytes: 0, totalBytes: null, percent: null, speed: null, eta: null, updatedAt: Date.now() };
  },

  clear: () => {
    state = null;
  },

  // One line from yt-dlp's --progress-template (see PROGRESS_TEMPLATE)
  ytdlpLine: (line) => {
    if (!state) return;
    const [, formatId, vcodec, downloaded, total, estimate, speed, eta, fragIndex, fragCount, acodec] = line.trim().split('|');
    // Subtitles, thumbnails etc. have no codecs: they are tiny and would show 100 % at once
    const missing = (v) => !v || v === 'NA' || v === 'None';
    if (missing(vcodec) && missing(acodec)) return;
    const d = num(downloaded) || 0;
    let t = num(total) || num(estimate);
    // HLS without size information: estimate from the fragments
    const fi = num(fragIndex);
    const fc = num(fragCount);
    if (!t && fi && fc && d) t = (d / fi) * fc;

    state.streams[formatId] = { downloaded: d, total: t };
    state.stream = vcodec && vcodec !== 'none' ? 'video' : 'audio';
    const streams = Object.values(state.streams);
    state.downloadedBytes = streams.reduce((s, x) => s + (x.downloaded || 0), 0);
    const knownTotal = streams.every((x) => x.total);
    state.totalBytes = knownTotal ? streams.reduce((s, x) => s + x.total, 0) : null;
    // Video without sound: the audio track follows as a separate download. Until it starts,
    // reserve about 3 % for it, so the bar doesn't hit 100 % and jump back.
    if (state.totalBytes && streams.length === 1 && state.stream === 'video' && acodec === 'none') {
      state.totalBytes = Math.round(state.totalBytes * 1.03);
    }
    const percent = state.totalBytes ? Math.min(100, (state.downloadedBytes / state.totalBytes) * 100) : null;
    // estimates change while a stream downloads: don't go backwards within the same stream
    const sameStream = state.lastFormat === formatId;
    state.lastFormat = formatId;
    state.percent = percent == null ? null : sameStream ? Math.max(state.percent || 0, percent) : percent;
    state.speed = num(speed);
    state.eta = num(eta);
    state.updatedAt = Date.now();
  },

  phase: (phase, extra = {}) => {
    if (!state) return;
    Object.assign(state, { phase, percent: null, speed: null, eta: null, updatedAt: Date.now() }, extra);
  },

  // Copying onto the NAS
  copy: (copied, total, startedAt) => {
    if (!state) return;
    const secs = (Date.now() - startedAt) / 1000;
    const speed = secs > 0 ? copied / secs : null;
    Object.assign(state, {
      phase: 'move',
      downloadedBytes: copied,
      totalBytes: total,
      percent: total ? (copied / total) * 100 : null,
      speed,
      eta: speed ? (total - copied) / speed : null,
      updatedAt: Date.now(),
    });
  },
};

// Machine readable progress lines from yt-dlp, prefixed so they can be told apart from other output
progress.PROGRESS_TEMPLATE =
  'download:BBCPROG|%(info.format_id)s|%(info.vcodec)s|%(progress.downloaded_bytes)s|%(progress.total_bytes)s|%(progress.total_bytes_estimate)s|%(progress.speed)s|%(progress.eta)s|%(progress.fragment_index)s|%(progress.fragment_count)s|%(info.acodec)s';

module.exports = progress;
