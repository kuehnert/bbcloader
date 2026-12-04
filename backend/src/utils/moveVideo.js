const fs = require('fs-extra');
const path = require('path');

// Moves a file from the local download directory onto the share.
// fs.move falls back to copy + delete when crossing file systems (e.g. onto a Samba mount).
// Existing files are never overwritten: targetName gets a suffix instead (see uniqueName).
const moveVideo = async (sourceDir, destination, filename, ext, targetName = filename) => {
  await fs.ensureDir(destination);
  const fromFile = path.join(sourceDir, `${filename}.${ext}`);
  const toFile = path.join(destination, `${targetName}.${ext}`);
  await fs.move(fromFile, toFile, { overwrite: false });
  console.log('Moved file', fromFile, '->', toFile);
};

// "Name" -> "Name (BBC)" -> "Name (BBC 2)" ... until no video with that name exists
const uniqueName = (destination, filename) => {
  let name = filename;
  for (let i = 1; fs.existsSync(path.join(destination, `${name}.mp4`)); i += 1) {
    name = `${filename} (BBC${i > 1 ? ` ${i}` : ''})`;
  }
  return name;
};

moveVideo.uniqueName = uniqueName;

module.exports = moveVideo;
