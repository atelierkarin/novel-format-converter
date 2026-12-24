import { alignRuby, toHiragana } from './ruby-alignment.js';
import { isRubyField, validate } from '../core/validate.js?v=1.5.0';

const READING_SOURCES = new Set(['kanaemi', 'wordnet', 'ipadic', 'daijisen', 'kanjipedia']);
const isReading = reading => typeof reading === 'string' && /^[ぁ-ゖァ-ヶー]+$/u.test(reading);
const hasSources = sources => Array.isArray(sources) && sources.length > 0 &&
  sources.every(source => READING_SOURCES.has(source));

export function readingComparisonKey(reading) {
  const wideKana = reading.replace(/[\uFF66-\uFF9F]+/gu, kana => kana.normalize('NFKC'));
  return toHiragana(wideKana.normalize('NFC'));
}

export function novelWordReason(unit, grade, data, unrestricted) {
  if (grade.grades.length === 0 && grade.unknown.length === 0) return null;
  const surface = unit.surface_form;
  const basic = unit.basic_form && unit.basic_form !== '*' ? unit.basic_form : surface;
  if (data.commonWords?.has(surface) || data.commonWords?.has(basic)) return null;
  if (unit.pos_detail_1 === '固有名詞') return { source: 'proper-noun' };
  const table = data.frequency;
  if (!table || (!unrestricted && !grade.matches)) return null;
  const frequency = table.words.get(basic) ?? table.words.get(surface);
  return frequency <= table.threshold ? { source: 'frequency', frequency } : null;
}

export function novelReading(surface, unit, entry, source, data, singleUnit) {
  if (entry?.reading) {
    return {
      base: entry.base ?? surface, reading: entry.reading,
      warnings: [], readingSources: entry.sources ?? []
    };
  }

  const warnings = [];
  const references = data.readings?.get(surface) ?? [];
  const morphReading = singleUnit && unit.word_type !== 'UNKNOWN' && unit.reading !== '*' ? unit.reading : null;
  const normalized = morphReading ? readingComparisonKey(morphReading) : null;
  const supplied = normalized ?? (references.length === 1 ? references[0].reading : null);
  const supporting = references.find(reference => reference.reading === supplied);

  if (!supplied) warnings.push('UNKNOWN_READING');
  if (supplied && !normalized) warnings.push('REFERENCE_READING');
  if (references.length > 1) warnings.push('AMBIGUOUS_READING');
  if (normalized && references.length && !supporting) warnings.push('READING_DISAGREEMENT');
  if (source === 'proper-noun') warnings.push('PROPER_NOUN');

  const aligned = supplied ? alignRuby(surface, supplied) : { base: surface, reading: null };
  if (aligned.ambiguous) warnings.push('ALIGNMENT_AMBIGUOUS');
  // Alternatives in the reference data describe the full surface, including any okurigana.
  const readingAlternatives = aligned.base === surface ? references : [];
  return { base: aligned.base, reading: aligned.reading, warnings, readingSources: supporting?.sources ?? [], readingAlternatives };
}

export function parseNovelFrequency(data) {
  if (!data || data.schemaVersion !== 1 || data.unit !== 'zipf' ||
      !Number.isFinite(data.threshold) || data.threshold < 0 || data.threshold > 9 ||
      !Array.isArray(data.entries) || !data.entries.length || data.entries.length > 300_000) {
    throw new Error('語の頻度データの形式が不正です。');
  }
  const words = new Map();
  for (const entry of data.entries) {
    if (!Array.isArray(entry) || entry.length !== 2) throw new Error('語の頻度データに不正な項目があります。');
    const [key, score] = entry;
    if (typeof key !== 'string' || !key || /\s/u.test(key) || words.has(key) ||
        !Number.isFinite(score) || score <= 0 || score > 9) {
      throw new Error('語の頻度データに不正な項目があります。');
    }
    words.set(key, score);
  }
  return { threshold: data.threshold, words };
}

function parseNovelContexts(entries) {
  if (!Array.isArray(entries)) throw new Error('文脈辞書の形式が不正です。');
  const patterns = new Set();
  return entries.map(entry => {
    const { pattern, base, baseOffset, reading, sources } = entry ?? {};
    if (!isRubyField(pattern) || patterns.has(pattern) || !isRubyField(base) || !isReading(reading) ||
        !Number.isSafeInteger(baseOffset) || baseOffset < 0 || !pattern.startsWith(base, baseOffset) ||
        !hasSources(sources) || validate({ kind: 'ruby', base, reading })) {
      throw new Error('文脈辞書に不正な項目があります。');
    }
    patterns.add(pattern);
    return { surface: pattern, base, baseOffset, reading, sources };
  });
}

export function parseNovelReadings(data) {
  const error = () => new Error('語彙データの形式が不正です。');
  if (!Array.isArray(data?.glossary) || !Array.isArray(data.references) || !Array.isArray(data.commonWords)) throw error();
  const isWord = word => typeof word === 'string' && word.length > 0 && !/\s|[\[\]《》｜|<>\u0000-\u001f\u007f-\u009f]/u.test(word);

  const surfaces = new Set();
  for (const entry of data.glossary) {
    const surface = entry?.surface;
    const base = entry?.base ?? surface;
    if (!isWord(surface) || surfaces.has(surface) || !isWord(base) || !surface.startsWith(base) ||
        !['specialty', 'special-reading', 'difficult'].includes(entry.reason) ||
        (entry.reading !== undefined && (!isReading(entry.reading) || !hasSources(entry.sources))) ||
        (base !== surface && (!isReading(surface.slice(base.length)) || entry.reading === undefined))) throw error();
    surfaces.add(surface);
  }

  const readings = new Map();
  for (const entry of data.references) {
    if (!Array.isArray(entry) || entry.length !== 2) throw error();
    const [surface, choices] = entry;
    if (!isWord(surface) || readings.has(surface) || !Array.isArray(choices) ||
        choices.some(choice => !isReading(choice?.reading) || !hasSources(choice.sources))) throw error();
    const keys = new Set(choices.map(choice => readingComparisonKey(choice.reading)));
    if (keys.size !== choices.length) throw error();
    readings.set(surface, choices.map(choice => ({ ...choice, reading: readingComparisonKey(choice.reading) })));
  }
  if (data.commonWords.some(word => !isWord(word))) throw error();
  const result = { glossary: data.glossary, readings, commonWords: new Set(data.commonWords), contexts: [] };
  if (data.contexts !== undefined) {
    try { result.contexts = parseNovelContexts(data.contexts); }
    catch { result.contextDataInvalid = true; }
  }
  return result;
}
