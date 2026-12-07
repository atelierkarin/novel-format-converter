import test from 'node:test';
import assert from 'node:assert/strict';
import { alignRuby, toHiragana } from '../src/japanese/ruby-alignment.js';

test('カタカナの読みをひらがなにし長音符を保持する', () => {
  assert.equal(toHiragana('タメラウ・スーパー'), 'ためらう・すーぱー');
});

test('送り仮名が対応するときは親文字から除き、内部仮名は警告する', () => {
  assert.deepEqual(alignRuby('躊躇う', 'タメラウ'), { base: '躊躇', reading: 'ためら', suffix: 'う', ambiguous: false });
  assert.deepEqual(alignRuby('取り戻す', 'トリモドス'), { base: '取り戻', reading: 'とりもど', suffix: 'す', ambiguous: true });
  assert.deepEqual(alignRuby('架空', 'カクウ'), { base: '架空', reading: 'かくう', suffix: '', ambiguous: false });
  assert.equal(alignRuby('迷う', 'マヨイ').ambiguous, true);
});
