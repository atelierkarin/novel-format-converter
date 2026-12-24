import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeRuby, applyRuby, selectNormalRubyCandidates } from '../src/core/auto-ruby.js';
import { MAX_PROPOSAL_BYTES, parseRubyProposals } from '../src/japanese/ruby-proposals.js';

const textOf = entries => JSON.stringify(entries.map(([base, reading]) => ({ base, reading })));
const tokenize = text => Array.from(text.matchAll(/拭い|手帳|明日|土塊|[^\s]/gu), ([surface_form]) => ({
  surface_form, reading: surface_form === '拭い' ? 'フイ' : undefined
}));
const options = { mode: 'grade', threshold: '1', levels: { grades: {} } };

test('提案 JSON は余分な情報を捨て、表記ごとに空欄・重複・異読をまとめる', () => {
  const entries = [
    { base: '明日', reading: 'あした', start: 100, context: '無関係' },
    { base: '明日', reading: 'あした' }, { base: '明日', reading: '' }, { base: '明日', reading: 'アス' },
    { base: '土塊', reading: '' }, { base: '土塊', reading: '' }
  ];
  assert.deepEqual(parseRubyProposals(`\uFEFF${JSON.stringify(entries)}`), [
    { surface: '明日', readings: ['あした', 'アス'] }, { surface: '土塊', readings: [] }
  ]);
});

test('提案 JSON は不正な行と各上限を検証する', () => {
  for (const json of ['[', '{}', '[]']) assert.throws(() => parseRubyProposals(json));
  const valid = { base: '岩', reading: 'いわ' };
  for (const entry of [null, {}, { base: '岩' }, { base: 1, reading: '' }, { base: '', reading: '' },
    ...[' 岩', '\n岩', '岩\u2028山', '岩\u0085山', '岩《山', '\ud842'].map(base => ({ base, reading: 'いわ' })),
    ...[' ', 'いわ\n', '\udfff', 'よみ|'].map(reading => ({ base: '岩', reading }))]) {
    assert.throws(() => parseRubyProposals(JSON.stringify([valid, entry])), /2 件目/);
  }
  const base = '𠮷'.repeat(20), reading = 'あ'.repeat(50);
  assert.equal(parseRubyProposals(textOf([[base, reading]]))[0].surface, base);
  for (const pair of [[base + '𠮷', reading], [base, reading + 'あ']]) {
    assert.throws(() => parseRubyProposals(textOf([pair])), /文字以内/);
  }
  const repeated = Array(10_000).fill(valid);
  assert.equal(parseRubyProposals(JSON.stringify(repeated)).length, 1);
  assert.throws(() => parseRubyProposals(JSON.stringify([...repeated, valid])), /1 万件/);
  const minimal = textOf([['A', '']]);
  const limit = minimal.padEnd(MAX_PROPOSAL_BYTES, ' ');
  assert.equal(parseRubyProposals(limit).length, 1);
  assert.throws(() => parseRubyProposals(`${limit} `), /2 MiB/);
});

test('提案は保護範囲を避け、送り仮名と位置を検証して出現ごとに選べる', () => {
  const proposals = parseRubyProposals(textOf([
    ['明日', 'あす'], ['明日', 'あした'], ['拭', 'ぬぐ'], ['帳', 'とばり'], ['土塊', ''], ['行方', 'ゆくえ']
  ]));
  const text = '😀 明日 手帳 拭いた。\r\n明日 土塊 ｜明日《あした》 《《明日》》 ｜明日《';
  const settings = { ...options, proposals };
  const { candidates, unmatchedProposals } = analyzeRuby(text, 'kakuyomu', settings, tokenize);
  assert.deepEqual(candidates.map(c => [c.base, c.reading, c.selected]), [
    ['明日', null, false], ['拭', 'ぬぐ', false], ['明日', null, false], ['土塊', null, false]
  ]);
  assert.deepEqual(unmatchedProposals, ['帳', '行方']);
  assert.deepEqual(candidates[0].proposedReadings, ['あす', 'あした']);
  assert.equal(candidates[0].start, 3);
  for (const { base, start, end } of candidates) assert.equal(text.slice(start, end), base);
  selectNormalRubyCandidates(text, 'kakuyomu', candidates, settings);
  assert.ok(candidates.every(c => !c.selected));
  for (const [index, reading] of ['あす', 'ぬぐ', 'あした'].entries()) {
    Object.assign(candidates[index], { selected: true, reading });
  }
  assert.equal(applyRuby(text, text, 'kakuyomu', candidates, settings).text,
    '😀 ｜明日《あす》 手帳 ｜拭《ぬぐ》いた。\r\n｜明日《あした》 土塊 ｜明日《あした》 《《明日》》 ｜明日《');
  assert.throws(() => applyRuby(`${text}。`, text, 'kakuyomu', candidates, settings), /再解析/);
  candidates[3].selected = true;
  assert.throws(() => applyRuby(text, text, 'kakuyomu', candidates, settings), /読みが不正/);
});

test('重複する提案は長さと原稿順で解決し、独自辞書のルビ・除外を優先する', () => {
  const text = '瑠璃石版 瑠璃紙 琥珀色 星';
  const proposals = parseRubyProposals(textOf([
    ['瑠璃', 'るり'], ['璃石版', 'りせきばん'], ['石版', 'せきばん'], ['瑠璃紙', 'るりし'],
    ['琥珀', 'コハク'], ['琥珀色', 'こはくいろ']
  ]));
  const tokenize = text => Array.from(text.matchAll(/[^\s]/gu), ([surface_form]) => ({ surface_form }));
  const dictionary = [
    { surface: '紙', action: 'exclude' },
    { surface: '琥珀', reading: 'アンバー', action: 'ruby' },
    { surface: '星', reading: 'ほし', action: 'ruby' }
  ];
  const { candidates, unmatchedProposals } = analyzeRuby(text, 'pixiv', { ...options, proposals, dictionary }, tokenize);
  assert.deepEqual(candidates.map(c => [c.base, c.reading, c.source, c.selected]), [
    ['璃石版', 'りせきばん', 'proposal', false], ['瑠璃', 'るり', 'proposal', false],
    ['琥珀', 'アンバー', 'dictionary', false]
  ]);
  assert.deepEqual(candidates[2].proposedReadings, ['コハク']);
  assert.deepEqual(unmatchedProposals, ['石版', '瑠璃紙', '琥珀色']);
});

test('提案モードにも既存ルビと章内の初出制限を適用する', () => {
  const proposals = parseRubyProposals(textOf([['明日', 'あす']]));
  const text = '[[rb:明日 > あす]]明日[chapter:次]明日 明日';
  const settings = { ...options, proposals, mode: 'novel', firstOnly: true };
  const { candidates } = analyzeRuby(text, 'pixiv', settings, tokenize);
  assert.deepEqual(candidates.map(c => [c.chapter, c.repeated, c.selected]), [
    [1, true, false], [2, false, false], [2, true, false]
  ]);
  candidates[0].selected = true;
  assert.throws(() => applyRuby(text, text, 'pixiv', candidates, settings), /既存ルビ/);
  candidates[0].selected = false;
  candidates[1].selected = candidates[2].selected = true;
  assert.throws(() => applyRuby(text, text, 'pixiv', candidates, settings), /初出/);
  candidates[1].selected = false;
  assert.equal(applyRuby(text, text, 'pixiv', candidates, settings).text, '[[rb:明日 > あす]]明日[chapter:次]明日 [[rb:明日 > あす]]');
});
