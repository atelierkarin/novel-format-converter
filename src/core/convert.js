import { parsePixiv } from '../formats/pixiv.js';
import { parseKakuyomu } from '../formats/kakuyomu.js';
import { validate } from './validate.js';

/** Convert a manuscript without accessing the DOM or external services. */
export function convert(text, source, target, options = {}) {
  if (!['pixiv', 'kakuyomu'].includes(source) || !['pixiv', 'kakuyomu'].includes(target)) throw new RangeError('Unknown format');
  const stats = { ruby: 0, emphasis: 0, unsupported: 0 };
  const diagnostics = [];
  if (source === target) return { text, diagnostics, stats };
  const tokens = source === 'pixiv' ? parsePixiv(text) : parseKakuyomu(text);
  let line = 1, column = 1, cursor = 0;
  function report(token, code, severity, message) {
    for (; cursor < token.start; cursor++) { if (text[cursor] === '\n') { line++; column = 1; } else column++; }
    diagnostics.push({ code, severity, message, span: { start: token.start, end: token.start + token.raw.length }, line, column });
  }
  const result = tokens.map(token => {
    const issue = validate(token);
    if (issue) { report(token, issue[0], 'error', issue[1]); return token.raw; }
    if (token.kind === 'text') {
      const value = token.value ?? token.raw;
      if (target !== 'kakuyomu') return value;
      if (/[｜|]《/.test(value)) report(token, 'AMBIGUOUS_LITERAL', 'warning', '縦線と括弧の組合せは投稿画面で確認してください。');
      return value.replace(/《/g, '｜《');
    }
    if (token.kind === 'ruby') { stats.ruby++; return target === 'pixiv' ? `[[rb:${token.base} > ${token.reading}]]` : `｜${token.base}《${token.reading}》`; }
    if (token.kind === 'emphasis') {
      stats.emphasis++;
      if (target === 'kakuyomu' && token.mark !== '﹅') report(token, 'EMPHASIS_MARK_LOSS', 'warning', '傍点の種類は失われます。');
      return target === 'pixiv' ? `[[emphasismark:${token.text}>﹅]]` : `《《${token.text}》》`;
    }
    if (token.kind === 'pageBreak' && options.pageBreak && options.pageBreak !== 'keep') {
      report(token, 'LOSSY_TRANSFORM', 'warning', '改ページを本文に置換しました。');
      return options.pageBreak === 'blank' ? '\n\n' : (options.pageBreakText ?? '＊　＊　＊');
    }
    if (token.kind === 'chapter' && options.chapter === 'text') { report(token, 'LOSSY_TRANSFORM', 'warning', '章見出しを本文に置換しました。'); return `\n${token.title}\n`; }
    stats.unsupported++;
    report(token, 'UNSUPPORTED_TAG', 'warning', '未対応のタグを保持しました。投稿前に確認してください。');
    return token.raw;
  }).join('');
  return { text: result, diagnostics, stats };
}

