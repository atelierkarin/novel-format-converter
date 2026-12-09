import { convert } from './core/convert.js';
import { getConversionOptions } from './conversion-options.js';
import { setupAutoRuby } from './auto-ruby-ui.js?v=1.3-preview.2';
const $ = id => document.getElementById(id);
const input = $('input'), output = $('output'), source = $('source'), target = $('target');
const status = $('status'), list = $('diagnostics'), copy = $('copy');
const formatNames = { pixiv: 'Pixiv', kakuyomu: 'カクヨム' };
const initialStatus = '原稿を入力して、下のタブから操作を選んでください。';
let current = null;

function invalidateResult(message = '入力または設定が変更されました。結果を更新してください。') {
  current = null;
  copy.disabled = true;
  status.textContent = message;
}

function publish(result, mode, from, to, message) {
  current = result;
  output.value = result.text;
  list.replaceChildren();
  for (const diagnostic of result.diagnostics) {
    const item = document.createElement('li');
    item.textContent = `${diagnostic.severity === 'error' ? 'エラー' : '警告'} ${diagnostic.line}行 ${diagnostic.column}列: ${diagnostic.message}`;
    list.append(item);
  }
  if (result.diagnostics.some(diagnostic => diagnostic.severity === 'error')) $('conversion-details').open = true;
  const format = from === to ? formatNames[to] : `${formatNames[from]} → ${formatNames[to]}`;
  status.textContent = `${mode}（${format}） / ${message}`;
  copy.disabled = false;
}

const invalidateRuby = setupAutoRuby({
  input,
  invalidateResult: () => invalidateResult('ルビの設定または候補が変更されました。結果を更新してください。'),
  publish: (result, message, from, to) => publish(result, 'ルビ', from, to, message)
});

function sharedSettingsChanged() {
  invalidateResult();
  invalidateRuby();
}
for (const id of ['input', 'page-break', 'separator', 'chapter']) {
  $(id).addEventListener(id === 'input' || id === 'separator' ? 'input' : 'change', sharedSettingsChanged);
}
for (const field of [source, target]) field.addEventListener('change', () => invalidateResult());
$('swap').addEventListener('click', () => {
  [source.value, target.value] = [target.value, source.value];
  invalidateResult();
});
$('convert').addEventListener('click', () => {
  const result = convert(input.value, source.value, target.value, getConversionOptions());
  const errors = result.diagnostics.filter(diagnostic => diagnostic.severity === 'error').length;
  const warnings = result.diagnostics.length - errors;
  const message = `ルビ: ${result.stats.ruby}件 / 傍点: ${result.stats.emphasis}件 / 警告: ${warnings}件 / エラー: ${errors}件${errors ? '（エラー箇所は原文を保持）' : ''}`;
  publish(result, '通常変換', source.value, target.value, message);
});
$('clear').addEventListener('click', () => {
  input.value = '';
  output.value = '';
  list.replaceChildren();
  invalidateResult(initialStatus);
  invalidateRuby();
  input.focus();
});
copy.addEventListener('click', async () => {
  const result = current;
  if (!result) return;
  if (result.diagnostics.some(diagnostic => diagnostic.severity === 'error') && !window.confirm('エラーが残っています。このままコピーしますか？')) return;
  try {
    await navigator.clipboard.writeText(output.value);
    if (current === result) status.textContent = '結果をコピーしました。';
  } catch {
    if (current !== result) return;
    output.focus();
    output.select();
    status.textContent = 'コピーできませんでした。選択された結果を手動でコピーしてください。';
  }
});

status.textContent = initialStatus;
