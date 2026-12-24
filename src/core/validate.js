const INVALID_RUBY_FIELD = /[\u0000-\u001f\u007f-\u009f\u2028\u2029\ud800-\udfff\[\]《》｜|<>]/u;

export function isRubyField(value, allowEmpty = false) {
  return typeof value === 'string' && (allowEmpty || value.length > 0) &&
    value === value.trim() && !INVALID_RUBY_FIELD.test(value);
}

export function validate(token) {
  if (token.kind === 'invalid') return ['INVALID_SYNTAX', '不正または曖昧な記法です。原文を確認してください。'];
  if (token.kind === 'ruby' && ([...token.base].length > 20 || [...token.reading].length > 50)) return ['RUBY_TOO_LONG', 'ルビは親文字20文字、読み50文字以内にしてください。'];
  return null;
}
