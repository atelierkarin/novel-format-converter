const ORDER = ['1', 'pre1', '2', 'pre2', '3', '4', '5', '6', '7', '8', '9', '10'];
const HAN = /^\p{Script=Han}$/u;

/** Read externally supplied exclusive grades; no official data is implied. */
export function parseKanjiLevels(text) {
  if (typeof text !== 'string' || new TextEncoder().encode(text).length > 2 * 1024 * 1024) throw new Error('級データが大きすぎます。');
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('級データの JSON が不正です。'); }
  if (!data || data.schemaVersion !== 1 || typeof data.source !== 'string' || !data.source.trim() ||
      typeof data.edition !== 'string' || !data.edition.trim() || !data.grades ||
      typeof data.grades !== 'object' || Array.isArray(data.grades)) throw new Error('級データの形式が不正です。');
  const grades = Object.create(null);
  for (const [character, grade] of Object.entries(data.grades)) {
    if (!HAN.test(character) || !ORDER.includes(grade)) throw new Error('級データに不正な字または級があります。');
    grades[character] = grade;
  }
  return { source: data.source, edition: data.edition, grades };
}

export function classifyKanji(surface, levels, threshold) {
  const limit = ORDER.indexOf(threshold);
  if (limit < 0) throw new RangeError('不明な級です。');
  const grades = [], unknown = [];
  for (const character of surface) {
    if (character === '々' || !HAN.test(character)) continue;
    const grade = levels.grades[character];
    if (grade === undefined) { if (!unknown.includes(character)) unknown.push(character); }
    else if (!grades.includes(grade)) grades.push(grade);
  }
  return { grades, matches: grades.some(grade => ORDER.indexOf(grade) <= limit), unknown };
}
