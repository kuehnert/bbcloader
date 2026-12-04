#!/bin/sh
set -e

# yt-dlp has to keep up with changes on the BBC website, so update it on every start
if [ "$YTDLP_AUTO_UPDATE" = "true" ]; then
  "$YTDLP_BIN" -U || echo "yt-dlp update failed, continuing with installed version"
fi

# Create destination folders on the share if the share is mounted
for dir in "$DESTINATION_TV" "$DESTINATION_MOVIES" "$DOWNLOAD_DIR"; do
  mkdir -p "$dir" 2>/dev/null || echo "WARNING: cannot create $dir"
done

exec "$@"
