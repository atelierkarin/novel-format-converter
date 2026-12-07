export function parsePixiv(input) {
  const tokens = [];
  const pattern = /\[\[(?:rb|emphasismark|jumpuri):|\[(?:[A-Za-z][\w]*)(?::|\])/g;
  let pos = 0, match;
  while ((match = pattern.exec(input))) {
    const start = match.index;
    if (start > pos) tokens.push({ kind: 'text', raw: input.slice(pos, start), start: pos });
    const double = match[0].startsWith('[[');
    const close = double ? ']]' : ']';
    const lineEnd = input.slice(start).search(/[\r\n]/);
    const limit = lineEnd < 0 ? input.length : start + lineEnd;
    const found = !double && match[0].endsWith(']') ? start + match[0].length - 1 : input.indexOf(close, start + match[0].length);
    const end = found < 0 || found >= limit ? limit : found + close.length;
    const raw = input.slice(start, end);
    const token = { kind: 'unsupported', raw, start };
    if (found < 0 || found >= limit) token.kind = 'invalid';
    else if (double && /^\[\[(?:rb|emphasismark):/.test(raw)) {
      const parts = raw.slice(raw.indexOf(':') + 1, -2).split('>');
      const clean = s => s.replace(/^[ \t]+|[ \t]+$/g, '');
      const values = parts.map(clean);
      if (parts.length !== 2 || values.some(x => !x) || /[\[\]《》]/.test(values.join(''))) token.kind = 'invalid';
      else if (raw.startsWith('[[rb:')) Object.assign(token, { kind: 'ruby', base: values[0], reading: values[1] });
      else if ([...values[1]].length !== 1) token.kind = 'invalid';
      else Object.assign(token, { kind: 'emphasis', text: values[0], mark: values[1] });
    } else if (raw === '[newpage]') token.kind = 'pageBreak';
    else if (/^\[chapter:[^\[\]]+\]$/.test(raw)) Object.assign(token, { kind: 'chapter', title: raw.slice(9, -1) });
    tokens.push(token); pos = end; pattern.lastIndex = end;
  }
  if (pos < input.length) tokens.push({ kind: 'text', raw: input.slice(pos), start: pos });
  return tokens;
}

