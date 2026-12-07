import { convert } from './core/convert.js';
import { setupAutoRuby } from './auto-ruby-ui.js';
const $ = id => document.getElementById(id);
const input = $('input'), output = $('output'), source = $('source'), target = $('target');
const status = $('status'), list = $('diagnostics'), copy = $('copy');
let current = null;
let invalidateRuby = () => {};
function stale() {
  current = null; copy.disabled = true;
  invalidateRuby();
  status.textContent = '入力または設定が変更されました。再変換してください。';
}
for (const id of ['input', 'source', 'target', 'page-break', 'separator', 'chapter']) $(id).addEventListener(id === 'input' || id === 'separator' ? 'input' : 'change', stale);
$('swap').addEventListener('click', () => { [source.value, target.value] = [target.value, source.value]; stale(); });
$('convert').addEventListener('click', () => {
  current = convert(input.value, source.value, target.value, { pageBreak: $('page-break').value, pageBreakText: $('separator').value, chapter: $('chapter').value });
  output.value = current.text; list.replaceChildren();
  const errors = current.diagnostics.filter(d => d.severity === 'error').length;
  const warnings = current.diagnostics.length - errors;
  status.textContent = `ルビ: ${current.stats.ruby}件 / 傍点: ${current.stats.emphasis}件 / 警告: ${warnings}件 / エラー: ${errors}件${errors ? '（エラー箇所は原文を保持）' : ''}`;
  for (const diagnostic of current.diagnostics) {
    const item = document.createElement('li');
    item.textContent = `${diagnostic.severity === 'error' ? 'エラー' : '警告'} ${diagnostic.line}行 ${diagnostic.column}列: ${diagnostic.message}`;
    list.append(item);
  }
  copy.disabled = false;
});
$('clear').addEventListener('click', () => { input.value = ''; output.value = ''; list.replaceChildren(); current = null; copy.disabled = true; invalidateRuby(); status.textContent = '原稿を入力して変換してください。'; input.focus(); });
copy.addEventListener('click', async () => {
  if (!current) return;
  if (current.diagnostics.some(d => d.severity === 'error') && !window.confirm('エラーが残っています。このままコピーしますか？')) return;
  try { await navigator.clipboard.writeText(output.value); status.textContent = '結果をコピーしました。'; }
  catch { output.focus(); output.select(); status.textContent = 'コピーできませんでした。選択された結果を手動でコピーしてください。'; }
});

invalidateRuby = setupAutoRuby({ input, source, target, invalidateResult() {
  current = null; copy.disabled = true;
  status.textContent = '自動ルビの設定または候補が変更されました。再適用してください。';
}, publish(result, message) {
  current = result; output.value = result.text; list.replaceChildren();
  for (const diagnostic of result.diagnostics) {
    const item = document.createElement('li');
    item.textContent = `${diagnostic.severity === 'error' ? 'エラー' : '警告'} ${diagnostic.line}行 ${diagnostic.column}列: ${diagnostic.message}`;
    list.append(item);
  }
  status.textContent = message; copy.disabled = false;
} });
