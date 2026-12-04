const fs = require('fs-extra');
const path = require('path');

// Moves a file from the local download directory onto the share.
// fs.move falls back to copy + delete when crossing file systems (e.g. onto a Samba mount).
const moveVideo = async (sourceDir, destination, filename, ext) => {
  await fs.ensureDir(destination);
  const fromFile = path.join(sourceDir, `${filename}.${ext}`);
  const toFile = path.join(destination, `${filename}.${ext}`);
  await fs.move(fromFile, toFile, { overwrite: true });
  console.log('Moved file', fromFile, '->', toFile);
};

module.exports = moveVideo;
