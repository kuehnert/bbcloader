// Which version is running, and is there a newer one? The image is built by GitHub Actions for every push
// (see .github/workflows/docker.yml) and tagged with the commit, so the running commit can be compared with
// the newest commit of its branch, and the registry can be asked whether the image for it exists yet.
// Updating itself is not done here: Dockhand (auto-update of the container) or docker compose pull does that.
const sha = process.env.BUILD_SHA || null;
const ref = process.env.BUILD_REF || 'master';
const repo = process.env.BUILD_REPO || 'kuehnert/bbcloader';

const state = { lastCheckAt: null, ok: null, error: null, latestSha: null, latestDate: null, imageReady: null };

const imageReady = async (commit) => {
  const tokenRes = await fetch(`https://ghcr.io/token?service=ghcr.io&scope=repository:${repo}:pull`, { signal: AbortSignal.timeout(15000) });
  if (!tokenRes.ok) throw new Error(`ghcr.io Token: HTTP ${tokenRes.status}`);
  const { token } = await tokenRes.json();
  const res = await fetch(`https://ghcr.io/v2/${repo}/manifests/sha-${commit.slice(0, 7)}`, {
    method: 'HEAD',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.oci.image.index.v1+json, application/vnd.docker.distribution.manifest.v2+json, application/vnd.oci.image.manifest.v1+json',
    },
    signal: AbortSignal.timeout(15000),
  });
  if (res.status === 404) return false;
  if (!res.ok) throw new Error(`ghcr.io Manifest: HTTP ${res.status}`);
  return true;
};

const check = async () => {
  try {
    const res = await fetch(`https://api.github.com/repos/${repo}/commits/${encodeURIComponent(ref)}`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'bbcloader' },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error(`GitHub: HTTP ${res.status}${res.status === 404 ? ' (Repository privat oder Branch gelöscht?)' : ''}`);
    const commit = await res.json();
    state.latestSha = commit.sha;
    state.latestDate = commit.commit?.committer?.date || null;
    state.imageReady = await imageReady(commit.sha);
    state.ok = true;
    state.error = null;
  } catch (error) {
    state.ok = false;
    state.error = error.cause?.code ? `${error.message} (${error.cause.code})` : error.message;
  }
  state.lastCheckAt = Date.now();
  return status();
};

const status = () => ({
  version: sha,
  ref,
  ...state,
  updateAvailable: sha && state.latestSha ? sha !== state.latestSha : null,
});

const start = () => {
  setTimeout(check, 30 * 1000);
  setInterval(check, 15 * 60 * 1000);
};

module.exports = { check, status, start };
