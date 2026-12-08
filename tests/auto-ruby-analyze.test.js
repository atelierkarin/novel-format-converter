import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeRuby } from '../src/core/auto-ruby.js';

const levels = { grades: { '咆': 'pre1', '哮': 'pre1', '鬱': '2', '躊': 'pre1', '躇': 'pre1' } };
const lexicon = new Map([['咆哮', 'ホウコウ'], ['鬱', 'ウツ'], ['躊躇う', 'タメラウ'], ['𠮷', null]]);
const tokenize = text => [...text.matchAll(/咆哮|躊躇う|鬱|𠮷|[^咆鬱躊𠮷]+/gu)].map(m => ({ surface_form: m[0], reading: lexicon.get(m[0]), word_type: lexicon.has(m[0]) && lexicon.get(m[0]) ? 'KNOWN' : 'UNKNOWN' }));
const options = { levels, threshold: 'pre1', includeUnknown: true, firstOnly: true, dictionary: [] };

test('級と読みを分離し、既存記法を保護して初出候補を作る', () => {
  const text = '[[rb:咆哮 > ほうこう]] 咆哮 鬱 躊躇う 𠮷';
  const { candidates } = analyzeRuby(text, 'pixiv', options, tokenize);
  assert.deepEqual(candidates.map(c => c.base), ['咆哮', '躊躇', '𠮷']);
  assert.equal(candidates[0].repeated, true);
  assert.equal(candidates[0].selected, false);
  assert.equal(candidates[1].reading, 'ためら');
  assert.equal(candidates[1].selected, true);
  assert.equal(candidates[2].selected, false);
  assert.ok(candidates[2].warnings.includes('UNKNOWN_GRADE'));
  assert.equal(text.slice(candidates[1].start, candidates[1].end), '躊躇');
});

test('辞書は形態素の境界で最長一致し、除外を優先する', () => {
  const dictionary = [{ surface: '咆哮鬱', reading: 'ほうこううつ', action: 'ruby' }, { surface: '躊躇う', reading: '', action: 'exclude' }];
  const { candidates } = analyzeRuby('咆哮鬱 躊躇う', 'pixiv', { ...options, dictionary }, tokenize);
  assert.deepEqual(candidates.map(c => c.base), ['咆哮鬱']);
  assert.equal(candidates[0].source, 'dictionary');
});

test('除外語は途中から重なるルビ登録にも優先し、熟字訓は作者の読みを上書きしない', () => {
  const dictionary = [
    { surface: '咆哮鬱', reading: 'ほうこううつ', action: 'ruby' },
    { surface: '鬱', reading: '', action: 'exclude' },
    { surface: '時雨', reading: 'シグレ', action: 'ruby' }
  ];
  const jukujikun = [
    { surface: '時雨', reading: 'しぐれ', action: 'ruby' },
    { surface: '五月雨', reading: 'さみだれ', action: 'ruby' }
  ];
  const text = '[[rb:時雨 > しぐれ]]咆哮鬱 時雨 五月雨 《《五月雨》》';
  const words = raw => Array.from(raw.matchAll(/咆哮|鬱|時雨|五月|雨|\S/gu), match => ({
    surface_form: match[0], reading: lexicon.get(match[0]), word_type: 'KNOWN'
  }));
  const input = text.replace('《《五月雨》》', '[[emphasismark:五月雨>﹅]]');
  const { candidates } = analyzeRuby(input, 'pixiv', { ...options, dictionary, jukujikun }, words);
  assert.deepEqual(candidates.map(c => [c.base, c.reading, c.source, c.repeated]), [
    ['咆哮', 'ほうこう', 'tokenizer', false],
    ['時雨', 'シグレ', 'dictionary', true],
    ['五月雨', 'さみだれ', 'jukujikun', false]
  ]);
  for (const candidate of candidates) assert.equal(input.slice(candidate.start, candidate.end), candidate.base);
});

test('熟字訓は語中で部分一致せず、辞書による候補は改行をまたがない', () => {
  const jukujikun = [{ surface: '時雨', reading: 'しぐれ', action: 'ruby' }];
  const words = raw => [{ surface_form: raw, reading: 'フメイ', word_type: 'KNOWN' }];
  const result = analyzeRuby('春時雨\r\n時\n雨', 'kakuyomu', { ...options, jukujikun, includeUnknown: false }, words);
  assert.deepEqual(result.candidates, []);
});

test('形態素が原文と一致しないときは黙って範囲を推測しない', () => {
  const result = analyzeRuby('咆哮', 'pixiv', options, () => [{ surface_form: '別語', reading: 'ベツゴ', word_type: 'KNOWN' }]);
  assert.equal(result.candidates.length, 0);
  assert.ok(result.warnings.includes('TOKEN_MISMATCH'));
});

test('初出の後も同じ語の候補を残して選び直せる', () => {
  const { candidates } = analyzeRuby('咆哮 咆哮 咆哮', 'pixiv', options, tokenize);
  assert.equal(candidates.length, 3);
  assert.deepEqual(candidates.map(c => c.selected), [true, false, false]);
  assert.deepEqual(candidates.map(c => c.repeated), [false, true, true]);
});

test('保護されたタグや傍点の後も本文を解析する', () => {
  for (const [text, source] of [
    ['[newpage]咆哮', 'pixiv'],
    ['[[emphasismark:架空>﹅]]咆哮', 'pixiv'],
    ['《《架空》》咆哮', 'kakuyomu'],
    ['[[unknown:架空]]咆哮', 'pixiv']
  ]) {
    const { candidates } = analyzeRuby(text, source, options, tokenize);
    assert.deepEqual(candidates.map(candidate => candidate.base), ['咆哮']);
  }
});
