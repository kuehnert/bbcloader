// Specials without a number: matched to Plex (by air date) or TheTVDB (date, then name).
// Run: node --test backend/test/*.test.js
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');

process.env.DB_PATH = path.join(require('os').tmpdir(), `bbcloader-test-numbering-${process.pid}.db`);
process.env.PLEX_URL = 'http://plex.test';
process.env.PLEX_TOKEN = 't';
process.env.TVDB_API_KEY = 'key';

let plexHasSpecial = true;
const json = (body) => ({ ok: true, status: 200, json: async () => body });

global.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (u.startsWith('http://plex.test')) {
    if (u.endsWith('/library/sections')) return json({ MediaContainer: { Directory: [{ type: 'show', key: '1' }] } });
    if (u.includes('type=2')) return json({ MediaContainer: { Metadata: [{ title: 'Beyond Paradise', year: 2023, ratingKey: '9' }, { title: 'Empty Show', year: 2021, ratingKey: '10' }] } });
    if (u.includes('type=4')) {
      const base = { grandparentTitle: 'Beyond Paradise', grandparentRatingKey: '9' };
      return json({ MediaContainer: { Metadata: [
        { ...base, parentIndex: 1, index: 1, title: 'Episode 1', originallyAvailableAt: '2023-02-24' },
        ...(plexHasSpecial ? [{ ...base, parentIndex: 0, index: 3, title: 'Christmas Special', originallyAvailableAt: '2023-12-22' }] : []),
      ] } });
    }
  }
  if (u.startsWith('https://api4.thetvdb.com/v4/login')) return json({ status: 'success', data: { token: 'tok' } });
  if (u.includes('/v4/search')) return json({ data: [{ tvdb_id: '77', name: 'Beyond Paradise', year: '2023' }, { tvdb_id: '78', name: 'Paradise', year: '2019' }] });
  if (u.includes('/v4/series/77/episodes/default')) return json({ data: { episodes: [
    { seasonNumber: 1, number: 1, name: 'Episode 1', aired: '2023-02-24' },
    { seasonNumber: 0, number: 5, name: 'Christmas Special 2023', aired: '2023-12-23' },
    { seasonNumber: 0, number: 6, name: 'Easter Special', aired: '2024-03-30' },
  ] }, links: { next: null } });
  throw new Error(`unexpected request ${u}`);
};

const plex = require('../src/utils/plex');
const numbering = require('../src/utils/numbering');

const programme = { id: 'p0beyond', title: 'Beyond Paradise' };
const episodes = () => [
  { id: 'e1', series: 1, number: 1, name: 'Episode 1', date: '24 Feb 2023', aired: '2023-02-24T21:00:00Z' },
  { id: 'sp', series: null, label: null, number: null, name: 'Christmas Special', date: '22 Dec 2023', aired: '2023-12-22T20:00:00.000Z' },
];

test('special that Plex already has: number and state come from Plex', async () => {
  plexHasSpecial = true;
  await plex.refresh(true);
  const result = await numbering.assign(programme, episodes(), 2023);
  const special = result.find((e) => e.id === 'sp');
  assert.deepStrictEqual([special.series, special.number, special.numbering], [0, 3, 'plex']);
  assert.strictEqual(plex.matchEpisodes(programme.title, result, 2023).sp, 'plex');
  // the list view works without the numbering step: same date in Plex
  assert.strictEqual(plex.matchEpisodes(programme.title, episodes(), 2023).sp, 'plex');
});

test('special Plex does not have: number from TheTVDB, a day off in the date is fine', async () => {
  plexHasSpecial = false;
  await plex.refresh(true);
  const result = await numbering.assign(programme, episodes(), 2023);
  const special = result.find((e) => e.id === 'sp');
  assert.deepStrictEqual([special.series, special.number, special.numbering], [0, 5, 'tvdb']);
  assert.strictEqual(plex.matchEpisodes(programme.title, result, 2023).sp, 'none');
  // specials are listed after the regular seasons
  assert.strictEqual(result[result.length - 1].id, 'sp');
});

test('matching by name only, and no guess when it is ambiguous', () => {
  const tvdb = require('../src/utils/tvdb');
  const remote = [{ s: 0, n: 1, name: 'Easter Special', aired: null }, { s: 2, n: 4, name: 'Easter Special', aired: null }];
  const byName = tvdb.matchSpecials([{ id: 'x', series: null, number: null, name: 'Easter Special' }], remote);
  assert.deepStrictEqual(byName.get('x'), { series: 0, number: 1 });
  const same = [{ s: 1, n: 1, name: 'A Name', aired: null }, { s: 2, n: 1, name: 'A Name', aired: null }];
  assert.strictEqual(tvdb.matchSpecials([{ id: 'y', series: null, number: null, name: 'A Name' }], same).size, 0);
});

test('several specials with the same name: the year decides when the date does not fit', () => {
  const tvdb = require('../src/utils/tvdb');
  // the real list of Beyond Paradise
  const remote = [
    { s: 0, n: 1, name: 'Christmas Special 2023', aired: '2023-12-24' },
    { s: 0, n: 2, name: 'Christmas Special 2024', aired: '2024-12-27' },
    { s: 0, n: 3, name: 'Comic Relief Special 2025: Not Going Beyond Paradise', aired: '2025-03-21' },
    { s: 0, n: 4, name: 'Christmas Special 2025', aired: '2025-12-21' },
  ];
  const ep = (id, name, date) => ({ id, series: null, number: null, name, date, aired: null });
  const m = tvdb.matchSpecials([
    ep('a', 'Christmas Special 2024', '2 Jan 2025'), // iPlayer date a week late: name and year decide
    ep('b', 'Christmas Special 2023', '25 Dec 2023'), // a day off
  ], remote);
  assert.deepStrictEqual(m.get('a'), { series: 0, number: 2 });
  assert.deepStrictEqual(m.get('b'), { series: 0, number: 1 });
  // no year, no date: four Christmas specials fit, so no guess
  assert.strictEqual(tvdb.matchSpecials([ep('c', 'Christmas Special', null)], remote).size, 0);
});

test('a show without episodes in Plex is not "in Plex"; one whose numbering differs is, with 0 matches', async () => {
  plexHasSpecial = true;
  await plex.refresh(true);
  const eps = [{ id: 'x1', series: 1, number: 1, name: 'One' }, { id: 'x2', series: 1, number: 2, name: 'Two' }];
  const empty = plex.describeProgramme('Empty Show', eps, 2021);
  assert.deepStrictEqual([empty.inPlex, empty.plexEpisodes, empty.plexTotal], [false, 0, 0]);
  // Beyond Paradise: Plex has episodes, but none that fit these numbers
  const other = plex.describeProgramme('Beyond Paradise', [{ id: 'y', series: 5, number: 9, name: 'Nothing' }, { id: 'z', series: 5, number: 10, name: 'Else' }], 2023);
  assert.strictEqual(other.inPlex, true);
  assert.strictEqual(other.plexEpisodes, 0);
  assert.ok(other.plexTotal > 0);
});

test('parts of one story: the parts without a date match follow the offset of the ones that matched', async () => {
  const numbers = new Map([['a', { series: 6, number: 1 }], ['b', { series: 6, number: 2 }]]);
  const eps = ['a', 'b', 'c', 'd'].map((id, i) => ({ id, series: null, label: null, number: null, name: `The Ink Black Heart: Episode ${i + 1}` }));
  // access via assign with TheTVDB off: nothing to anchor, nothing invented
  const none = await numbering.assign({ id: 'x', title: 'Unknown Show' }, eps, 2017, { useTvdb: false });
  assert.ok(none.every((e) => e.number == null));
  assert.ok(numbering.inferParts, 'inferParts is exported');
  numbering.inferParts(eps, numbers);
  assert.deepStrictEqual([numbers.get('c'), numbers.get('d')].map((n) => [n.series, n.number, n.numbering]), [[6, 3, 'inferred'], [6, 4, 'inferred']]);
});
