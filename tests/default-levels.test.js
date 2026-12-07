import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseKanjiLevels, classifyKanji } from '../src/japanese/kanji-level.js';

test('同梱の級データは既知の級を判定し曖昧な区分を断定しない', async () => {
  const levels = parseKanjiLevels(await readFile(new URL('../assets/data/kanji-levels.json', import.meta.url), 'utf8'));
  assert.equal(classifyKanji('鬱', levels, 'pre1').matches, false);
  assert.equal(classifyKanji('鬱', levels, '2').matches, true);
  assert.deepEqual(classifyKanji('亞', levels, 'pre1').unknown, ['亞']);
  assert.ok(Object.keys(levels.grades).length > 4000);
});
