import { parsePixiv } from '../formats/pixiv.js';
import { parseKakuyomu } from '../formats/kakuyomu.js';
import { validate } from './validate.js';
import { classifyKanji } from '../japanese/kanji-level.js';
import { alignRuby, toHiragana } from '../japanese/ruby-alignment.js';

/** Analyze source text using an injected morphological tokenizer. */
export function analyzeRuby(text, source, options, tokenize) {
  if (!['pixiv', 'kakuyomu'].includes(source)) throw new RangeError('不明な入力形式です。');
  const tokens = source === 'pixiv' ? parsePixiv(text) : parseKakuyomu(text);
  const candidates = [], warnings = [], seen = new Set();
  const dictionary = [...(options.dictionary ?? [])].sort((a, b) => b.surface.length - a.surface.length);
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
      for (let i = 0; i < units.length;) {
        const unit = units[i];
        const entry = dictionary.find(item => raw.startsWith(item.surface, unit.start) && units.some(end => end.end === unit.start + item.surface.length));
        let surface = unit.surface_form, reading = unit.reading, sourceType = 'tokenizer', endIndex = i + 1;
        if (entry) {
          while (endIndex < units.length && units[endIndex - 1].end < unit.start + entry.surface.length) endIndex++;
          if (entry.action === 'exclude') { i = endIndex; continue; }
          surface = entry.surface; reading = entry.reading; sourceType = 'dictionary';
        }
        const grade = classifyKanji(surface, options.levels, options.threshold);
        if (entry || grade.matches || (options.includeUnknown && grade.unknown.length)) {
          const problems = [];
          if (!reading || reading === '*' || (sourceType === 'tokenizer' && unit.word_type === 'UNKNOWN')) { reading = null; problems.push('UNKNOWN_READING'); }
          if (grade.unknown.length) problems.push('UNKNOWN_GRADE');
          if (unit.pos_detail_1 === '固有名詞') problems.push('PROPER_NOUN');
          const aligned = reading && sourceType !== 'dictionary' ? alignRuby(surface, reading) : { base: surface, reading: reading ? toHiragana(reading) : null, ambiguous: false };
          if (aligned.ambiguous) problems.push('ALIGNMENT_AMBIGUOUS');
          const key = `${aligned.base}\u0000${aligned.reading}`;
          const repeated = Boolean(options.firstOnly && seen.has(key));
          const start = origin + unit.start;
          candidates.push({ id: `${start}:${start + aligned.base.length}`, start, end: start + aligned.base.length, base: aligned.base, reading: aligned.reading, grades: grade.grades, source: sourceType, warnings: problems, repeated, selected: problems.length === 0 && !repeated });
          seen.add(key);
        }
        i = endIndex;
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
