import { parsePixiv } from '../formats/pixiv.js';
import { parseKakuyomu } from '../formats/kakuyomu.js';
import { validate } from './validate.js';
import { classifyKanji } from '../japanese/kanji-level.js';
import { alignRuby, toHiragana } from '../japanese/ruby-alignment.js';

function indexDictionary(entries) {
  const index = new Map();
  for (const entry of [...entries].sort((a, b) => b.surface.length - a.surface.length)) {
    const initial = entry.surface[0];
    if (!index.has(initial)) index.set(initial, []);
    index.get(initial).push(entry);
  }
  return index;
}

function matchDictionaries(raw, units, exclusions, dictionaries) {
  const ends = new Map(units.map((unit, index) => [unit.end, index + 1]));
  const occupied = new Uint8Array(units.length);
  const matches = new Map();

  function match(index, start, limit) {
    for (const entry of index.get(raw[start]) ?? []) {
      const endIndex = ends.get(start + entry.surface.length);
      if (endIndex !== undefined && endIndex <= limit && raw.startsWith(entry.surface, start)) {
        return { entry, endIndex };
      }
    }
    return null;
  }

  let excludedThrough = 0;
  if (exclusions.size) {
    for (let i = 0; i < units.length; i++) {
      const exclusion = match(exclusions, units[i].start, units.length);
      if (exclusion) excludedThrough = Math.max(excludedThrough, exclusion.endIndex);
      if (i < excludedThrough) {
        occupied[i] = 1;
        matches.set(i, { endIndex: i + 1 });
      }
    }
  }

  // Each lower-priority dictionary may only match within a gap left by the previous ones.
  for (const [index, sourceType] of dictionaries) {
    if (!index.size) continue;
    let limit = 0;
    for (let i = 0; i < units.length;) {
      if (occupied[i]) { i++; continue; }
      if (limit <= i) {
        limit = i + 1;
        while (limit < units.length && !occupied[limit]) limit++;
      }
      const result = match(index, units[i].start, limit);
      if (!result) { i++; continue; }
      matches.set(i, { ...result, sourceType });
      occupied.fill(1, i, result.endIndex);
      i = result.endIndex;
    }
  }
  return matches;
}

/** Analyze source text using an injected morphological tokenizer. */
export function analyzeRuby(text, source, options, tokenize) {
  if (!['pixiv', 'kakuyomu'].includes(source)) throw new RangeError('不明な入力形式です。');
  const tokens = source === 'pixiv' ? parsePixiv(text) : parseKakuyomu(text);
  const candidates = [], warnings = [], seen = new Set();
  const dictionary = options.dictionary ?? [];
  const exclusions = indexDictionary(dictionary.filter(entry => entry.action === 'exclude'));
  const dictionaries = [
    [indexDictionary(dictionary.filter(entry => entry.action === 'ruby')), 'dictionary'],
    [indexDictionary(options.jukujikun ?? []), 'jukujikun']
  ];
  const hasDictionaries = exclusions.size || dictionaries.some(([index]) => index.size);
  const groups = [];
  for (const token of tokens) {
    if (token.kind === 'ruby') {
      groups.push({ ruby: token });
    } else if (token.kind === 'text' && token.value === undefined) {
      const previous = groups.at(-1);
      if (previous && typeof previous.text === 'string' && previous.start + previous.text.length === token.start) previous.text += token.raw;
      else groups.push({ start: token.start, text: token.raw });
    } else groups.push({ protected: true });
  }
  for (const group of groups) {
    if (group.ruby) { const key = `${group.ruby.base}\u0000${toHiragana(group.ruby.reading)}`; seen.add(key); continue; }
    if (group.protected) continue;
    const lines = group.text.matchAll(/[^\r\n]+/g);
    for (const line of lines) {
      const raw = line[0], origin = group.start + line.index;
      const units = []; let cursor = 0, mismatch = false;
      for (const word of tokenize(raw)) {
        const surface = word.surface_form;
        if (typeof surface !== 'string' || !surface.length) { mismatch = true; break; }
        const at = raw.indexOf(surface, cursor);
        if (at < 0 || /\S/u.test(raw.slice(cursor, at))) { mismatch = true; break; }
        units.push({ ...word, start: at, end: at + surface.length }); cursor = at + surface.length;
      }
      if (/\S/u.test(raw.slice(cursor))) mismatch = true;
      if (mismatch) { warnings.push('TOKEN_MISMATCH'); continue; }
      const matches = hasDictionaries ? matchDictionaries(raw, units, exclusions, dictionaries) : null;
      for (let i = 0; i < units.length;) {
        const unit = units[i];
        const matched = matches?.get(i);
        i = matched?.endIndex ?? i + 1;
        if (matched && !matched.entry) continue;
        const entry = matched?.entry;
        const surface = entry?.surface ?? unit.surface_form;
        let reading = entry?.reading ?? unit.reading;
        const sourceType = matched?.sourceType ?? 'tokenizer';
        const grade = classifyKanji(surface, options.levels, options.threshold);
        if (entry || grade.matches || (options.includeUnknown && grade.unknown.length)) {
          const problems = [];
          if (!reading || (!entry && (reading === '*' || unit.word_type === 'UNKNOWN'))) { reading = null; problems.push('UNKNOWN_READING'); }
          if (grade.unknown.length) problems.push('UNKNOWN_GRADE');
          if (unit.pos_detail_1 === '固有名詞') problems.push('PROPER_NOUN');
          const aligned = reading && !entry ? alignRuby(surface, reading) : { base: surface, reading, ambiguous: false };
          if (aligned.ambiguous) problems.push('ALIGNMENT_AMBIGUOUS');
          const key = `${aligned.base}\u0000${aligned.reading === null ? '' : toHiragana(aligned.reading)}`;
          const repeated = Boolean(options.firstOnly && seen.has(key));
          const start = origin + unit.start;
          candidates.push({ id: `${start}:${start + aligned.base.length}`, start, end: start + aligned.base.length, base: aligned.base, reading: aligned.reading, grades: grade.grades, source: sourceType, warnings: problems, repeated, selected: problems.length === 0 && !repeated });
          seen.add(key);
        }
      }
    }
  }
  return { candidates, warnings };
}

/** Apply reviewed ranges to their unchanged source snapshot, in source notation. */
export function applyRuby(text, snapshot, source, candidates) {
  if (text !== snapshot) throw new Error('原稿が変更されています。再解析してください。');
  if (!['pixiv', 'kakuyomu'].includes(source)) throw new RangeError('不明な入力形式です。');
  const tokens = source === 'pixiv' ? parsePixiv(text) : parseKakuyomu(text);
  const ranges = [];
  for (const token of tokens) {
    if (token.kind !== 'text' || token.value !== undefined) continue;
    const end = token.start + token.raw.length;
    const previous = ranges.at(-1);
    if (previous && previous.end === token.start) previous.end = end;
    else ranges.push({ start: token.start, end });
  }
  const selected = candidates.filter(candidate => candidate.selected).slice().sort((a, b) => a.start - b.start);
  let previousEnd = 0;
  for (const candidate of selected) {
    const { start, end, base, reading } = candidate;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end <= start || end > text.length || text.slice(start, end) !== base) throw new Error('候補の原文位置が一致しません。');
    if (start < previousEnd) throw new Error('候補の範囲が重複しています。');
    if (!ranges.some(range => start >= range.start && end <= range.end)) throw new Error('保護された範囲には適用できません。');
    if (typeof reading !== 'string' || !reading.trim() || reading !== reading.trim() || base !== base.trim() || /[\u0000-\u001f\u007f-\u009f\[\]《》｜|<>]/u.test(reading) || /[\u0000-\u001f\u007f-\u009f\[\]《》｜|<>]/u.test(base)) throw new Error('親文字または読みが不正です。');
    if (validate({ kind: 'ruby', base, reading })) throw new Error('ルビの文字数制限を超えています。');
    previousEnd = end;
  }
  let result = text;
  for (const { start, end, base, reading } of selected.reverse()) {
    const ruby = source === 'pixiv' ? `[[rb:${base} > ${reading}]]` : `｜${base}《${reading}》`;
    result = result.slice(0, start) + ruby + result.slice(end);
  }
  return { text: result, applied: selected.length };
}
