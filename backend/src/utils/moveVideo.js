const fs = require('fs-extra');
const path = require('path');
const { pipeline } = require('stream/promises');

// Copies with progress callback. Writes to "<name>.part" first and renames it at the end,
// so Plex never picks up a half copied file.
const copyWithProgress = async (fromFile, toFile, onProgress) => {
  const { size } = await fs.stat(fromFile);
  const partFile = `${toFile}.part`;
  let copied = 0;
  let last = 0;
  const reader = fs.createReadStream(fromFile, { highWaterMark: 4 * 1024 * 1024 });
  reader.on('data', (chunk) => {
    copied += chunk.length;
    if (onProgress && Date.now() - last > 500) {
      last = Date.now();
      onProgress(copied, size);
    }
  });
  try {
    await pipeline(reader, fs.createWriteStream(partFile));
    await fs.rename(partFile, toFile);
  } catch (error) {
    await fs.remove(partFile).catch(() => {});
    throw error;
  }
  if (onProgress) onProgress(size, size);
};

// Moves a file from the local download directory onto the share.
// Existing files are never overwritten: targetName gets a suffix instead (see uniqueName).
const moveVideo = async (sourceDir, destination, filename, ext, targetName = filename, onProgress = null) => {
  await fs.ensureDir(destination);
  const fromFile = path.join(sourceDir, `${filename}.${ext}`);
  const toFile = path.join(destination, `${targetName}.${ext}`);
  if (await fs.pathExists(toFile)) throw new Error(`${toFile} already exists`);

  try {
    await fs.rename(fromFile, toFile); // same file system: instant
  } catch (error) {
    if (error.code !== 'EXDEV') throw error;
    await copyWithProgress(fromFile, toFile, onProgress);
    await fs.remove(fromFile);
  }
  console.log('Moved file', fromFile, '->', toFile);
};

// "Name" -> "Name (BBC)" -> "Name (BBC 2)" ... until no video with that name exists (in any format)
const VIDEO_EXTS = ['mkv', 'mp4', 'webm', 'm4v', 'avi'];
const exists = (destination, name) => VIDEO_EXTS.some((ext) => fs.existsSync(path.join(destination, `${name}.${ext}`)));
const uniqueName = (destination, filename) => {
  let name = filename;
  for (let i = 1; exists(destination, name); i += 1) {
    name = `${filename} (BBC${i > 1 ? ` ${i}` : ''})`;
  }
  return name;
};

moveVideo.uniqueName = uniqueName;
moveVideo.copyWithProgress = copyWithProgress;

module.exports = moveVideo;
