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
  "We can't find the page you wanted"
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
