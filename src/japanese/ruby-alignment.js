export function toHiragana(reading) {
  return reading.replace(/[ァ-ヶ]/g, character => String.fromCharCode(character.charCodeAt(0) - 0x60));
}

/** Keep the original suffix outside ruby only when it matches the reading. */
export function alignRuby(surface, reading) {
  const normalized = toHiragana(reading);
  const suffix = surface.match(/[ぁ-ゖァ-ヶー]+$/u)?.[0] ?? '';
  const suffixReading = toHiragana(suffix);
  const matching = suffix && normalized.endsWith(suffixReading) && normalized.length > suffixReading.length;
  const base = matching ? surface.slice(0, -suffix.length) : surface;
  return {
    base,
    reading: matching ? normalized.slice(0, -suffixReading.length) : normalized,
    suffix: matching ? suffix : '',
    ambiguous: Boolean((suffix && !matching) || /[ぁ-ゖァ-ヶ]/u.test(base))
  };
}
