const fs = require('fs-extra');
const path = require('path');
const { spawn } = require('child_process');
const moveVideo = require('./moveVideo');
const ttml2ass = require('./ttml2ass');

const runYtDlp = (args) => new Promise((resolve, reject) => {
  const bin = process.env.YTDLP_BIN || 'yt-dlp';
  console.log(`Download started: ${bin} ${args.join(' ')}`);
  const child = spawn(bin, args, { stdio: ['ignore', 'inherit', 'pipe'] });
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
    '--no-progress',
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

  console.log('Moving video...');
  await moveVideo(DOWNLOAD_DIR, finalDestination, video.filename, 'mp4', targetName);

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
};

module.exports = downloadVideo;
