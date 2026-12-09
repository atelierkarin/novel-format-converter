export function lineStarts(text) {
  return [0, ...Array.from(text.matchAll(/\r\n|[\r\n]/g), match => match.index + match[0].length)];
}

export function chapterStarts(text, tokens, chapterLines = []) {
  const starts = new Set([0]);
  for (const token of tokens) {
    if (token.kind === 'chapter') starts.add(token.start);
  }
  if (chapterLines.length) {
    const lines = lineStarts(text);
    for (const line of chapterLines) {
      if (!Number.isInteger(line) || line < 1 || lines[line - 1] === undefined || lines[line - 1] >= text.length) {
        throw new RangeError('章境界には原稿内の行番号を指定してください。');
      }
      starts.add(lines[line - 1]);
    }
  }
  return [...starts].sort((a, b) => a - b);
}

export function chapterAt(starts, position) {
  let low = 0, high = starts.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (starts[middle] <= position) low = middle + 1;
    else high = middle;
  }
  return low;
}
