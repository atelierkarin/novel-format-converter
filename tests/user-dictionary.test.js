import test from 'node:test';
import assert from 'node:assert/strict';
import { parseUserDictionary } from '../src/japanese/user-dictionary.js';

test('独自辞書はルビと除外のエントリーを読み込む', () => {
  const input = JSON.stringify({ schemaVersion: 1, entries: [
    { surface: '架空の薬草', reading: 'かくうのやくそう', action: 'ruby' },
    { surface: '既知の語', reading: '', action: 'exclude' }
  ] });
  assert.deepEqual(parseUserDictionary(input).entries, JSON.parse(input).entries);
});

test('独自辞書は競合、危険な記法、無効な読みと過大データを拒否する', () => {
  const encode = entries => JSON.stringify({ schemaVersion: 1, entries });
  const ruby = { surface: '架空', reading: 'かくう', action: 'ruby' };
  assert.throws(() => parseUserDictionary(encode([ruby, { ...ruby, action: 'exclude', reading: '' }])));
  assert.throws(() => parseUserDictionary(encode([{ ...ruby, surface: '架《空' }])));
  assert.throws(() => parseUserDictionary(encode([{ ...ruby, surface: ' 架空 ' }])));
  assert.throws(() => parseUserDictionary(encode([{ ...ruby, reading: '' }])));
  assert.throws(() => parseUserDictionary(encode([{ ...ruby, reading: 'かく\nう' }])));
  assert.throws(() => parseUserDictionary('{'));
  assert.throws(() => parseUserDictionary(' '.repeat(2 * 1024 * 1024 + 1)));
  assert.throws(() => parseUserDictionary(encode(Array.from({ length: 10001 }, (_, i) => ({ ...ruby, surface: `語${i}` })))));
});
