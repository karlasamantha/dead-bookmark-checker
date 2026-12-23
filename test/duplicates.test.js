import test from 'node:test';
import assert from 'node:assert/strict';
import { urlKey, findDuplicates, extraCopies } from '../duplicates.js';

for (const [a, b] of [
  ['https://shop.example/bag', 'https://shop.example/bag/'],
  ['http://shop.example/bag', 'https://shop.example/bag'],
  ['https://shop.example', 'https://shop.example/'],
  ['https://SHOP.example/bag', 'https://shop.example/bag'],
  ['https://shop.example/bag?utm_source=x&utm_medium=y', 'https://shop.example/bag'],
  ['https://shop.example/bag?id=5&fbclid=abc', 'https://shop.example/bag?id=5']
]) test(`same page: ${a} and ${b}`, () => assert.equal(urlKey(a), urlKey(b)));

for (const [a, b] of [
  ['https://shop.example/?product=5', 'https://shop.example/?product=6'],
  ['https://shop.example/bag', 'https://shop.example/Bag'],
  ['https://shop.example/bag', 'https://www.shop.example/bag'],
  ['https://shop.example/#/a', 'https://shop.example/#/b'],
  ['https://shop.example:8080/bag', 'https://shop.example/bag'],
  ['https://shop.example/bag?ref=a', 'https://shop.example/bag'],
  ['https://ann@shop.example/', 'https://bob@shop.example/']
]) test(`different pages: ${a} and ${b}`, () => assert.notEqual(urlKey(a), urlKey(b)));

const copy = (id, parentId, dateAdded, url = 'https://shop.example/bag') => ({ id, parentId, dateAdded, url });

test('sets list the oldest copy first and leave out single bookmarks', () => {
  const sets = findDuplicates([copy('new', 'x', 30), copy('undated', 'x'), copy('old', 'y', 10),
    copy('single', 'x', 5, 'https://shop.example/hat')]);
  assert.deepEqual(sets.map(s => s.map(b => b.id)), [['old', 'new', 'undated']]);
});

test('extra copies in one folder are ticked', () =>
  assert.deepEqual(extraCopies([copy('a', 'x'), copy('b', 'x'), copy('c', 'x')], 'a'), ['b', 'c']));
test('copies in different folders are not ticked', () =>
  assert.deepEqual(extraCopies([copy('a', 'x'), copy('b', 'y')], 'a'), []));
test('each folder keeps one copy', () =>
  assert.deepEqual(extraCopies([copy('a', 'x'), copy('b', 'y'), copy('c', 'y')], 'a'), ['c']));
test('the chosen copy is never ticked', () =>
  assert.deepEqual(extraCopies([copy('a', 'x'), copy('b', 'x')], 'b'), ['a']));
