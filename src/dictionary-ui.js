import {
  combineUserDictionaries, MAX_DICTIONARY_BYTES, parseSavedDictionaries, parseUserDictionary,
  parseUserDictionaryCsv, serializeUserDictionary, validateDictionaryEntries, validateDictionaryName
} from './japanese/user-dictionary.js';

const $ = id => document.getElementById(id);
const STORAGE_KEY = 'novel-format-converter.user-dictionaries.v1';
const PAGE_SIZE = 30;
const emptyDictionary = (name = 'マイ辞書') => ({ name, enabled: true, entries: [] });

export function setupDictionaryManager(onChange) {
  const status = $('ruby-dictionary-status');
  const select = $('ruby-dictionary-select');
  const name = $('ruby-dictionary-name');
  const enabled = $('ruby-dictionary-enabled');
  const saveLocal = $('ruby-dictionary-save-local');
  const clearLocal = $('ruby-dictionary-clear-local');
  const entryForm = $('ruby-entry-form');
  const surface = $('ruby-entry-surface');
  const action = $('ruby-entry-action');
  const reading = $('ruby-entry-reading');
  const filter = $('ruby-entry-filter');
  const list = $('ruby-entry-list');
  let dictionaries = [emptyDictionary()];
  let selected = 0;
  let editing = null;
  let page = 0;
  let importId = 0;
  let savedSnapshot = null;
  let hasSavedData = false;
  let saving = false;
  let storageBusy = false;

  try {
    savedSnapshot = readStorage();
    hasSavedData = savedSnapshot !== null;
    if (savedSnapshot !== null) {
      const restored = parseSavedDictionaries(savedSnapshot);
      if (restored.length) dictionaries = restored;
      saving = true;
    }
  } catch {
    status.textContent = 'このブラウザに保存した辞書を読み込めませんでした。';
  }
  let entries = combineUserDictionaries(dictionaries);

  function syncStorageControls() {
    saveLocal.checked = saving;
    saveLocal.disabled = storageBusy;
    clearLocal.disabled = storageBusy || !hasSavedData;
  }

  function readStorage() {
    try { return localStorage.getItem(STORAGE_KEY); }
    catch { throw new Error('ブラウザの辞書保存を読み込めません。'); }
  }

  function withStorageLock(update) {
    if (navigator.locks) return navigator.locks.request(STORAGE_KEY, update);
    return Promise.resolve().then(update);
  }

  function updateStorage(value, enable = false) {
    const current = readStorage();
    hasSavedData = current !== null;
    if (value !== null && current !== savedSnapshot && !(enable && current === null)) {
      saving = false;
      throw new Error('別のタブで保存データが変更されました。現在の辞書を書き出し、ページを開き直してください。');
    }
    try {
      if (value === null) localStorage.removeItem(STORAGE_KEY);
      else localStorage.setItem(STORAGE_KEY, value);
    } catch {
      throw new Error('ブラウザの辞書保存を更新できません。');
    }
    savedSnapshot = value;
    hasSavedData = value !== null;
  }

  function saveDictionaries(enable) {
    updateStorage(JSON.stringify({ schemaVersion: 1, dictionaries }), enable);
  }

  async function saveChanges(message) {
    try {
      await withStorageLock(() => { if (saving) saveDictionaries(false); });
    } catch (error) {
      if (status.textContent === message) {
        status.textContent = `${message} ${error.message} 変更はこのページに保持しています。`;
      }
    }
    syncStorageControls();
  }

  function syncReading() {
    reading.disabled = action.value === 'exclude';
  }

  function resetEntry() {
    entryForm.reset();
    editing = null;
    syncReading();
    $('ruby-entry-save').textContent = '登録する';
    $('ruby-entry-new').hidden = $('ruby-entry-delete').hidden = true;
  }

  function editEntry(entry) {
    editing = entry.surface;
    surface.value = entry.surface;
    action.value = entry.action;
    reading.value = entry.reading;
    syncReading();
    $('ruby-entry-save').textContent = '変更を保存';
    $('ruby-entry-new').hidden = $('ruby-entry-delete').hidden = false;
    surface.focus();
  }

  function renderEntries() {
    const visible = dictionaries[selected].entries.filter(entry => filter.value === 'all' || entry.action === filter.value);
    const pages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
    page = Math.min(page, pages - 1);
    list.replaceChildren();
    for (const entry of visible.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)) {
      const item = document.createElement('li');
      const description = document.createElement('span');
      description.textContent = entry.action === 'exclude' ? `${entry.surface}（除外）` : `${entry.surface} → ${entry.reading}`;
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.textContent = '編集';
      edit.setAttribute('aria-label', `「${entry.surface}」を編集`);
      edit.addEventListener('click', () => editEntry(entry));
      item.append(description, edit);
      list.append(item);
    }
    $('ruby-entry-page').textContent = `${visible.length} 件 / ${page + 1} / ${pages} ページ`;
    $('ruby-entry-prev').disabled = page === 0;
    $('ruby-entry-next').disabled = page + 1 >= pages;
  }

  function renderDictionary() {
    const current = dictionaries[selected];
    select.replaceChildren(...dictionaries.map(({ name, enabled }, index) =>
      new Option(enabled ? name : `${name}（無効）`, String(index))));
    select.value = String(selected);
    name.value = current.name;
    enabled.checked = current.enabled;
    resetEntry();
    renderEntries();
  }

  function commit(next, index, message) {
    const combined = combineUserDictionaries(next);
    if (index !== selected || next[index]?.name !== dictionaries[selected].name) {
      filter.value = 'all';
      page = 0;
    }
    dictionaries = next;
    selected = index;
    entries = combined;
    renderDictionary();
    onChange();
    status.textContent = message;
    if (saving || storageBusy) void saveChanges(message);
  }

  function updateDictionary(changes, message) {
    const next = dictionaries.slice();
    next[selected] = { ...next[selected], ...changes };
    commit(next, selected, message);
  }

  function addDictionary(label, words, message) {
    const used = new Set(dictionaries.map(dictionary => dictionary.name));
    const characters = Array.from(label);
    let candidate = characters.slice(0, 100).join('').trim();
    for (let number = 2; used.has(candidate); number++) {
      const suffix = ` (${number})`;
      candidate = characters.slice(0, 100 - suffix.length).join('').trimEnd() + suffix;
    }
    const dictionary = { name: validateDictionaryName(candidate), enabled: true, entries: words };
    commit([...dictionaries, dictionary], dictionaries.length, message);
  }

  async function changeStorage(keep) {
    storageBusy = true;
    syncStorageControls();
    try {
      await withStorageLock(() => {
        if (keep) saveDictionaries(true);
        else updateStorage(null);
        saving = keep;
      });
      status.textContent = keep ? '独自辞書をこのブラウザに保存しました。' : '保存データを消去しました。辞書はこのページで引き続き使えます。';
    } catch (error) {
      status.textContent = error.message || 'ブラウザの辞書保存を更新できません。';
    }
    storageBusy = false;
    syncStorageControls();
  }

  window.addEventListener('storage', event => {
    if (event.key !== STORAGE_KEY && event.key !== null) return;
    try {
      const latest = readStorage();
      hasSavedData = latest !== null;
      if (latest !== savedSnapshot) {
        saving = false;
        status.textContent = hasSavedData
          ? '別のタブで保存データが更新されました。このページの辞書は引き続き使えます。'
          : '別のタブで保存データが消去されました。このページの辞書は引き続き使えます。';
      }
      syncStorageControls();
    } catch {
      status.textContent = 'ブラウザの辞書保存を読み込めません。';
    }
  });

  select.addEventListener('change', () => {
    selected = Number(select.value);
    filter.value = 'all';
    page = 0;
    renderDictionary();
  });
  $('ruby-dictionary-add').addEventListener('click', () => {
    addDictionary('新しい辞書', [], '辞書を追加しました。');
    name.focus();
    name.select();
  });
  $('ruby-dictionary-name-form').addEventListener('submit', event => {
    event.preventDefault();
    try {
      const value = validateDictionaryName(name.value);
      if (dictionaries.some((dictionary, index) => index !== selected && dictionary.name === value)) {
        throw new Error('同じ辞書名が使われています。');
      }
      updateDictionary({ name: value }, '辞書名を変更しました。');
    } catch (error) {
      status.textContent = error.message;
    }
  });
  enabled.addEventListener('change', () => {
    try {
      updateDictionary({ enabled: enabled.checked }, enabled.checked ? '辞書を有効にしました。' : '辞書を無効にしました。');
    } catch (error) {
      enabled.checked = dictionaries[selected].enabled;
      status.textContent = error.message;
    }
  });
  $('ruby-dictionary-delete').addEventListener('click', () => {
    if (dictionaries[selected].entries.length && !window.confirm('選択した辞書とすべての登録を削除しますか？')) return;
    const next = dictionaries.filter((_, index) => index !== selected);
    if (!next.length) next.push(emptyDictionary());
    commit(next, Math.min(selected, next.length - 1), '辞書を削除しました。');
    select.focus();
  });

  $('ruby-dictionary').addEventListener('change', async event => {
    const file = event.target.files[0];
    if (!file) return;
    event.target.value = '';
    const id = ++importId;
    try {
      if (file.size > MAX_DICTIONARY_BYTES) throw new Error('辞書は 2 MiB 以下にしてください。');
      const extension = file.name.match(/\.(json|csv)$/iu);
      if (!extension) throw new Error('JSON または CSV ファイルを選んでください。');
      const bytes = await file.arrayBuffer();
      if (id !== importId) return;
      const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      const parser = extension[1].toLowerCase() === 'csv' ? parseUserDictionaryCsv : parseUserDictionary;
      const { entries: words } = parser(text);
      const label = file.name.slice(0, extension.index).replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/gu, '').trim();
      addDictionary(label || '読み込んだ辞書', words, `${file.name} を読み込みました（${words.length} 件）。`);
    } catch (error) {
      if (id === importId) status.textContent = `読み込めませんでした。 ${error.message} 以前の辞書は保持しています。`;
    }
  });

  for (const format of ['json', 'csv']) {
    $(`ruby-dictionary-export-${format}`).addEventListener('click', () => {
      const current = dictionaries[selected];
      let text;
      try {
        text = serializeUserDictionary(current.entries, format);
      } catch (error) {
        status.textContent = error.message;
        return;
      }
      const url = URL.createObjectURL(new Blob([text], { type: `${format === 'csv' ? 'text/csv' : 'application/json'};charset=utf-8` }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `${current.name.replace(/[<>:"/\\|?*]/gu, '_')}.${format}`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
  }
  saveLocal.addEventListener('change', () => changeStorage(saveLocal.checked));
  clearLocal.addEventListener('click', async () => {
    await changeStorage(false);
    saveLocal.focus();
  });
  action.addEventListener('change', syncReading);
  entryForm.addEventListener('submit', event => {
    event.preventDefault();
    const entry = { surface: surface.value, reading: reading.disabled ? '' : reading.value, action: action.value };
    const words = dictionaries[selected].entries.slice();
    const index = words.findIndex(word => word.surface === editing);
    if (index < 0) words.push(entry);
    else words[index] = entry;
    try {
      const validated = validateDictionaryEntries(words);
      serializeUserDictionary(validated, 'csv');
      updateDictionary({ entries: validated }, '登録を保存しました。');
      surface.focus();
    } catch (error) {
      status.textContent = error.message;
    }
  });
  $('ruby-entry-new').addEventListener('click', () => {
    resetEntry();
    surface.focus();
  });
  $('ruby-entry-delete').addEventListener('click', () => {
    const words = dictionaries[selected].entries.filter(entry => entry.surface !== editing);
    updateDictionary({ entries: words }, '登録を削除しました。');
    surface.focus();
  });
  filter.addEventListener('change', () => { page = 0; renderEntries(); });
  $('ruby-entry-prev').addEventListener('click', () => { page--; renderEntries(); });
  $('ruby-entry-next').addEventListener('click', () => { page++; renderEntries(); });

  syncStorageControls();
  renderDictionary();
  return () => entries;
}
