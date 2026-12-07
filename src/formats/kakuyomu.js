export function parseKakuyomu(input) {
  const tokens = [];
  const pattern = /｜《|《《|[｜|][^｜|《》\r\n]*《|[\p{Script=Han}々〆ヶ]+《?|《/gu;
  let pos = 0, match;
  while ((match = pattern.exec(input))) {
    const start = match.index;
    if (start > pos) tokens.push({ kind: 'text', raw: input.slice(pos, start), start: pos });
    if (/^[\p{Script=Han}々〆ヶ]+$/u.test(match[0])) { tokens.push({ kind: 'text', raw: match[0], start }); pos = pattern.lastIndex; continue; }
    if (match[0] === '｜《') { tokens.push({ kind: 'text', raw: match[0], value: '《', start }); pos = pattern.lastIndex; continue; }
    const emphasis = match[0] === '《《';
    const close = emphasis ? '》》' : '》';
    const found = input.indexOf(close, pattern.lastIndex);
    const newline = input.slice(start).search(/[\r\n]/);
    const limit = newline < 0 ? input.length : start + newline;
    const end = found < 0 || found >= limit ? limit : found + close.length;
    const raw = input.slice(start, end);
    const token = { kind: 'invalid', raw, start };
    if (found >= 0 && found < limit && match[0] !== '《') {
      const content = input.slice(pattern.lastIndex, found);
      if (content && !/[《》｜|]/.test(content)) {
        if (emphasis) Object.assign(token, { kind: 'emphasis', text: content, mark: null });
        else {
          const base = match[0].slice(match[0][0] === '｜' || match[0][0] === '|' ? 1 : 0, -1);
          if (base && !/[《》]/.test(base)) Object.assign(token, { kind: 'ruby', base, reading: content });
        }
      }
    }
    tokens.push(token); pos = end; pattern.lastIndex = end;
  }
  if (pos < input.length) tokens.push({ kind: 'text', raw: input.slice(pos), start: pos });
  return tokens;
}

