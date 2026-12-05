// Run: node --test backend/test/*.test.js   (real iBL responses, trimmed, collected with bin/collect-samples.js)
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');

process.env.DB_PATH = path.join(require('os').tmpdir(), `bbcloader-test-${process.pid}.db`);
const { toEpisode, fillSeries, order } = require('../src/utils/fetchEpisodeList');

const load = (name) => {
  const elements = require(`./fixtures/${name}.json`).programme_episodes.elements;
  return fillSeries(elements.map(toEpisode)).sort(order);
};

test('numbered series: series and episode number from the subtitle', () => {
  const eps = load('the-office');
  const first = eps.find((e) => e.name === 'Downsize');
  assert.deepStrictEqual([first.series, first.number], [1, 1]);
  const quiz = eps.find((e) => e.name === 'The Quiz');
  assert.deepStrictEqual([quiz.series, quiz.number], [1, 3]);
});

test('specials without a series number stay unnumbered', () => {
  const special = load('the-office').find((e) => /Christmas Special/.test(e.name));
  assert.strictEqual(special.series, null);
  assert.strictEqual(special.number, null);
});

test('"Series N: Episode M" without a name', () => {
  const eps = load('thatcher-reagan-a-very-special-relations');
  assert.deepStrictEqual(eps.map((e) => [e.series, e.number]), [[1, 1], [1, 2]]);
});

test('year-style series get a label, not a made-up series number', () => {
  const eps = load('mastermind');
  assert.ok(eps.every((e) => e.series === null && /^\d{4}\/\d{2}$/.test(e.label)));
  const ep18 = eps.find((e) => e.label === '2026/27' && e.number === 18);
  assert.ok(ep18);
  const final = eps.find((e) => /Final/.test(e.name));
  assert.ok(final && final.number > 0);
});

test('films have no subtitle', () => {
  const eps = load('the-lady-in-the-van');
  assert.strictEqual(eps.length, 1);
  assert.strictEqual(eps[0].series, null);
  assert.strictEqual(eps[0].name, '');
  assert.strictEqual(eps[0].date, '2015');
});

test('several series stay in order', () => {
  const eps = load('the-summer-i-turned-pretty');
  const series = [...new Set(eps.map((e) => e.series))];
  assert.deepStrictEqual(series, [...series].sort((a, b) => a - b));
  assert.ok(eps.every((e) => e.number != null));
});
