import test from 'node:test';
import assert from 'node:assert/strict';
import { applyRuby } from '../src/core/auto-ruby.js';

test('選択した候補だけを適用し元原稿を変更しない', () => {
  const text = '架空と架空';
  const candidates = [
    { start: 0, end: 2, base: '架空', reading: 'かくう', selected: true },
    { start: 3, end: 5, base: '架空', reading: 'そら', selected: false }
  ];
  assert.equal(applyRuby(text, text, 'pixiv', candidates).text, '[[rb:架空 > かくう]]と架空');
  assert.equal(text, '架空と架空');
});

test('原稿変更、重複範囲、不正な読み、文字数超過は適用しない', () => {
  const candidate = { start: 0, end: 2, base: '架空', reading: 'かくう', selected: true };
  assert.throws(() => applyRuby('変更', '架空', 'pixiv', [candidate]), /原稿/);
  assert.throws(() => applyRuby('架空', '架空', 'pixiv', [candidate, candidate]), /重複/);
  assert.throws(() => applyRuby('架空', '架空', 'pixiv', [{ ...candidate, reading: 'か》く' }]), /読み/);
  assert.throws(() => applyRuby('架空', '架空', 'pixiv', [{ ...candidate, reading: ' かくう ' }]), /読み/);
  assert.throws(() => applyRuby('架空', '架空', 'kakuyomu', [{ ...candidate, reading: 'あ'.repeat(51) }]), /制限/);
});

test('既存ルビや不正タグの内部は適用できない', () => {
  const text = '[[rb:架空 > かくう]]';
  assert.throws(() => applyRuby(text, text, 'pixiv', [{ start: 5, end: 7, base: '架空', reading: 'かくう', selected: true }]), /保護/);
});

test('カクヨムで隣接する通常テキストトークンをまたぐ語を適用できる', () => {
  const text = '架空の薬草';
  const candidate = { start: 0, end: text.length, base: text, reading: 'かくうのやくそう', selected: true };
  assert.equal(applyRuby(text, text, 'kakuyomu', [candidate]).text, '｜架空の薬草《かくうのやくそう》');
});
