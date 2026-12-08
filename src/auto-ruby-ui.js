import { setupDictionaryManager } from './dictionary-ui.js';
import { parseKanjiLevels } from './japanese/kanji-level.js';
import { applyRuby } from './core/auto-ruby.js';
import { convert } from './core/convert.js';
import { getConversionOptions } from './conversion-options.js';

const $ = id => document.getElementById(id);
const PAGE_SIZE = 30;
const GRADE_NAMES = { pre1: '準1級', pre2: '準2級' };
const SOURCE_NAMES = { dictionary: '独自辞書', jukujikun: '熟字訓辞書', tokenizer: '形態素解析' };
const WARNING_NAMES = {
  UNKNOWN_READING: '読みを取得できません。入力してください。',
  UNKNOWN_GRADE: '級が未登録の漢字を含みます。',
  PROPER_NOUN: '固有名詞の読みを確認してください。',
  ALIGNMENT_AMBIGUOUS: '送り仮名の対応を確認してください。'
};

export function setupAutoRuby({ input, publish, invalidateResult }) {
  let levels = null, candidates = [], snapshot = null, worker = null, running = false, requestId = 0, page = 0;
  const hiddenWords = new Set();
  const status = $('ruby-status'), container = $('ruby-candidates');
  const source = $('ruby-source'), target = $('ruby-target');
  const analyze = $('ruby-analyze'), cancel = $('ruby-cancel');

  function setRunning(value) {
    const restoreFocus = !value && document.activeElement === cancel;
    running = value;
    cancel.hidden = cancel.disabled = !value;
    if (restoreFocus) analyze.focus();
  }

  function invalidate() {
    requestId++;
    if (worker && running) { worker.terminate(); worker = null; }
    setRunning(false);
    snapshot = null; candidates = []; page = 0; container.replaceChildren();
    $('ruby-apply').disabled = $('ruby-select').disabled = true;
    $('ruby-review').hidden = $('ruby-pagination').hidden = true;
    $('ruby-prev').disabled = $('ruby-next').disabled = true; $('ruby-page').textContent = '';
  }
  async function loadFile(event, parser, assign) {
    const file = event.target.files[0];
    if (!file) return;
    invalidate(); invalidateResult();
    const loadId = requestId;
    try {
      if (file.size > 2 * 1024 * 1024) throw new Error('ファイルは 2 MiB 以下にしてください。');
      const value = parser(await file.text());
      if (loadId !== requestId) return;
      assign(value); status.textContent = `${file.name} を読み込みました。`;
    } catch (error) { if (loadId === requestId) status.textContent = `読込失敗: ${error.message} 以前のデータは保持しています。`; }
    finally { event.target.value = ''; }
  }
  $('ruby-levels').addEventListener('change', e => loadFile(e, parseKanjiLevels, value => { levels = value; }));
  function settingsChanged() {
    invalidate();
    invalidateResult();
    status.textContent = '設定を変更しました。再解析してください。';
  }
  const getDictionary = setupDictionaryManager(settingsChanged);
  for (const id of ['ruby-source', 'ruby-target', 'ruby-threshold', 'ruby-first', 'ruby-unknown', 'ruby-jukujikun']) {
    $(id).addEventListener('change', settingsChanged);
  }
  function render() {
    container.replaceChildren();
    const hidden = $('ruby-hidden');
    hidden.replaceChildren();
    if (hiddenWords.size) {
      const heading = document.createElement('p');
      heading.textContent = '非表示の表記（適用対象外、クリックして再表示）：';
      hidden.append(heading);
      for (const word of hiddenWords) {
        const restore = document.createElement('button');
        restore.type = 'button'; restore.dataset.restoreRuby = ''; restore.textContent = word; restore.setAttribute('aria-label', `「${word}」を再表示`);
        restore.addEventListener('click', () => {
          hiddenWords.delete(word); invalidateResult(); page = 0; render();
          container.querySelector('[data-hide-ruby]')?.focus();
          status.textContent = `「${word}」を再表示しました。`;
        });
        hidden.append(restore);
      }
    }
    const visibleCandidates = candidates.filter(candidate => !hiddenWords.has(candidate.base));
    const totalPages = Math.max(1, Math.ceil(visibleCandidates.length / PAGE_SIZE));
    page = Math.min(page, totalPages - 1);
    for (const candidate of visibleCandidates.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)) {
      const card = document.createElement('div'); card.className = 'ruby-candidate';
      const controls = document.createElement('div'); controls.className = 'ruby-candidate-controls';
      const chooseLabel = document.createElement('label'), checkbox = document.createElement('input'); checkbox.type = 'checkbox'; checkbox.checked = candidate.selected;
      checkbox.addEventListener('change', () => { candidate.selected = checkbox.checked; invalidateResult(); });
      chooseLabel.append(checkbox, document.createTextNode(`選択: ${candidate.base}`));
      const readLabel = document.createElement('label'), reading = document.createElement('input'); reading.type = 'text'; reading.value = candidate.reading ?? ''; reading.setAttribute('aria-label', `${candidate.base} の読み`);
      reading.addEventListener('input', () => { candidate.reading = reading.value; invalidateResult(); });
      readLabel.append(document.createTextNode('読み'), reading);
      const hide = document.createElement('button');
      hide.type = 'button'; hide.dataset.hideRuby = ''; hide.textContent = '非表示'; hide.setAttribute('aria-label', `「${candidate.base}」を非表示`);
      hide.addEventListener('click', () => {
        hiddenWords.add(candidate.base); invalidateResult(); render();
        $('ruby-hidden').querySelector('[data-restore-ruby]')?.focus();
        status.textContent = `「${candidate.base}」を非表示にしました。適用対象からも除外します。`;
      });
      const details = document.createElement('p'); details.className = 'ruby-candidate-details';
      const context = document.createElement('p'); context.className = 'ruby-candidate-context';
      const before = snapshot.text.slice(Math.max(0, candidate.start - 20), candidate.start).replace(/[\r\n]/g, ' ');
      const after = snapshot.text.slice(candidate.end, candidate.end + 20).replace(/[\r\n]/g, ' ');
      const line = snapshot.text.slice(0, candidate.start).split('\n').length;
      const column = candidate.start - snapshot.text.lastIndexOf('\n', candidate.start - 1);
      const grade = candidate.grades.map(value => GRADE_NAMES[value] ?? `${value}級`).join('・') || '未登録';
      details.textContent = `位置：${line}行 ${column}列 / 級：${grade} / 根拠：${SOURCE_NAMES[candidate.source]}${candidate.repeated ? ' / 初出以降' : ''}`;
      const emphasis = document.createElement('mark'); emphasis.textContent = candidate.base;
      context.append(document.createTextNode(before), emphasis, document.createTextNode(after));
      controls.append(chooseLabel, readLabel, hide);
      card.append(controls, details, context);
      if (candidate.warnings.length) {
        const warning = document.createElement('p'); warning.className = 'ruby-candidate-warning';
        warning.textContent = `注意：${candidate.warnings.map(code => WARNING_NAMES[code] ?? code).join(' ')}`;
        card.append(warning);
      }
      container.append(card);
    }
    $('ruby-page').textContent = `${page + 1} / ${totalPages} ページ（表示 ${visibleCandidates.length}件 / 非表示 ${candidates.length - visibleCandidates.length}件）`;
    $('ruby-prev').disabled = page === 0; $('ruby-next').disabled = page + 1 >= totalPages;
    $('ruby-pagination').hidden = totalPages <= 1;
  }
  $('ruby-prev').addEventListener('click', () => { page--; render(); });
  $('ruby-next').addEventListener('click', () => { page++; render(); });
  $('ruby-select').addEventListener('click', () => { for (const c of candidates) if (!hiddenWords.has(c.base) && !c.warnings.length && !c.repeated) c.selected = true; invalidateResult(); render(); });
  cancel.addEventListener('click', () => { invalidate(); status.textContent = '解析をキャンセルしました。'; });
  analyze.addEventListener('click', () => {
    invalidate();
    snapshot = { text: input.value, source: source.value, target: target.value || source.value };
    if (!worker) worker = new Worker(new URL('./workers/auto-ruby.worker.js', import.meta.url), { type: 'module' });
    setRunning(true);
    status.textContent = '解析を準備しています。';
    const id = requestId;
    worker.onmessage = event => {
      if (id !== requestId || event.data.requestId !== id) return;
      const { state, result, message } = event.data;
      if (state === 'loading') status.textContent = '形態素辞書を読み込んでいます。';
      if (state === 'analyzing') status.textContent = '候補を解析しています。';
      if (state === 'error') { setRunning(false); status.textContent = message; }
      if (state === 'done') {
        setRunning(false); candidates = result.candidates;
        $('ruby-apply').disabled = $('ruby-select').disabled = $('ruby-review').hidden = !candidates.length;
        status.textContent = `候補 ${candidates.length}件 / 解析警告 ${result.warnings.length}件。読みを確認してください。`; render();
      }
    };
    worker.onerror = () => { if (id === requestId) { setRunning(false); worker.terminate(); worker = null; status.textContent = '解析器の起動に失敗しました。通常の変換は利用できます。'; } };
    worker.postMessage({
      requestId: id, text: snapshot.text, source: snapshot.source,
      options: {
        levels, dictionary: getDictionary(), threshold: $('ruby-threshold').value,
        firstOnly: $('ruby-first').checked, includeUnknown: $('ruby-unknown').checked,
        includeJukujikun: $('ruby-jukujikun').checked
      }
    });
  });
  $('ruby-apply').addEventListener('click', () => {
    if (!snapshot || snapshot.source !== source.value || snapshot.target !== (target.value || source.value)) return;
    try {
      const applied = applyRuby(input.value, snapshot.text, snapshot.source, candidates.filter(c => !hiddenWords.has(c.base)));
      const result = convert(applied.text, snapshot.source, snapshot.target, getConversionOptions());
      const warnings = candidates.filter(c => c.warnings.length).length;
      const message = `適用 ${applied.applied}件 / 除外 ${candidates.length - applied.applied}件 / 候補警告 ${warnings}件 / 変換診断 ${result.diagnostics.length}件`;
      publish(result, message, snapshot.source, snapshot.target); status.textContent = message;
    } catch (error) { status.textContent = `適用できません: ${error.message}`; }
  });
  return () => { invalidate(); status.textContent = ''; };
}
