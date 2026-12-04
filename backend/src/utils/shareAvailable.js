const fs = require('fs-extra');
const _ = require('lodash');

function getEnv() {
  const { MEDIA_PATH, NAS_HOST, NAS_SHARE } = process.env;
  const mediaSource = MEDIA_PATH || (NAS_HOST && NAS_SHARE ? `//${NAS_HOST}/${NAS_SHARE}` : undefined);
  return {
    ..._.pick(process.env, 'NODE_ENV', 'DOWNLOAD_DIR', 'DESTINATION_TV', 'DESTINATION_MOVIES', 'REQUIRE_COUNTRY'),
    ...(mediaSource ? { '/media (NAS)': mediaSource } : {}),
  };
}

const writable = (dir) => {
  try {
    fs.accessSync(dir, fs.constants.W_OK);
    return true;
  } catch (error) {
    return false;
  }
};

function shareAvailable() {
  const { DOWNLOAD_DIR, DESTINATION_MOVIES, DESTINATION_TV } = process.env;
  return [DOWNLOAD_DIR, DESTINATION_MOVIES, DESTINATION_TV].every((dir) => dir && writable(dir));
}

module.exports = { shareAvailable, getEnv };
