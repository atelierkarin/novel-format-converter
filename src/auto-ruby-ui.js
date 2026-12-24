import { setupDictionaryManager } from './dictionary-ui.js?v=1.5.0';
import { parseKanjiLevels } from './japanese/kanji-level.js';
import { applyRuby, selectNormalRubyCandidates } from './core/auto-ruby.js?v=1.5.0';
import { chapterAt, lineStarts } from './core/ruby-chapters.js';
import { readingComparisonKey } from './japanese/novel-ruby.js?v=1.5.0';
import { MAX_PROPOSAL_BYTES, parseRubyProposals } from './japanese/ruby-proposals.js';
import { convert } from './core/convert.js';
import { getConversionOptions } from './conversion-options.js';

const $ = id => document.getElementById(id);
const PAGE_SIZE = 30;
const GRADE_NAMES = { pre1: '準1級', pre2: '準2級' };
const SOURCE_NAMES = {
  dictionary: '独自辞書', jukujikun: '熟字訓辞書', tokenizer: '形態素解析',
  proposal: '提案 JSON', context: '文脈辞書',
  specialty: '専門用語', 'special-reading': '特殊読み', difficult: '難読語',
  'proper-noun': '人名・固有名詞', frequency: '低頻度（wordfreq）'
};
const READING_SOURCE_NAMES = {
  kanaemi: 'kanaemi-dict', wordnet: '日本語 WordNet', ipadic: 'IPADIC',
  daijisen: 'デジタル大辞泉', kanjipedia: '漢字ペディア'
};
const WARNING_NAMES = {
  UNKNOWN_READING: '読みを取得できません。入力してください。',
  UNKNOWN_GRADE: '級が未登録の漢字を含みます。',
  PROPER_NOUN: '固有名詞の読みを確認してください。',
  REFERENCE_READING: '語彙辞書の読みを候補にしました。',
  AMBIGUOUS_READING: '複数の読みが登録されています。文脈に合う読みを確認してください。',
  PROPOSAL_ALTERNATIVES: '複数の読みが提案されています。この箇所に合う読みを選ぶか入力してください。',
  READING_DISAGREEMENT: '形態素解析と語彙辞書の読みが異なります。',
  ALIGNMENT_AMBIGUOUS: '送り仮名の対応を確認してください。'
};

export function setupAutoRuby({ input, publish, invalidateResult }) {
  let levels = null, candidates = [], snapshot = null, worker = null, running = false, requestId = 0, page = 0;
  const hiddenWords = new Set();
  const status = $('ruby-status'), container = $('ruby-candidates');
  const exportButton = $('ruby-export');
  const source = $('ruby-source'), target = $('ruby-target');
  const analyze = $('ruby-analyze'), cancel = $('ruby-cancel');
  const proposalAnalyze = $('ruby-proposal-analyze'), proposalClear = $('ruby-proposal-clear');
  const proposalText = $('ruby-proposal-text'), proposalStatus = $('ruby-proposal-status');
  const proposalMatches = $('ruby-proposal-matches'), proposalUnmatched = $('ruby-proposal-unmatched');
  let proposals = null, proposalLoadId = 0, unmatchedProposals = null, analysisButton = analyze;
  const mode = $('ruby-mode'), occurrence = $('ruby-occurrence');
  const novelThreshold = $('ruby-novel-threshold');
  const settingsSummary = $('ruby-settings-summary');
  const chapterForm = $('ruby-chapter-form'), chapterLine = $('ruby-chapter-line'), chapterList = $('ruby-chapter-list');
  const chapterLines = new Set();
  let chapterText = null, chapterSource = null;
  const isVisible = candidate => !hiddenWords.has(candidate.base);
  const visible = () => candidates.filter(isVisible);

  function updateExportAvailability() {
    if (exportButton) exportButton.disabled = !candidates.some(candidate => candidate.selected && isVisible(candidate));
  }

  function renderSettingsSummary() {
    if (!settingsSummary) return;
    const parts = [];
    if (mode?.value === 'novel') {
      parts.push(`低頻度語 ${novelThreshold.selectedOptions[0].label}`, occurrence.selectedOptions[0].label);
      if (chapterLines.size) parts.push(`手動の章境界 ${chapterLines.size}件`);
    } else {
      parts.push($('ruby-threshold').selectedOptions[0].label,
        $('ruby-first').checked ? '初出のみ自動選択' : '初出限定なし',
        $('ruby-unknown').checked ? '級未登録字を表示' : '級未登録字を除外');
    }
    parts.push($('ruby-jukujikun').checked ? '熟字訓あり' : '熟字訓なし');
    if (levels) parts.push('級データ読込済み');
    settingsSummary.textContent = parts.join('・');
  }

  function setRunning(value) {
    const restoreFocus = !value && document.activeElement === cancel;
    running = value;
    cancel.hidden = cancel.disabled = !value;
    if (restoreFocus) analysisButton.focus();
  }

  function invalidate() {
    requestId++;
    if (worker && running) { worker.terminate(); worker = null; }
    setRunning(false);
    snapshot = null; candidates = []; page = 0; container.replaceChildren();
    unmatchedProposals = null;
    if (proposalMatches) {
      proposalMatches.hidden = proposalUnmatched.hidden = true;
      proposalMatches.textContent = $('ruby-proposal-unmatched-words').textContent = '';
      proposalUnmatched.open = false;
    }
    updateExportAvailability();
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
      assign(value);
      renderSettingsSummary();
      status.textContent = `${file.name} を読み込みました。`;
    } catch (error) { if (loadId === requestId) status.textContent = `読込失敗: ${error.message} 以前のデータは保持しています。`; }
    finally { event.target.value = ''; }
  }
  $('ruby-levels').addEventListener('change', e => loadFile(e, parseKanjiLevels, value => { levels = value; }));
  function settingsChanged(message = '設定を変更しました。再解析してください。') {
    invalidate();
    invalidateResult();
    renderSettingsSummary();
    status.textContent = message;
  }
  const getDictionary = setupDictionaryManager(() => settingsChanged());

  function acceptProposals(text) {
    proposals = parseRubyProposals(text);
    proposalAnalyze.disabled = proposalClear.disabled = false;
    const needsReview = proposals.filter(({ readings }) => readings.length !== 1).length;
    proposalStatus.textContent = `提案 ${proposals.length}表記を読み込みました。読みが未入力または複数の表記 ${needsReview}件。`;
    settingsChanged('提案を読み込みました。「提案からルビ候補を抽出」で続けてください。');
  }

  function showProposalError(error) {
    const retained = proposals ? ' 読み込み済みの提案は保持しました。' : '';
    proposalStatus.textContent = `提案を読み込めませんでした。${error.message}${retained}`;
  }

  $('ruby-proposal-form')?.addEventListener('submit', event => {
    event.preventDefault();
    proposalLoadId++;
    try { acceptProposals(proposalText.value); }
    catch (error) { showProposalError(error); }
  });
  $('ruby-proposal-file')?.addEventListener('change', async event => {
    const file = event.target.files[0];
    if (!file) return;
    event.target.value = '';
    const id = ++proposalLoadId;
    try {
      if (!/\.json$/iu.test(file.name)) throw new Error('JSON ファイルを選んでください。');
      if (file.size > MAX_PROPOSAL_BYTES) throw new Error('ファイルは 2 MiB 以下にしてください。');
      const bytes = await file.arrayBuffer();
      if (id !== proposalLoadId) return;
      let text;
      try { text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes); }
      catch { throw new Error('ファイルを UTF-8 として読み込めません。'); }
      acceptProposals(text);
      proposalText.value = '';
    } catch (error) { if (id === proposalLoadId) showProposalError(error); }
  });
  proposalClear?.addEventListener('click', () => {
    proposalLoadId++;
    proposals = null;
    proposalText.value = '';
    settingsChanged('提案を解除しました。');
    proposalAnalyze.disabled = proposalClear.disabled = true;
    proposalStatus.textContent = '読み込んだ提案を解除しました。';
    proposalText.focus();
  });
  for (const id of ['ruby-target', 'ruby-threshold', 'ruby-first', 'ruby-unknown', 'ruby-jukujikun', 'ruby-occurrence']) {
    $(id)?.addEventListener('change', () => settingsChanged());
  }
  novelThreshold?.addEventListener('change', () => settingsChanged());

  function renderChapterLines() {
    chapterList?.replaceChildren();
    for (const line of [...chapterLines].sort((a, b) => a - b)) {
      const row = document.createElement('li');
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = `${line}行の指定を解除`;
      remove.addEventListener('click', () => {
        chapterLines.delete(line);
        if (!chapterLines.size) { chapterText = null; chapterSource = null; }
        renderChapterLines();
        chapterLine.focus();
        settingsChanged(`${line}行の章境界を解除しました。再解析してください。`);
      });
      row.append(remove);
      chapterList.append(row);
    }
  }

  function resetChapterLines() {
    if (!chapterLines.size || (chapterText === input.value && chapterSource === source.value)) return false;
    chapterLines.clear(); chapterText = null; chapterSource = null;
    chapterLine.value = '';
    renderChapterLines();
    return true;
  }

  const resetNotice = '原稿または入力形式が変わったため、手動の章境界を解除しました。必要な行を再指定してください。';
  source.addEventListener('change', () => settingsChanged(resetChapterLines() ? resetNotice : undefined));
  function showModeSettings() {
    const novel = mode.value === 'novel';
    $('ruby-novel-settings').hidden = !novel;
    $('ruby-grade-settings').hidden = novel;
  }
  if (mode) {
    showModeSettings();
    mode.addEventListener('change', () => { showModeSettings(); settingsChanged(); });
  }
  renderSettingsSummary();
  chapterForm?.addEventListener('submit', event => {
    event.preventDefault();
    const line = chapterLine.valueAsNumber;
    const starts = lineStarts(input.value);
    if (!Number.isInteger(line) || line < 2 || starts[line - 1] === undefined || starts[line - 1] >= input.value.length) {
      status.textContent = '原稿にある2行目以降の行番号を指定してください。';
      return;
    }
    chapterLines.add(line); chapterText = input.value; chapterSource = source.value;
    chapterLine.value = '';
    renderChapterLines();
    settingsChanged(`${line}行から新しい章として扱います。再解析してください。`);
  });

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
    const visibleCandidates = visible();
    if (unmatchedProposals !== null) {
      const matched = snapshot.options.proposals.length - unmatchedProposals.length;
      proposalMatches.textContent = `提案と照合した表記 ${matched}件 / 候補 ${candidates.length}件 / 非表示 ${candidates.length - visibleCandidates.length}件`;
      proposalMatches.hidden = false;
      proposalUnmatched.hidden = unmatchedProposals.length === 0;
      $('ruby-proposal-unmatched-summary').textContent = `該当する候補がない表記 ${unmatchedProposals.length}件`;
      $('ruby-proposal-unmatched-words').textContent = unmatchedProposals.join('、');
    }
    updateExportAvailability();
    const totalPages = Math.max(1, Math.ceil(visibleCandidates.length / PAGE_SIZE));
    page = Math.min(page, totalPages - 1);
    for (const candidate of visibleCandidates.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)) {
      const card = document.createElement('div'); card.className = 'ruby-candidate';
      const controls = document.createElement('div'); controls.className = 'ruby-candidate-controls';
      const chooseLabel = document.createElement('label'), checkbox = document.createElement('input'); checkbox.type = 'checkbox'; checkbox.checked = candidate.selected;
      checkbox.addEventListener('change', () => {
        candidate.selected = checkbox.checked;
        updateExportAvailability();
        invalidateResult();
      });
      chooseLabel.append(checkbox, document.createTextNode(`選択: ${candidate.base}`));
      const readLabel = document.createElement('label'), reading = document.createElement('input'); reading.type = 'text'; reading.value = candidate.reading ?? ''; reading.setAttribute('aria-label', `${candidate.base} の読み`);
      let proposedReading;
      reading.addEventListener('input', () => {
        candidate.reading = reading.value;
        if (proposedReading) proposedReading.value = candidate.proposedReadings.includes(reading.value) ? reading.value : '';
        updateDetails();
        invalidateResult();
      });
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
      const line = chapterAt(snapshot.lines, candidate.start);
      const column = candidate.start - snapshot.lines[line - 1] + 1;
      const grade = candidate.grades.map(value => GRADE_NAMES[value] ?? `${value}級`).join('・') || '未登録';
      function updateDetails() {
        const chapter = candidate.chapter ? ` / 第${candidate.chapter}章` : '';
        const frequency = candidate.frequency !== undefined ? ` / Zipf ${candidate.frequency.toFixed(2)}` : '';
        const key = readingComparisonKey(candidate.reading ?? '');
        const sources = candidate.readingAlternatives?.find(item => item.reading === key)?.sources ??
          (key === readingComparisonKey(candidate.suggestedReading ?? '') ? candidate.readingSources : null);
        const readingSources = sources?.length ? ` / 読みの出典：${sources.map(id => READING_SOURCE_NAMES[id]).join('・')}` : '';
        const repeat = candidate.repeated ? ' / 初出以降（抽出時）' : '';
        details.textContent = `位置：${line}行 ${column}列${chapter} / 級：${grade} / 根拠：${SOURCE_NAMES[candidate.source]}${frequency}${readingSources}${repeat}`;
      }
      updateDetails();
      const emphasis = document.createElement('mark'); emphasis.textContent = candidate.base;
      context.append(document.createTextNode(before), emphasis, document.createTextNode(after));
      controls.append(chooseLabel, readLabel);
      const choices = candidate.proposedReadings;
      if (choices?.length > 1 || (candidate.source === 'dictionary' && choices?.some(value => value !== candidate.suggestedReading))) {
        proposedReading = document.createElement('select');
        proposedReading.setAttribute('aria-label', `${candidate.base} の提案読み`);
        proposedReading.append(new Option('提案読みを選ぶ', ''), ...choices.map(value => new Option(value, value)));
        proposedReading.options[0].disabled = true;
        proposedReading.value = choices.includes(reading.value) ? reading.value : '';
        proposedReading.addEventListener('change', () => {
          reading.value = proposedReading.value;
          reading.dispatchEvent(new Event('input'));
        });
        controls.append(proposedReading);
      }
      controls.append(hide);
      card.append(controls, details, context);
      if (candidate.readingAlternatives?.length > 1 ||
          (candidate.readingAlternatives?.length && candidate.warnings.includes('READING_DISAGREEMENT'))) {
        const alternatives = document.createElement('p');
        alternatives.className = 'ruby-candidate-details';
        const references = candidate.readingAlternatives.map(item =>
          `${item.reading}（${item.sources.map(id => READING_SOURCE_NAMES[id]).join('・')}）`);
        alternatives.textContent = `参考読み：${references.join('、')}`;
        card.append(alternatives);
      }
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
  $('ruby-select').addEventListener('click', () => {
    if (!snapshot) return;
    selectNormalRubyCandidates(snapshot.text, snapshot.source, visible(), snapshot.options);
    invalidateResult(); render();
  });
  exportButton?.addEventListener('click', () => {
    if (!snapshot || snapshot.text !== input.value) return;
    const entries = new Map();
    for (const candidate of visible()) {
      if (!candidate.selected) continue;
      const { base } = candidate;
      const reading = candidate.reading ?? '';
      entries.set(JSON.stringify([base, reading]), { base, reading });
    }
    if (!entries.size) return;

    let url;
    try {
      const json = JSON.stringify([...entries.values()], null, 2);
      url = URL.createObjectURL(new Blob([json], { type: 'application/json;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'ruby-candidates.json';
      link.click();
      status.textContent = `ルビ候補を ${entries.size}件、JSON で書き出します。`;
    } catch {
      status.textContent = 'ルビ候補を書き出せませんでした。もう一度お試しください。';
    } finally {
      if (url) setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  });
  cancel.addEventListener('click', () => { invalidate(); status.textContent = '解析をキャンセルしました。'; });
  function startAnalysis(proposalsToUse, button) {
    invalidate();
    invalidateResult();
    analysisButton = button;
    const novel = mode?.value === 'novel';
    const options = {
      mode: novel ? 'novel' : 'grade', chapterLines: novel ? [...chapterLines] : [],
      novelThreshold: novel ? novelThreshold?.value : undefined,
      firstOnly: novel ? occurrence.value === 'chapter' : $('ruby-first').checked,
      proposals: proposalsToUse
    };
    snapshot = { text: input.value, lines: lineStarts(input.value), source: source.value, target: target.value || source.value, options };
    if (!worker) worker = new Worker(new URL('./workers/auto-ruby.worker.js?v=1.5.0', import.meta.url), { type: 'module' });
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
        setRunning(false);
        candidates = result.candidates.map(candidate => ({ ...candidate, suggestedReading: candidate.reading }));
        unmatchedProposals = result.unmatchedProposals ?? null;
        $('ruby-apply').disabled = $('ruby-review').hidden = !candidates.length;
        $('ruby-select').disabled = Boolean(proposalsToUse) || !candidates.length;
        const frequencyNotice = result.warnings.includes('FREQUENCY_UNAVAILABLE') ? ' 語の頻度判定を利用できません。' : '';
        const readingNotice = result.warnings.includes('READINGS_UNAVAILABLE') ? ' 語彙辞書を利用できません。' : '';
        const contextNotice = result.warnings.includes('CONTEXTS_INVALID') ? ' 文脈辞書を利用できません。' : '';
        status.textContent = `候補 ${candidates.length}件 / 解析警告 ${result.warnings.length}件。読みを確認してください。${frequencyNotice}${readingNotice}${contextNotice}`;
        render();
      }
    };
    worker.onerror = () => { if (id === requestId) { setRunning(false); worker.terminate(); worker = null; status.textContent = '解析器の起動に失敗しました。通常の変換は利用できます。'; } };
    worker.postMessage({
      requestId: id, text: snapshot.text, source: snapshot.source,
      options: {
        ...options, levels, dictionary: getDictionary(), threshold: $('ruby-threshold').value,
        includeUnknown: $('ruby-unknown').checked,
        includeJukujikun: $('ruby-jukujikun').checked
      }
    });
  }
  analyze.addEventListener('click', () => startAnalysis(null, analyze));
  proposalAnalyze?.addEventListener('click', () => { if (proposals) startAnalysis(proposals, proposalAnalyze); });
  $('ruby-apply').addEventListener('click', () => {
    if (!snapshot || snapshot.source !== source.value || snapshot.target !== (target.value || source.value)) return;
    try {
      const applied = applyRuby(input.value, snapshot.text, snapshot.source, visible(), snapshot.options);
      const result = convert(applied.text, snapshot.source, snapshot.target, getConversionOptions());
      const warnings = candidates.filter(c => c.warnings.length).length;
      const message = `適用 ${applied.applied}件 / 除外 ${candidates.length - applied.applied}件 / 候補警告 ${warnings}件 / 変換診断 ${result.diagnostics.length}件`;
      publish(result, message, snapshot.source, snapshot.target); status.textContent = message;
    } catch (error) { status.textContent = `適用できません: ${error.message}`; }
  });
  return () => {
    invalidate();
    const reset = resetChapterLines();
    if (reset) renderSettingsSummary();
    status.textContent = reset ? resetNotice : '';
  };
}
