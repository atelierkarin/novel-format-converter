const MAX_BYTES = 2 * 1024 * 1024;
const MAX_ENTRIES = 10000;
const INVALID = /[\u0000-\u001f\u007f-\u009f\[\]《》｜|<>]/u;

/** Parse an in-memory UTF-8 user dictionary without changing the current one. */
export function parseUserDictionary(text) {
  if (typeof text !== 'string' || new TextEncoder().encode(text).length > MAX_BYTES) {
    throw new Error('辞書は UTF-8 で 2 MiB 以下にしてください。');
  }
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('辞書の JSON が不正です。'); }
  if (!data || data.schemaVersion !== 1 || !Array.isArray(data.entries) || data.entries.length > MAX_ENTRIES) {
    throw new Error('辞書の形式または件数が不正です。');
  }
  const seen = new Set();
  const entries = data.entries.map(entry => {
    if (!entry || typeof entry.surface !== 'string' || !entry.surface.trim() || entry.surface !== entry.surface.trim() || INVALID.test(entry.surface) ||
        typeof entry.reading !== 'string' || INVALID.test(entry.reading) ||
        !['ruby', 'exclude'].includes(entry.action) ||
        (entry.action === 'ruby' ? !entry.reading.trim() || entry.reading !== entry.reading.trim() : entry.reading !== '') || seen.has(entry.surface)) {
      throw new Error('辞書に不正または重複したエントリーがあります。');
    }
    seen.add(entry.surface);
    return { surface: entry.surface, reading: entry.reading, action: entry.action };
  });
  return { schemaVersion: 1, entries };
}
