import test from 'node:test';
import assert from 'node:assert/strict';
import * as dictionary from '../src/japanese/user-dictionary.js';
const { parseUserDictionary } = dictionary;

test('独自辞書はルビと除外のエントリーを読み込む', () => {
  const input = JSON.stringify({ schemaVersion: 1, entries: [
    { surface: '架空の薬草', reading: 'かくうのやくそう', action: 'ruby' },
    { surface: '既知の語', reading: '', action: 'exclude' }
  ] });
  assert.deepEqual(parseUserDictionary(input).entries, JSON.parse(input).entries);
});

test('CSVと互換JSONでカタカナ・コンマ・引用符・除外を往復できる', () => {
  const entries = [
    { surface: '架空,"語"', reading: 'カクウ,ゴ', action: 'ruby' },
    { surface: '既知の語', reading: '', action: 'exclude' }
  ];
  const csv = '\uFEFFsurface,reading,action\r\n"架空,""語""","カクウ,ゴ",ruby\r\n既知の語,,exclude\r\n';
  assert.deepEqual(dictionary.parseUserDictionaryCsv(csv).entries, entries);
  assert.deepEqual(dictionary.parseUserDictionaryCsv(dictionary.serializeUserDictionary(entries, 'csv')).entries, entries);
  assert.deepEqual(parseUserDictionary(dictionary.serializeUserDictionary(entries, 'json')).entries, entries);
});

test('CSVは不正な引用・列数・改行入りの語・重複・上限超過を拒否する', () => {
  const header = 'surface,reading,action\n';
  for (const input of [
    'reading,surface,action\nかくう,架空,ruby',
    header + '"架空,かくう,ruby',
    header + '"架空"x,かくう,ruby',
    header + '架空,かくう,ruby,余分',
    header + '"架\n空",かくう,ruby',
    header + '架空,かくう,ruby\n架空,,exclude',
    header + Array.from({ length: 10001 }, (_, i) => `語${i},,exclude\n`).join(''),
    header + '語'.repeat(700000)
  ]) assert.throws(() => dictionary.parseUserDictionaryCsv(input), /辞書|CSV/);
  assert.deepEqual(dictionary.parseUserDictionaryCsv(header).entries, []);
});

test('有効な辞書だけを結合し、同一登録をまとめ、競合する読みを拒否する', () => {
  const first = { surface: '架空', reading: 'カクウ', action: 'ruby' };
  const second = { surface: '既知', reading: '', action: 'exclude' };
  const dictionaries = [
    { name: '一', enabled: true, entries: [first] },
    { name: '二', enabled: true, entries: [first, second] },
    { name: '三', enabled: false, entries: [{ ...first, reading: 'かり' }] }
  ];
  assert.deepEqual(dictionary.combineUserDictionaries(dictionaries), [first, second]);
  assert.throws(() => dictionary.combineUserDictionaries([
    ...dictionaries.slice(0, 2), { ...dictionaries[2], enabled: true }
  ]), /架空.*競合/);
  assert.deepEqual(dictionary.parseSavedDictionaries(JSON.stringify({ schemaVersion: 1, dictionaries })), dictionaries);
  assert.throws(() => dictionary.parseSavedDictionaries('{"schemaVersion":1,"dictionaries":[null]}'), /辞書/);
});

test('書き出しは2 MiBちょうどのJSONを往復でき、再読込できない形式はエラーにする', () => {
  const limit = 2 * 1024 * 1024;
  const head = '{"schemaVersion":1,"entries":[{"surface":"架空","reading":"';
  const tail = '","action":"ruby"}]}';
  const json = head + 'a'.repeat(limit - Buffer.byteLength(head + tail)) + tail;
  const { entries } = parseUserDictionary(json);
  const exported = dictionary.serializeUserDictionary(entries, 'json');
  assert.equal(Buffer.byteLength(exported), limit);
  assert.equal(parseUserDictionary(exported).entries[0].reading.length, entries[0].reading.length);

  const csv = 'surface,reading,action\r\n' + Array.from({ length: 10000 }, (_, i) =>
    `語${i},${'あ'.repeat(59)},ruby\r\n`).join('');
  const csvEntries = dictionary.parseUserDictionaryCsv(csv).entries;
  assert.deepEqual(dictionary.parseUserDictionaryCsv(dictionary.serializeUserDictionary(csvEntries, 'csv')).entries, csvEntries);
  assert.throws(() => dictionary.serializeUserDictionary(csvEntries, 'json'), /2 MiB/);

  const csvHead = 'surface,reading,action\n架空,';
  const csvTail = ',ruby';
  const maxCsv = csvHead + 'a'.repeat(limit - Buffer.byteLength(csvHead + csvTail)) + csvTail;
  const maxCsvEntries = dictionary.parseUserDictionaryCsv(maxCsv).entries;
  const exportedCsv = dictionary.serializeUserDictionary(maxCsvEntries, 'csv');
  assert.equal(Buffer.byteLength(exportedCsv), limit);
  assert.equal(dictionary.parseUserDictionaryCsv(exportedCsv).entries[0].reading.length, maxCsvEntries[0].reading.length);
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
