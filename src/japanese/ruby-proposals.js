import { isRubyField, validate } from '../core/validate.js?v=1.5.0';

export const MAX_PROPOSAL_BYTES = 2 * 1024 * 1024;
const MAX_PROPOSALS = 10_000;

export function parseRubyProposals(text) {
  if (new TextEncoder().encode(text).length > MAX_PROPOSAL_BYTES) {
    throw new Error('提案 JSON は UTF-8 で 2 MiB 以下にしてください。');
  }
  let entries;
  try { entries = JSON.parse(text.replace(/^\uFEFF/u, '')); }
  catch { throw new Error('提案の JSON 構文が不正です。'); }
  if (!Array.isArray(entries) || entries.length === 0 || entries.length > MAX_PROPOSALS) {
    throw new Error('提案は 1 件以上、1 万件以下の JSON 配列にしてください。');
  }

  const groups = new Map();
  for (const [index, entry] of entries.entries()) {
    const { base, reading } = entry ?? {};
    if (!isRubyField(base) || !isRubyField(reading, true)) {
      throw new Error(`提案の ${index + 1} 件目の表記または読みが不正です。`);
    }
    const invalid = validate({ kind: 'ruby', base, reading });
    if (invalid) throw new Error(`提案の ${index + 1} 件目: ${invalid[1]}`);
    if (!groups.has(base)) groups.set(base, new Set());
    if (reading !== '') groups.get(base).add(reading);
  }
  return Array.from(groups, ([surface, readings]) => ({ surface, readings: [...readings] }));
}
