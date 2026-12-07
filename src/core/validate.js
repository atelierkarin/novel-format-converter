export function validate(token) {
  if (token.kind === 'invalid') return ['INVALID_SYNTAX', '不正または曖昧な記法です。原文を確認してください。'];
  if (token.kind === 'ruby' && ([...token.base].length > 20 || [...token.reading].length > 50)) return ['RUBY_TOO_LONG', 'ルビは親文字20文字、読み50文字以内にしてください。'];
  return null;
}
