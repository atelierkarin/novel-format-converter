export const MAX_DICTIONARY_BYTES = 2 * 1024 * 1024;
const MAX_ENTRIES = 10000;
const CSV_HEADER = 'surface,reading,action';
const INVALID = /[\u0000-\u001f\u007f-\u009f\u2028\u2029\ud800-\udfff\[\]《》｜|<>]/u;

function fileText(text) {
  if (typeof text !== 'string' || new TextEncoder().encode(text).length > MAX_DICTIONARY_BYTES) {
    throw new Error('辞書は UTF-8 で 2 MiB 以下にしてください。');
  }
  return text.replace(/^\uFEFF/u, '');
}

function readJson(text) {
  try { return JSON.parse(text); } catch { throw new Error('辞書の JSON が不正です。'); }
}

export function validateDictionaryEntries(entries) {
  if (!Array.isArray(entries) || entries.length > MAX_ENTRIES) {
    throw new Error('辞書は 1 万件以下にしてください。');
  }
  const seen = new Set();
  return entries.map((entry, index) => {
    if (!entry || typeof entry.surface !== 'string' || !entry.surface.trim() || entry.surface !== entry.surface.trim() || INVALID.test(entry.surface) ||
        typeof entry.reading !== 'string' || INVALID.test(entry.reading) ||
        !['ruby', 'exclude'].includes(entry.action) ||
        (entry.action === 'ruby' ? !entry.reading.trim() || entry.reading !== entry.reading.trim() : entry.reading !== '')) {
      throw new Error(`辞書の ${index + 1} 件目の表記、読み、または処理が不正です。`);
    }
    if (seen.has(entry.surface)) {
      throw new Error(`辞書に同じ表記「${entry.surface}」が複数あります。`);
    }
    seen.add(entry.surface);
    return { surface: entry.surface, reading: entry.reading, action: entry.action };
  });
}

/** Parse an in-memory UTF-8 user dictionary without changing the current one. */
export function parseUserDictionary(text) {
  const data = readJson(fileText(text));
  if (data?.schemaVersion !== 1) throw new Error('辞書のスキーマが不正です。');
  return { schemaVersion: 1, entries: validateDictionaryEntries(data.entries) };
}

export function parseUserDictionaryCsv(input) {
  const text = fileText(input);
  const unquoted = /[^",\r\n]*/y;
  const entries = [];
  let hasHeader = false;
  for (let offset = 0; offset < text.length;) {
    const row = [];
    for (;;) {
      if (text[offset] === '"') {
        const start = ++offset;
        for (;;) {
          offset = text.indexOf('"', offset);
          if (offset < 0) throw new Error('辞書 CSV の引用符が閉じていません。');
          if (text[offset + 1] !== '"') break;
          offset += 2;
        }
        row.push(text.slice(start, offset).replaceAll('""', '"'));
        offset++;
      } else {
        unquoted.lastIndex = offset;
        row.push(unquoted.exec(text)[0]);
        offset = unquoted.lastIndex;
      }
      if (text[offset] !== ',') break;
      if (row.length === 3) throw new Error('辞書 CSV の列数が不正です。');
      offset++;
    }
    if (row.length !== 3 || (offset < text.length && !['\r', '\n'].includes(text[offset]))) {
      throw new Error('辞書 CSV の列数または引用符が不正です。');
    }
    if (text[offset] === '\r') offset++;
    if (text[offset] === '\n') offset++;
    if (!hasHeader) {
      if (row.join(',') !== CSV_HEADER) throw new Error(`辞書 CSV のヘッダーは ${CSV_HEADER} にしてください。`);
      hasHeader = true;
    } else {
      const [surface, reading, action] = row;
      entries.push({ surface, reading, action });
      if (entries.length > MAX_ENTRIES) throw new Error('辞書は 1 万件以下にしてください。');
    }
  }
  if (!hasHeader) throw new Error('辞書 CSV にヘッダーがありません。');
  return { schemaVersion: 1, entries: validateDictionaryEntries(entries) };
}

export function serializeUserDictionary(entries, format) {
  let text;
  if (format === 'json') {
    text = JSON.stringify({ schemaVersion: 1, entries });
  } else {
    const escape = value => /[",\r\n]/u.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
    const rows = entries.map(({ surface, reading, action }) => [surface, reading, action].map(escape).join(','));
    text = [CSV_HEADER, ...rows].join('\n');
  }
  if (new TextEncoder().encode(text).length > MAX_DICTIONARY_BYTES) {
    throw new Error(format === 'json'
      ? 'JSON が 2 MiB を超えます。CSV で書き出すか、辞書を分けてください。'
      : 'CSV が 2 MiB を超えます。辞書を分けてください。');
  }
  return text;
}

export function validateDictionaryName(name) {
  if (typeof name !== 'string' || !name || name !== name.trim() ||
      Array.from(name).length > 100 || /[\u0000-\u001f\u007f-\u009f\u2028\u2029\ud800-\udfff]/u.test(name)) {
    throw new Error('辞書名は改行や制御文字を含まない 1〜100 文字にしてください。');
  }
  return name;
}

export function combineUserDictionaries(dictionaries) {
  const entries = new Map();
  for (const { enabled, entries: words } of dictionaries) {
    if (!enabled) continue;
    for (const entry of words) {
      const previous = entries.get(entry.surface);
      if (previous && (previous.reading !== entry.reading || previous.action !== entry.action)) {
        throw new Error(`「${entry.surface}」の登録が有効な辞書間で競合しています。先に片方の辞書を無効にするか、表記・読み・処理を見直してください。`);
      }
      entries.set(entry.surface, entry);
    }
  }
  return [...entries.values()];
}

export function parseSavedDictionaries(text) {
  const data = readJson(text);
  if (data?.schemaVersion !== 1 || !Array.isArray(data.dictionaries)) {
    throw new Error('保存した辞書の形式が不正です。');
  }
  const names = new Set();
  const dictionaries = data.dictionaries.map(dictionary => {
    const name = validateDictionaryName(dictionary?.name);
    if (names.has(name) || typeof dictionary.enabled !== 'boolean') throw new Error('保存した辞書の設定が不正です。');
    names.add(name);
    return { name, enabled: dictionary.enabled, entries: validateDictionaryEntries(dictionary.entries) };
  });
  combineUserDictionaries(dictionaries);
  return dictionaries;
}
