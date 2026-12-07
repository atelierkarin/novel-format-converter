import test from 'node:test';
import assert from 'node:assert/strict';
import { parseKanjiLevels, classifyKanji } from '../src/japanese/kanji-level.js';

test('級は明示順で判定し、未登録の補助漢字は別に扱う', () => {
  const levels = parseKanjiLevels(JSON.stringify({ schemaVersion: 1, source: 'fixture', edition: 'test', grades: { '鬱': '2', '咆': 'pre1' } }));
  assert.deepEqual(classifyKanji('鬱', levels, 'pre1'), { grades: ['2'], matches: false, unknown: [] });
  assert.deepEqual(classifyKanji('鬱咆𠮷々', levels, '2'), { grades: ['2', 'pre1'], matches: true, unknown: ['𠮷'] });
});

test('級データは形式、漢字と級を検証する', () => {
  const encode = grades => JSON.stringify({ schemaVersion: 1, source: 'test', edition: 'test', grades });
  assert.throws(() => parseKanjiLevels(encode({ '日本': '2' })));
  assert.throws(() => parseKanjiLevels(encode({ '字': 'unknown' })));
  assert.throws(() => parseKanjiLevels(encode({ 'あ': '2' })));
  assert.throws(() => parseKanjiLevels('{'));
});
