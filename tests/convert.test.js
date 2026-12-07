import { test } from 'node:test';
import assert from 'node:assert/strict';
import { convert } from '../src/core/convert.js';

test('ruby converts in both directions, including implicit kanji', () => {
  assert.equal(convert('[[rb:白鳥昂 > しらとりすばる]][[rb:AI>エーアイ]]', 'pixiv', 'kakuyomu').text, '｜白鳥昂《しらとりすばる》｜AI《エーアイ》');
  assert.equal(convert('｜白鳥昂《しらとりすばる》|AI《エーアイ》彼女《ヒロイン》', 'kakuyomu', 'pixiv').text, '[[rb:白鳥昂 > しらとりすばる]][[rb:AI > エーアイ]][[rb:彼女 > ヒロイン]]');
});
test('emphasis converts and warns when its mark is lost', () => {
  assert.equal(convert('[[emphasismark:約束>﹅]]', 'pixiv', 'kakuyomu').text, '《《約束》》');
  assert.equal(convert('《《約束》》', 'kakuyomu', 'pixiv').text, '[[emphasismark:約束>﹅]]');
  assert.equal(convert('[[emphasismark:約束>○]]', 'pixiv', 'kakuyomu').diagnostics[0].code, 'EMPHASIS_MARK_LOSS');
});
test('invalid and oversized constructs stay unchanged', () => {
  for (const text of ['[[rb:字>]]', '[[emphasismark:約束>○○]]', '[[rb:字>よみ', `[[rb:${'字'.repeat(21)}>よみ]]`, `[[rb:字>${'よ'.repeat(51)}]]`]) {
    const result = convert(text, 'pixiv', 'kakuyomu');
    assert.equal(result.text, text); assert.equal(result.diagnostics[0].severity, 'error');
  }
  assert.equal(convert(`[[rb:${'字'.repeat(20)}>${'よ'.repeat(50)}]]`, 'pixiv', 'kakuyomu').diagnostics.length, 0);
});
test('unsupported tags are preserved and optional transformations are explicit', () => {
  const source = '[newpage][pixivimage:1][unknown:abc]';
  assert.equal(convert(source, 'pixiv', 'kakuyomu').diagnostics.length, 3);
  assert.equal(convert('[newpage][chapter:見出し]', 'pixiv', 'kakuyomu', { pageBreak: 'separator', chapter: 'text' }).text, '＊　＊　＊\n見出し\n');
});
test('preserves ordinary text, literals, line endings, and same-format input', () => {
  const source = '　😀\r\nこんにちは\n';
  assert.equal(convert(source, 'pixiv', 'kakuyomu').text, source);
  assert.equal(convert('｜《', 'kakuyomu', 'pixiv').text, '《');
  assert.equal(convert('字《注》', 'pixiv', 'kakuyomu').text, '字｜《注》');
  assert.equal(convert('[[rb:字>]]', 'pixiv', 'pixiv').text, '[[rb:字>]]');
});
test('diagnostics report UTF-16 source location and converted counts', () => {
  const result = convert('😀\n[[rb:字>じ]][[emphasismark:約束>・]]', 'pixiv', 'kakuyomu');
  assert.deepEqual(result.stats, { ruby: 1, emphasis: 1, unsupported: 0 });
  assert.equal(result.diagnostics[0].line, 2); assert.equal(result.diagnostics[0].column, 11);
});

test('long kanji text and nested constructs remain intact', () => {
  const plain = '漢'.repeat(100000);
  assert.equal(convert(plain, 'kakuyomu', 'pixiv').text, plain);
  const nested = '[[rb:漢>[[rb:字>じ]]]]';
  const result = convert(nested, 'pixiv', 'kakuyomu');
  assert.equal(result.text, nested);
  assert.equal(result.diagnostics[0].severity, 'error');
});

