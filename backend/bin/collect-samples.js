#!/usr/bin/env node
// Collects real BBC iPlayer (and optionally Plex / OMDb) responses for one or more programmes into
// files, so the parsing in the BBC-Loader can be checked against real data. No dependencies, Node 18+.
// Run it from a machine with a UK IP (or the VPN), otherwise the BBC may refuse some requests.
//
//   node backend/bin/collect-samples.js                      asks for a programme (ID, URL or search term)
//   node backend/bin/collect-samples.js p0abcdef             ID or iPlayer URL as argument
//   node backend/bin/collect-samples.js --search "thatcher"  search first, then pick
//   node backend/bin/collect-samples.js --groups p0abcdef    also the Box Set list (first 20 entries)
//   node backend/bin/collect-samples.js --films              the film category lists (which endpoint works?)
//
// Optional: PLEX_URL + PLEX_TOKEN (the matching Plex show and its episodes), OMDB_API_KEY, and
// TVDB_API_KEY (+ TVDB_PIN) for the TheTVDB search and episode list (numbers of specials).
// Keys are never written to the files. Output: ./bbc-samples/<id>-<name>/ plus _index.json there.
const fs = require('fs');
const path = require('path');
const readline = require('readline/promises');

const IBL = process.env.IBL_API_URL || 'https://ibl.api.bbci.co.uk/ibl/v1';
const WEB = process.env.BBC_WEB_URL || 'https://www.bbc.co.uk';
const OUT = process.env.OUT_DIR || path.join(process.cwd(), 'bbc-samples');
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const PAUSE = 400;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'x';
const redact = (url) => url.replace(/(apikey|X-Plex-Token)=[^&]+/gi, '$1=REDACTED');

// Saves one response and logs it in the index
const makeCollector = (dir, index = []) => {
  fs.mkdirSync(dir, { recursive: true });
  const save = async (name, url, { headers = {}, json = true } = {}) => {
    const entry = { file: name, url: redact(url) };
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA, ...headers }, signal: AbortSignal.timeout(45000), redirect: 'follow' });
      const body = await res.text();
      entry.status = res.status;
      entry.finalUrl = redact(res.url);
      entry.bytes = body.length;
      const text = json && res.ok ? tryPretty(body) : body;
      fs.writeFileSync(path.join(dir, name), text);
      console.log(`  ${res.ok ? 'ok ' : res.status} ${name} (${(body.length / 1024).toFixed(0)} KB)`);
      entry.body = body;
    } catch (error) {
      entry.error = error.cause?.code || error.message;
      console.log(`  ERR ${name}: ${entry.error}`);
    }
    const { body, ...rest } = entry;
    index.push(rest);
    await sleep(PAUSE);
    return body === undefined ? null : { status: entry.status, body };
  };
  const finish = () => fs.writeFileSync(path.join(dir, '_index.json'), JSON.stringify(index, null, 2));
  return { save, finish };
};

const tryPretty = (body) => {
  try {
    return JSON.stringify(JSON.parse(body), null, 2);
  } catch {
    return body;
  }
};
const parse = (res) => {
  try {
    return res && JSON.parse(res.body);
  } catch {
    return null;
  }
};

// "https://www.bbc.co.uk/iplayer/episodes/p0abcdef/name" or "p0abcdef" -> "p0abcdef"
const toId = (input) => {
  const m = String(input).match(/(?:episodes?|brand|programmes)\/([a-z0-9]{8})\b/i) || String(input).trim().match(/^([a-z]\w{7})$/i);
  return m ? m[1] : null;
};

const search = async (term) => {
  const q = encodeURIComponent(term);
  for (const url of [`${IBL}/new-search?q=${q}&rights=web&availability=available`, `${IBL}/search?q=${q}&rights=web&availability=available`]) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30000) });
      if (!res.ok) continue;
      const data = await res.json();
      const list = data.new_search?.results || data.search?.results || data.results || [];
      const found = list.map((r) => ({ id: r.tleo_id || r.id, title: r.title || r.editorial_title, subtitle: r.subtitle || r.synopses?.small || '' })).filter((r) => r.id);
      if (found.length) return found;
    } catch { /* try next */ }
  }
  return [];
};

const collectProgramme = async (id, { groups }) => {
  console.log(`\n=== ${id} ===`);
  // the first request tells us the name for the folder
  const tmp = makeCollector(path.join(OUT, `_tmp-${id}`));
  const info = await tmp.save('programme.json', `${IBL}/programmes/${id}?rights=web`);
  const name = parse(info)?.programmes?.[0]?.title || parse(info)?.programme?.title || id;
  const dir = path.join(OUT, `${id}-${slug(name)}`);
  fs.rmSync(dir, { recursive: true, force: true });
  tmp.finish();
  fs.renameSync(path.join(OUT, `_tmp-${id}`), dir);
  const { save, finish } = makeCollector(dir, JSON.parse(fs.readFileSync(path.join(dir, '_index.json'))));
  console.log(`  -> ${dir}`);

  // all episodes, page by page (what the BBC-Loader reads)
  const pages = [];
  for (let page = 1; page <= 10; page += 1) {
    const res = await save(`episodes-page${page}.json`, `${IBL}/programmes/${id}/episodes?rights=web&availability=available&per_page=200&page=${page}`);
    const data = parse(res)?.programme_episodes;
    if (!data) break;
    pages.push(...(data.elements || []));
    if ((data.elements || []).length < 200 || pages.length >= (data.count || 0)) break;
  }
  // the same without filters, to see unavailable and older episodes
  await save('episodes-unfiltered.json', `${IBL}/programmes/${id}/episodes?per_page=50`);
  await save('programme-children.json', `${IBL}/programmes/${id}/children?rights=web&per_page=50`);
  await save('programme-slices.json', `${IBL}/programmes/${id}/slices?rights=web`);

  // single episodes: first, last and a few in between (different titles often parse differently)
  const pick = [...new Set([0, 1, Math.floor(pages.length / 2), pages.length - 1].map((i) => pages[i]).filter(Boolean))];
  for (const e of pick) await save(`episode-${e.id}.json`, `${IBL}/episodes/${e.id}?rights=web`);
  // two with a special-looking subtitle (no "Series N") are the most interesting ones
  const odd = pages.filter((e) => !/^(Series|Season)\s+\d+/i.test(e.subtitle || '') && !pick.includes(e)).slice(0, 2);
  for (const e of odd) await save(`episode-${e.id}.json`, `${IBL}/episodes/${e.id}?rights=web`);

  // web pages the BBC-Loader scrapes today (episode list, film year)
  await save('web-episodes-page.html', `${WEB}/iplayer/episodes/${id}`, { json: false, headers: { 'Accept-Language': 'en-GB' } });
  if (pages[0]) await save(`web-episode-${pages[0].id}.html`, `${WEB}/iplayer/episode/${pages[0].id}`, { json: false, headers: { 'Accept-Language': 'en-GB' } });

  if (groups) await save('group-box-sets.json', `${IBL}/groups/p05pn9jr/episodes?rights=web&availability=available&initial_child_count=1&per_page=20&page=1`);

  await optionalPlex(name, save);
  await optionalOmdb(name, save);
  await optionalTvdb(name, save);
  finish();
  console.log(`  ${pages.length} episodes found.`);
};

const optionalPlex = async (title, save) => {
  const base = (process.env.PLEX_URL || '').replace(/\/$/, '');
  const token = process.env.PLEX_TOKEN;
  if (!base || !token) return console.log('  (Plex skipped: PLEX_URL / PLEX_TOKEN not set)');
  const h = { Accept: 'application/json', 'X-Plex-Token': token };
  const sections = parse(await save('plex-sections.json', `${base}/library/sections`, { headers: h }))?.MediaContainer?.Directory || [];
  for (const s of sections.filter((d) => d.type === 'show')) {
    const res = await save(`plex-show-${s.key}.json`, `${base}/library/sections/${s.key}/all?type=2&title=${encodeURIComponent(title)}`, { headers: h });
    const show = parse(res)?.MediaContainer?.Metadata?.[0];
    if (show) await save(`plex-episodes-${s.key}.json`, `${base}/library/metadata/${show.ratingKey}/allLeaves`, { headers: h });
  }
};

const optionalOmdb = async (title, save) => {
  if (!process.env.OMDB_API_KEY) return;
  await save('omdb.json', `https://www.omdbapi.com/?apikey=${process.env.OMDB_API_KEY}&t=${encodeURIComponent(title)}&type=series`);
};

// Which iBL endpoints list the films? (the BBC-Loader tries /categories/films/programmes and /episodes)
const probeFilms = async () => {
  console.log('\n=== Film-Kategorie ===');
  const { save, finish } = makeCollector(path.join(OUT, '_films'));
  const q = 'rights=web&availability=available&initial_child_count=1&per_page=20&page=1';
  await save('categories.json', `${IBL}/categories`);
  await save('category-films.json', `${IBL}/categories/films`);
  await save('category-films-programmes.json', `${IBL}/categories/films/programmes?${q}`);
  await save('category-films-episodes.json', `${IBL}/categories/films/episodes?${q}`);
  await save('category-films-highlights.json', `${IBL}/categories/films/highlights?rights=web`);
  finish();
};

const optionalTvdb = async (title, save) => {
  const key = (process.env.TVDB_API_KEY || '').trim();
  if (!key) return console.log('  (TheTVDB skipped: TVDB_API_KEY not set)');
  const base = 'https://api4.thetvdb.com/v4';
  let token;
  try {
    const res = await fetch(`${base}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apikey: key, ...(process.env.TVDB_PIN ? { pin: process.env.TVDB_PIN.trim() } : {}) }),
      signal: AbortSignal.timeout(20000),
    });
    const body = await res.json().catch(() => ({}));
    console.log(`  ${res.ok ? 'ok ' : res.status} tvdb login`);
    token = body.data?.token;
  } catch (error) {
    return console.log(`  ERR tvdb login: ${error.cause?.code || error.message}`);
  }
  if (!token) return;
  const headers = { Authorization: `Bearer ${token}` };
  const found = parse(await save('tvdb-search.json', `${base}/search?query=${encodeURIComponent(title)}&type=series`, { headers }))?.data || [];
  const id = String(found[0]?.tvdb_id || '').replace(/\D/g, '');
  if (id) {
    await save('tvdb-episodes-default.json', `${base}/series/${id}/episodes/default?page=0`, { headers });
    await save('tvdb-episodes-season0.json', `${base}/series/${id}/episodes/default?page=0&season=0`, { headers });
  }
};

const main = async () => {
  const args = process.argv.slice(2);
  if (args.includes('--films')) {
    await probeFilms();
    if (args.length === 1) return console.log(`\nFertig. Ordner: ${OUT}`);
  }
  const groups = args.includes('--groups');
  const rest = args.filter((a) => a !== '--groups' && a !== '--films');
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const ids = [];

  const pickFromSearch = async (term) => {
    const found = await search(term);
    if (!found.length) return console.log(`Nichts gefunden für „${term}“. Besser die ID oder den iPlayer-Link eingeben.`);
    found.slice(0, 15).forEach((r, i) => console.log(`  ${i + 1}) ${r.title}  [${r.id}] ${r.subtitle.slice(0, 60)}`));
    const answer = (await rl.question('Nummer(n), mit Komma getrennt: ')).split(',').map((n) => found[Number(n) - 1]).filter(Boolean);
    ids.push(...answer.map((r) => r.id));
  };

  if (rest[0] === '--search') await pickFromSearch(rest.slice(1).join(' '));
  else if (rest.length) rest.forEach((a) => (toId(a) ? ids.push(toId(a)) : console.log(`„${a}“ ist keine ID und kein iPlayer-Link.`)));
  else {
    console.log('Welche Sendungen sollen gesammelt werden? Am besten verschiedene Arten:');
    console.log('mehrere Staffeln, eine mit Specials/ohne Nummern, ein Film. Leere Eingabe beendet.');
    for (;;) {
      const input = (await rl.question('\nID, iPlayer-Link oder Suchbegriff: ')).trim();
      if (!input) break;
      if (toId(input)) ids.push(toId(input));
      else await pickFromSearch(input);
    }
  }
  rl.close();
  if (!ids.length) return console.log('Nichts zu tun.');

  for (const id of [...new Set(ids)]) await collectProgramme(id, { groups });
  console.log(`\nFertig. Ordner: ${OUT}\nPacken: tar czf bbc-samples.tgz -C "${path.dirname(OUT)}" ${path.basename(OUT)}`);
};

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
