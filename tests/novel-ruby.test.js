import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyzeRuby, applyRuby, selectNormalRubyCandidates } from '../src/core/auto-ruby.js';
import { parseNovelFrequency, parseNovelReadings } from '../src/japanese/novel-ruby.js';

const words = /嬉しかっ|咆哮|睦言|日常|根茎|由々しき|人気|特異|得意げ?|平易|複雑|外字|[^\s]/gu;
const lexicon = {
  嬉しかっ: { basic_form: '嬉しい', reading: 'ウレシカッ' },
  咆哮: { reading: 'ホウコウ' },
  日常: { reading: 'ニチジョウ' },
  根茎: { reading: 'コンケイ' },
  林: { reading: 'ハヤシ', pos_detail_1: '固有名詞' },
  床: { reading: 'ユカ' },
  人気: { reading: 'ニンキ' },
  得意: { reading: 'トクイ' },
  得意げ: { reading: 'トクイゲ' },
  平易: { reading: 'ヘイイ' },
  複雑: { reading: 'フクザツ' },
  外字: { reading: 'ガイジ' },
  昂: { reading: 'ノボル', pos_detail_1: '固有名詞' },
  睦言: { word_type: 'UNKNOWN' }
};
const tokenize = text => Array.from(text.matchAll(words), ([surface_form]) => ({
  surface_form, basic_form: surface_form, word_type: 'KNOWN', ...lexicon[surface_form]
}));
const levels = { grades: { 嬉: 'pre1', 咆: 'pre1', 哮: 'pre1', 根: 'pre2', 茎: '2', 日: '2', 睦: '2', 人: 'pre2' } };
const novel = {
  glossary: [
    { surface: '林床', reading: 'りんしょう', reason: 'specialty', sources: ['kanaemi'] },
    { surface: '由々しき', base: '由々', reading: 'ゆゆ', reason: 'special-reading', sources: ['kanaemi'] }
  ],
  commonWords: new Set(['嬉しい']),
  frequency: { threshold: 3, words: new Map([['根茎', 2.18], ['咆哮', 3], ['日常', 3.01], ['睦言', 1.2], ['人気', 2.99]]) },
  readings: new Map([
    ['根茎', [{ reading: 'こんけい', sources: ['kanaemi', 'wordnet'] }]],
    ['睦言', [{ reading: 'むつごと', sources: ['kanaemi'] }]],
    ['人気', [{ reading: 'にんき', sources: ['kanaemi', 'wordnet'] }, { reading: 'ひとけ', sources: ['kanaemi'] }]]
  ])
};
const options = { mode: 'novel', firstOnly: true, levels, threshold: 'pre1', includeUnknown: false, novel };

test('頻度を根拠に候補を出し、読みの資料を併記する', () => {
  const text = '嬉しかった。根茎 咆哮 日常 謎';
  const { candidates } = analyzeRuby(text, 'pixiv', options, tokenize);
  assert.deepEqual(candidates.map(c => [c.base, c.reading, c.source, c.frequency, c.selected]), [
    ['根茎', 'こんけい', 'frequency', 2.18, true], ['咆哮', 'ほうこう', 'frequency', 3, true]
  ]);
  assert.deepEqual(candidates[0].readingSources, ['kanaemi', 'wordnet']);
  const classic = analyzeRuby(text, 'pixiv', { ...options, mode: 'grade' }, tokenize);
  assert.ok(classic.candidates.some(c => c.base === '嬉'));
});

test('小説向けの対象級は既定の準2級を含み、切り替えると低頻度候補が変わる', () => {
  const trial = {
    ...options,
    levels: { grades: { 得: '6', 意: '8', 平: 'pre2', 易: '5', 複: 'pre2', 雑: '2' } },
    novel: { frequency: { threshold: 3, words: new Map([['得意', 2.7], ['平易', 2.7], ['複雑', 2.7], ['外字', 2.7]]) } }
  };
  const text = '得意 平易 複雑 外字';
  const bases = overrides => analyzeRuby(text, 'pixiv', { ...trial, ...overrides }, tokenize).candidates.map(c => c.base);
  assert.deepEqual(bases({}), ['平易', '複雑']);
  assert.deepEqual(bases({ novelThreshold: '2' }), ['複雑']);
  assert.deepEqual(bases({ novelThreshold: 'none' }), ['得意', '平易', '複雑', '外字']);

  const dictionary = [{ surface: '得意', reading: 'とくい', action: 'ruby' }];
  const authored = analyzeRuby('得意', 'pixiv', { ...trial, dictionary }, tokenize);
  assert.deepEqual(authored.candidates.map(c => [c.base, c.source, c.selected]), [['得意', 'dictionary', true]]);
});

test('分割された専門語と送り仮名を扱い、作者辞書と保護範囲を優先する', () => {
  const text = '😀 林床 由々しき 《《林床》》 特異点（別名）';
  const dictionary = [{ surface: '特異点', reading: 'シンギュラリティ', action: 'ruby' }];
  const { candidates } = analyzeRuby(text, 'kakuyomu', { ...options, dictionary }, tokenize);
  assert.deepEqual(candidates.map(c => [c.start, c.base, c.source, c.selected]), [
    [3, '林床', 'specialty', true], [6, '由々', 'special-reading', true], [18, '特異点', 'dictionary', true]
  ]);
  assert.equal(applyRuby(text, text, 'kakuyomu', candidates, options).text,
    '😀 ｜林床《りんしょう》 ｜由々《ゆゆ》しき 《《林床》》 ｜特異点《シンギュラリティ》（別名）');
  const excluded = analyzeRuby('林床', 'pixiv', { ...options, dictionary: [{ surface: '床', action: 'exclude' }] }, tokenize);
  assert.ok(!excluded.candidates.some(c => c.base === '林床'));
});

test('読みが欠落・多義・人名の候補は資料があっても自動選択しない', () => {
  const { candidates } = analyzeRuby('睦言 人気 昂', 'pixiv', options, tokenize);
  assert.deepEqual(candidates.map(c => [c.base, c.reading, c.selected]), [
    ['睦言', 'むつごと', false], ['人気', 'にんき', false], ['昂', 'のぼる', false]
  ]);
  assert.deepEqual(candidates[1].readingAlternatives.map(entry => entry.reading), ['にんき', 'ひとけ']);
});

test('章内で既存ルビを数え、編集後の読みで重複を再検証する', () => {
  const text = '[[rb:咆哮 > ホウコウ]]咆哮[newpage]咆哮[chapter:次]咆哮 咆哮';
  const { candidates } = analyzeRuby(text, 'pixiv', options, tokenize);
  assert.deepEqual(candidates.map(c => [c.chapter, c.selected]), [[1, false], [1, false], [2, true], [2, false]]);
  const checked = candidates.map((c, i) => ({ ...c, selected: i === 0 }));
  assert.throws(() => applyRuby(text, text, 'pixiv', checked, options), /既存ルビ/);
  checked[0].reading = 'ほえごえ';
  assert.equal(applyRuby(text, text, 'pixiv', checked, options).applied, 1);
  checked[1].reading = 'ホエゴエ';
  checked[1].selected = true;
  assert.throws(() => applyRuby(text, text, 'pixiv', checked, options), /初出/);
  assert.equal(applyRuby(text, text, 'pixiv', checked, { ...options, firstOnly: false }).applied, 2);
});

test('小説向けの初出は読みの仮名幅を比較し、既存ルビの表記を保持する', () => {
  const text = '[[rb:咆哮 > ﾎｳｺｳ]]咆哮';
  const { candidates } = analyzeRuby(text, 'pixiv', options, tokenize);
  assert.equal(candidates[0].selected, false);
  assert.equal(applyRuby(text, text, 'pixiv', candidates, options).text, text);
  candidates[0].selected = true;
  assert.throws(() => applyRuby(text, text, 'pixiv', candidates, options), /既存ルビ/);
});

test('CRLF と補助平面文字を含む原稿で行頭を章として指定できる', () => {
  const text = '😀 咆哮\r\n咆哮\r咆哮';
  const opts = { ...options, chapterLines: [3, 2, 2] };
  const { candidates } = analyzeRuby(text, 'kakuyomu', opts, tokenize);
  assert.deepEqual(candidates.map(c => [c.start, c.chapter, c.selected]), [[3, 1, true], [7, 2, true], [10, 3, true]]);
  assert.equal(applyRuby(text, text, 'kakuyomu', candidates, opts).applied, 3);
  assert.throws(() => analyzeRuby(text, 'kakuyomu', { ...opts, chapterLines: [4] }, tokenize), /章境界/);
});

test('正常候補の一括選択は手動の付け替えを優先する', () => {
  const text = '咆哮 咆哮 咆哮';
  const { candidates } = analyzeRuby(text, 'pixiv', options, tokenize);
  candidates[0].selected = false;
  candidates[1].selected = true;
  selectNormalRubyCandidates(text, 'pixiv', candidates, options);
  assert.deepEqual(candidates.map(candidate => candidate.selected), [false, true, false]);
  assert.equal(applyRuby(text, text, 'pixiv', candidates, options).text, '咆哮 [[rb:咆哮 > ほうこう]] 咆哮');
});

test('同梱データ3種で根拠のある候補を出し、頻度がなければ専門語の判定を続ける', () => {
  const read = filename => JSON.parse(readFileSync(new URL(`../assets/data/${filename}`, import.meta.url), 'utf8'));
  const bundled = { ...parseNovelReadings(read('novel-readings.json')), frequency: parseNovelFrequency(read('novel-wordfreq.json')) };
  const bundledOptions = { ...options, levels: read('kanji-levels.json'), novel: bundled };
  const text = '得意げ 咆哮 林床';
  const normal = analyzeRuby(text, 'pixiv', bundledOptions, tokenize);
  assert.deepEqual(normal.candidates.map(candidate => [candidate.base, candidate.source, candidate.readingSources]), [
    ['咆哮', 'frequency', ['kanaemi', 'wordnet']], ['林床', 'specialty', ['kanaemi']]
  ]);
  const noFrequency = analyzeRuby(text, 'pixiv', { ...bundledOptions, novel: { ...bundled, frequency: null } }, tokenize);
  assert.deepEqual(noFrequency.candidates.map(candidate => candidate.base), ['林床']);
});

test('破損した試作用辞書データを拒否する', () => {
  assert.throws(() => parseNovelFrequency({ schemaVersion: 1, unit: 'zipf', threshold: 3, entries: [['咆哮', 2], ['咆哮', 3]] }), /頻度データ/);
  assert.throws(() => parseNovelReadings({ glossary: [null], references: [], commonWords: [] }), /語彙データ/);
  assert.throws(() => parseNovelReadings({ glossary: [], references: [['咆哮', 'ほうこう']], commonWords: [] }), /語彙データ/);
});

test('文脈辞書は照合範囲と親文字の範囲を分け、独自辞書と既存記法を優先する', () => {
  const sources = ['kanjipedia'];
  const contexts = [
    { pattern: '夜の帳', base: '帳', baseOffset: 2, reading: 'とばり', sources },
    { pattern: '至難の業', base: '業', baseOffset: 3, reading: 'わざ', sources },
    { pattern: '露わに', base: '露', baseOffset: 0, reading: 'あら', sources }
  ];
  const novel = parseNovelReadings({ contexts, glossary: [], references: [], commonWords: [] });
  const settings = { ...options, novel };
  const tokenize = text => Array.from(text.matchAll(/手帳|業務|わに|[^\s]/gu), ([surface_form]) => ({ surface_form }));
  const text = '😀手帳、夜の帳。\r\n至難の業、業務。露わに。夜の《《帳》》。夜の\r\n帳。';
  const { candidates } = analyzeRuby(text, 'kakuyomu', settings, tokenize);
  assert.deepEqual(candidates.map(c => [c.base, c.reading, c.source]), [
    ['帳', 'とばり', 'context'], ['業', 'わざ', 'context'], ['露', 'あら', 'context']
  ]);
  assert.equal(candidates[0].start, text.indexOf('帳。'));
  assert.equal(applyRuby(text, text, 'kakuyomu', candidates, settings).text,
    '😀手帳、夜の｜帳《とばり》。\r\n至難の｜業《わざ》、業務。｜露《あら》わに。夜の《《帳》》。夜の\r\n帳。');
  const dictionary = [{ surface: '帳', reading: 'ちょう', action: 'ruby' }, { surface: '至', action: 'exclude' }];
  const authored = analyzeRuby('夜の帳。至難の業。', 'pixiv', { ...settings, dictionary }, tokenize);
  assert.deepEqual(authored.candidates.map(c => [c.reading, c.source]), [['ちょう', 'dictionary']]);
});

test('文脈辞書の重複は長い照合を優先し、破損時も他の語彙を利用できる', () => {
  const sources = ['kanjipedia'];
  const contexts = [
    { pattern: '夜の帳', base: '帳', baseOffset: 2, reading: 'とばり', sources },
    { pattern: '帳が下りた', base: '帳', baseOffset: 0, reading: 'ちょう', sources }
  ];
  const data = { glossary: [{ surface: '根茎', reading: 'こんけい', reason: 'specialty', sources }], references: [], commonWords: [] };
  const novel = parseNovelReadings({ ...data, contexts });
  const { candidates } = analyzeRuby('夜の帳が下りた。', 'pixiv', { ...options, novel }, tokenize);
  assert.deepEqual(candidates.map(c => c.reading), ['ちょう']);
  for (const invalidContexts of [null, [undefined], [contexts[0], contexts[0]], [{ ...contexts[0], baseOffset: 1 }]]) {
    const novel = parseNovelReadings({ ...data, contexts: invalidContexts });
    assert.equal(novel.contextDataInvalid, true);
    assert.deepEqual(novel.contexts, []);
    const { candidates } = analyzeRuby('根茎 夜の帳', 'pixiv', { ...options, novel }, tokenize);
    assert.deepEqual(candidates.map(c => c.base), ['根茎']);
  }
});
