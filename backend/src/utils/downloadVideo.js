const fs = require('fs-extra');
const path = require('path');
const { spawn } = require('child_process');
const moveVideo = require('./moveVideo');
const ttml2ass = require('./ttml2ass');
const progress = require('./progress');

const runYtDlp = (args) => new Promise((resolve, reject) => {
  const bin = process.env.YTDLP_BIN || 'yt-dlp';
  console.log(`Download started: ${bin} ${args.join(' ')}`);
  const child = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });

  // the last lines of output (without progress), saved with the download if it fails
  const tail = [];
  const remember = (line) => {
    tail.push(line.length > 500 ? `${line.slice(0, 500)}…` : line);
    if (tail.length > 40) tail.shift();
  };

  // stdout: progress lines go to the UI, everything else to the log
  let buffer = '';
  let lastLogged = 0;
  child.stdout.on('data', (chunk) => {
    buffer += chunk;
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop();
    for (const line of lines) {
      if (line.startsWith('BBCPROG|')) {
        progress.ytdlpLine(line);
        const p = progress.get();
        if (p && Date.now() - lastLogged > 30000) {
          lastLogged = Date.now();
          console.log(`Progress: ${p.percent != null ? p.percent.toFixed(1) : '?'} % of ${p.totalBytes ? (p.totalBytes / 1e6).toFixed(0) : '?'} MB`);
        }
      } else if (line.trim()) {
        if (/^\[(Merger|FixupM3u8|VideoConvertor|VideoRemuxer)\]/.test(line)) progress.phase('merge');
        remember(line);
        console.log(line);
      }
    }
  });

  let errBuffer = '';
  child.stderr.on('data', (chunk) => {
    process.stderr.write(chunk);
    errBuffer += chunk;
    const lines = errBuffer.split(/\r?\n/);
    errBuffer = lines.pop();
    lines.filter((l) => l.trim()).forEach(remember);
  });
  child.on('error', (error) => {
    error.message = `yt-dlp konnte nicht gestartet werden: ${error.message}`;
    reject(error);
  });
  child.on('close', (code, signal) => {
    if (errBuffer.trim()) remember(errBuffer);
    if (code === 0) return resolve();
    // yt-dlp's own "ERROR: ..." line says most, otherwise the last line of output
    const errorLine = [...tail].reverse().find((l) => /^ERROR:/.test(l)) || tail[tail.length - 1] || '';
    const how = signal ? `wurde beendet (${signal})` : `ist mit Code ${code} abgebrochen`;
    const error = new Error(`yt-dlp ${how}${errorLine ? `: ${errorLine.replace(/^ERROR:\s*/, '')}` : ''}`);
    error.log = tail;
    reject(error);
  });
});

// Downloads a video into DOWNLOAD_DIR, converts subtitles and moves everything onto the share.
// Container of the finished video. MKV by default: BBC streams have timestamp/AAC quirks that
// MP4 needs an extra fix-up pass for (a full temporary copy); MKV takes them as they are.
const videoFormat = () => (process.env.VIDEO_FORMAT || 'mkv').toLowerCase().replace(/^\./, '');
const VIDEO_EXTS = ['mkv', 'mp4', 'webm', 'm4v'];

const downloadVideo = async (video) => {
  const { DOWNLOAD_DIR, DESTINATION_MOVIES, DESTINATION_TV } = process.env;
  const extraArgs = (process.env.YTDLP_ARGS || '').split(' ').filter(Boolean);
  const format = videoFormat();

  await runYtDlp([
    '--newline',
    '--progress-template', progress.PROGRESS_TEMPLATE,
    '--no-playlist',
    '--sub-langs', 'en',
    '--write-subs',
    '--sub-format', 'ttml/best',
    '--merge-output-format', format,
    '--remux-video', format,
    '--embed-metadata',
    '--output', path.join(DOWNLOAD_DIR, `${video.filename}.%(ext)s`),
    ...extraArgs,
    video.url,
  ]);

  const finalDestination = path.join(video.isFilm ? DESTINATION_MOVIES : DESTINATION_TV, video.programme);

  const targetName = moveVideo.uniqueName(finalDestination, video.filename);
  if (targetName !== video.filename) {
    console.log(`'${video.filename}' already exists on the share, saving as '${targetName}'`);
  }

  // normally the requested format, but take whatever video file yt-dlp produced
  const ext = [format, ...VIDEO_EXTS].find((e) => fs.existsSync(path.join(DOWNLOAD_DIR, `${video.filename}.${e}`)));
  if (!ext) throw new Error(`yt-dlp hat keine Videodatei ${video.filename}.${format} erzeugt`);
  const videoFile = path.join(DOWNLOAD_DIR, `${video.filename}.${ext}`);
  const { size: fileSize } = await fs.stat(videoFile);
  progress.phase('move', { downloadedBytes: 0, totalBytes: fileSize });

  console.log(`Moving video (${(fileSize / 1e6).toFixed(0)} MB)...`);
  const startedAt = Date.now();
  await moveVideo(DOWNLOAD_DIR, finalDestination, video.filename, ext, targetName, (copied, total) => progress.copy(copied, total, startedAt));

  // Convert TTML subtitles to ASS, then move all subtitle files
  const subFile = path.join(DOWNLOAD_DIR, `${video.filename}.en.ttml`);
  if (fs.existsSync(subFile)) {
    try {
      console.log('Converting TTML to ASS');
      const ass = ttml2ass(fs.readFileSync(subFile).toString(), video.filename);
      fs.writeFileSync(path.join(DOWNLOAD_DIR, `${video.filename}.en.ass`), ass);
    } catch (error) {
      console.error('Error converting subtitles:', error.message);
    }
  }

  for (const ext of ['en.ttml', 'en.ass', 'en.srt', 'en.vtt']) {
    if (fs.existsSync(path.join(DOWNLOAD_DIR, `${video.filename}.${ext}`))) {
      await moveVideo(DOWNLOAD_DIR, finalDestination, video.filename, ext, targetName);
    }
  }

  console.log(`DOWNLOADED ${video.url} -> ${path.join(finalDestination, targetName)}`);
  return { fileSize, path: path.join(finalDestination, `${targetName}.${ext}`) };
};

module.exports = downloadVideo;
