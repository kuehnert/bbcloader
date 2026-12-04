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
        console.log(line);
      }
    }
  });

  let stderr = '';
  child.stderr.on('data', (chunk) => {
    stderr += chunk;
    process.stderr.write(chunk);
  });
  child.on('error', reject);
  child.on('close', (code) => {
    if (code === 0) resolve();
    else reject(new Error(`yt-dlp exited with code ${code}: ${stderr.trim().split('\n').pop() || ''}`));
  });
});

// Downloads a video into DOWNLOAD_DIR, converts subtitles and moves everything onto the share.
const downloadVideo = async (video) => {
  const { DOWNLOAD_DIR, DESTINATION_MOVIES, DESTINATION_TV } = process.env;
  const extraArgs = (process.env.YTDLP_ARGS || '').split(' ').filter(Boolean);

  await runYtDlp([
    '--newline',
    '--progress-template', progress.PROGRESS_TEMPLATE,
    '--no-playlist',
    '--sub-langs', 'en',
    '--write-subs',
    '--sub-format', 'ttml/best',
    '--merge-output-format', 'mp4',
    '--output', path.join(DOWNLOAD_DIR, `${video.filename}.%(ext)s`),
    ...extraArgs,
    video.url,
  ]);

  const finalDestination = path.join(video.isFilm ? DESTINATION_MOVIES : DESTINATION_TV, video.programme);

  const targetName = moveVideo.uniqueName(finalDestination, video.filename);
  if (targetName !== video.filename) {
    console.log(`'${video.filename}' already exists on the share, saving as '${targetName}'`);
  }

  const videoFile = path.join(DOWNLOAD_DIR, `${video.filename}.mp4`);
  const { size: fileSize } = await fs.stat(videoFile);
  progress.phase('move', { downloadedBytes: 0, totalBytes: fileSize });

  console.log(`Moving video (${(fileSize / 1e6).toFixed(0)} MB)...`);
  const startedAt = Date.now();
  await moveVideo(DOWNLOAD_DIR, finalDestination, video.filename, 'mp4', targetName, (copied, total) => progress.copy(copied, total, startedAt));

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
  return { fileSize, path: path.join(finalDestination, `${targetName}.mp4`) };
};

module.exports = downloadVideo;
