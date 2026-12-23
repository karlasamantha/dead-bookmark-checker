import test from 'node:test';
import assert from 'node:assert/strict';
import { classify } from '../detect.js';

const url = 'https://shop.example/bag';
const verdict = page =>
  classify({ status: 200, title: 'Shop', heads: 'Black bag', body: 'In stock', url, finalUrl: url, ...page })[0];

test('a normal page is kept', () => assert.equal(verdict({}), 'ok'));
test('an unknown status with normal content is kept', () => assert.equal(verdict({ status: 0 }), 'ok'));

for (const status of [400, 404, 410, 451, 500, 502, 503, 504])
  test(`HTTP ${status} is dead`, () => assert.equal(verdict({ status }), 'dead'));

test('an error with a blank page is dead', () => assert.equal(verdict({ status: 503, body: '' }), 'dead'));

for (const status of [401, 403, 407, 429])
  test(`HTTP ${status} is unclear`, () => assert.equal(verdict({ status }), 'unclear'));

for (const body of [
  'Desculpe, a página que você está procurando não foi encontrada.',
  'Produto não encontrado',
  'Page not found',
  'This product no longer exists',
  "We can't find the page you wanted",
  'Sorry, but the page you are looking for could not be found.',
  'Oops! That page can’t be found.',
  'This page does not exist or has been moved.',
  'O produto que você procura não existe mais.'
]) test(`"${body}" is dead`, () => assert.equal(verdict({ body }), 'dead'));

test('a 404 heading is dead', () => assert.equal(verdict({ heads: '404' }), 'dead'));
test('404 inside a product name is kept', () => assert.equal(verdict({ heads: 'Model 404 bag' }), 'ok'));
test('a bot check is unclear, even as a 503', () =>
  assert.equal(verdict({ status: 503, title: 'Just a moment...' }), 'unclear'));
test('a blank page is unclear', () => assert.equal(verdict({ body: ' ' }), 'unclear'));
test('a redirect to the home page is unclear', () =>
  assert.equal(verdict({ finalUrl: 'https://shop.example/' }), 'unclear'));
test('a bookmarked home page is kept', () =>
  assert.equal(verdict({ url: 'https://shop.example/', finalUrl: 'https://shop.example/' }), 'ok'));

// Working pages that only mention an error. Each must be kept wherever the text appears.
for (const text of [
  "If you can't find the item you are looking for, contact us.",
  'This product contains ingredients not found in other brands.',
  'This page explains why the company no longer exists',
  'The page you requested explains why the company no longer exists',
  'Django returns Page not found for my URL, why?',
  'Page not found? Here is how to fix it',
  'Se a página não existe, o servidor devolve 404.',
  'Production bugs not found by tests',
  '404 Media',
  '404 Main Street, Springfield',
  'Error 404: what it means and how to fix it',
  '404 Not Found - What it means and how to fix it'
]) for (const place of ['title', 'heads', 'body'])
  test(`"${text}" in the ${place} is kept`, () => assert.equal(verdict({ [place]: text }), 'ok'));

for (const title of [
  'Error 404', 'Erro 404', '404 Not Found', '404 - Not Found | Shop', 'Error 404: Page not found',
  'Page not found | Shop', 'Shop – Page not found', 'Página não encontrada - Loja'
]) test(`title "${title}" is dead`, () => assert.equal(verdict({ title }), 'dead'));

test('headings are matched line by line', () => {
  assert.equal(verdict({ heads: 'Shop\n404\nTry a search' }), 'dead');
  assert.equal(verdict({ heads: 'This page\nnot found in stores' }), 'ok');
});
test('body text is ignored on a long page, headings are not', () => {
  const body = 'Page not found\n' + 'Some text. '.repeat(100);
  assert.equal(verdict({ body }), 'ok');
  assert.equal(verdict({ body, heads: 'Page not found' }), 'dead');
});
for (const status of [401, 403, 407, 429])
  test(`HTTP ${status} that says "Page not found" is unclear`, () =>
    assert.equal(verdict({ status, body: 'Page not found' }), 'unclear'));
test('a bot check that says "Page not found" is unclear', () =>
  assert.equal(verdict({ title: 'Just a moment...', body: 'Page not found' }), 'unclear'));
test('HTTP 404 is dead even with a bot-check title', () =>
  assert.equal(verdict({ status: 404, title: 'Access denied' }), 'dead'));

const home = 'https://shop.example/';
test('a query bookmark redirected to the bare home page is unclear', () =>
  assert.equal(verdict({ url: home + '?product=5', finalUrl: home }), 'unclear'));
test('a query bookmark that keeps its query is kept', () =>
  assert.equal(verdict({ url: home + '?product=5', finalUrl: home + '?product=5' }), 'ok'));
