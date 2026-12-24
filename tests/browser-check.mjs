// Optional local integration smoke test; start a static server on port 8765 first.
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const executable = process.argv[2];
const url = process.argv[3] ?? 'http://127.0.0.1:8765/tests/browser-smoke.html';
if (!executable) throw new Error('ブラウザ実行ファイルのパスを指定してください。');
const browser = spawn(executable, ['--headless', '--disable-gpu', '--no-sandbox', '--disable-extensions', '--no-first-run', '--remote-debugging-port=9230', `--user-data-dir=${join(tmpdir(), `codex-ruby-cdp-${process.pid}`)}`, url], { stdio: 'ignore', windowsHide: true });
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
let ws;
try {
  let pages;
  for (let i = 0; i < 200; i++) {
    try { pages = await (await fetch('http://127.0.0.1:9230/json')).json(); if (pages.some(page => page.url === url)) break; } catch {}
    await sleep(100);
  }
  const page = pages?.find(item => item.url === url);
  if (!page) throw new Error('ブラウザが起動しませんでした。');
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let id = 0;
  const pending = new Map();
  let handleEvent = () => {};
  ws.onmessage = event => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      pending.get(message.id)(message);
      pending.delete(message.id);
    } else {
      handleEvent(message);
    }
  };
  const call = (method, params = {}) => new Promise(resolve => { const next = ++id; pending.set(next, resolve); ws.send(JSON.stringify({ id: next, method, params })); });
  let message = '';
  for (let i = 0; i < 600; i++) {
    const response = await call('Runtime.evaluate', { expression: "document.querySelector('#result')?.textContent", returnByValue: true });
    message = response.result?.result?.value ?? '';
    if (/^(PASS|FAIL):/.test(message)) break;
    await sleep(100);
  }
  if (message.startsWith('PASS:')) {
    const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true })).result?.result?.value;
    const active = () => evaluate("document.querySelector('iframe').contentDocument.activeElement.id");
    const key = async (value, code, text) => {
      const params = { key: value, code: value, windowsVirtualKeyCode: code };
      const press = text ? { type: 'keyDown', text, unmodifiedText: text } : { type: 'rawKeyDown' };
      await call('Input.dispatchKeyEvent', { ...press, ...params });
      await call('Input.dispatchKeyEvent', { type: 'keyUp', ...params });
    };
    await evaluate("document.querySelector('iframe').contentDocument.querySelector('#tab-convert').focus()");
    await key('ArrowRight', 39);
    const rubyTab = await active() === 'tab-ruby' && await evaluate(`{
      const doc = document.querySelector('iframe').contentDocument;
      doc.querySelector('#panel-convert').hidden && !doc.querySelector('#panel-ruby').hidden
        && doc.querySelector('#tab-ruby').getAttribute('aria-selected') === 'true';
    }`);
    await key('ArrowLeft', 37);
    const convertTab = await active() === 'tab-convert';
    await key('End', 35);
    const lastTab = await active() === 'tab-ruby';
    await key('Tab', 9);
    const firstControl = await active() === 'ruby-source';
    await evaluate(`{
      const summary = document.querySelector('iframe').contentDocument.querySelector('#ruby-settings-summary').parentElement;
      summary.parentElement.open = false;
      summary.focus();
    }`);
    const settingsOpen = () => evaluate("document.querySelector('iframe').contentDocument.querySelector('#ruby-settings-summary').closest('details').open");
    await key('Enter', 13, '\r');
    const expanded = await settingsOpen();
    await key('Enter', 13, '\r');
    const collapsed = !(await settingsOpen());
    await evaluate(`{
      const doc = document.querySelector('iframe').contentDocument;
      doc.querySelector('#ruby-dictionaries').open = true;
      doc.querySelector('#ruby-dictionary-select').focus();
    }`);
    await key('Tab', 9);
    const tabFocus = await active();
    await key('Enter', 13, '\r');
    const enterFocus = await active();
    await evaluate("document.querySelector('iframe').contentDocument.querySelector('#ruby-entry-list-section summary').focus()");
    const listOpen = () => evaluate("document.querySelector('iframe').contentDocument.querySelector('#ruby-entry-list-section').open");
    await key('Enter', 13, '\r');
    const listClosed = !(await listOpen());
    await key('Enter', 13, '\r');
    const listReopened = await listOpen();
    await evaluate("document.querySelector('iframe').contentDocument.querySelector('#ruby-proposals summary').focus()");
    await key('Enter', 13, '\r');
    await key('Tab', 9);
    const proposalFocus = await active();
    await evaluate(`{
      const doc = document.querySelector('iframe').contentDocument;
      doc.querySelector('#ruby-proposal-text').value = '[{"base":"星屑","reading":"ほしくず"}]';
    }`);
    await key('Tab', 9);
    await key('Enter', 13, '\r');
    const proposalLoaded = await evaluate("!document.querySelector('iframe').contentDocument.querySelector('#ruby-proposal-analyze').disabled");
    if (!(rubyTab && convertTab && lastTab && firstControl)) {
      message = 'FAIL: 矢印キー・End・Tab でタブを操作できません';
    } else if (!(expanded && collapsed)) {
      message = 'FAIL: Enter でルビの抽出設定を開閉できません';
    } else if (tabFocus !== 'ruby-dictionary-add' || enterFocus !== 'ruby-dictionary-name') {
      message = `FAIL: Tab と Enter で辞書を追加できません（${tabFocus} → ${enterFocus}）`;
    } else if (!(listClosed && listReopened)) {
      message = 'FAIL: Enter で登録一覧を開閉できません';
    } else if (proposalFocus !== 'ruby-proposal-text' || !proposalLoaded) {
      message = 'FAIL: Tab と Enter で提案 JSON を読み込めません';
    } else {
      message += ' / キーボード操作';
    }

    if (message.startsWith('PASS:')) {
      // Supply the previous app entry point while loading the real, current ruby module.
      const previousApp = `
        import { setupAutoRuby } from './auto-ruby-ui.js';
        const byId = id => document.getElementById(id);
        setupAutoRuby({
          input: byId('input'), source: byId('source'), target: byId('target'),
          publish(result, message) {
            byId('output').value = result.text;
            byId('status').textContent = message;
          },
          invalidateResult() {}
        });
      `;
      let requested = false;
      handleEvent = event => {
        if (event.method !== 'Fetch.requestPaused') return;
        requested = true;
        void call('Fetch.fulfillRequest', {
          requestId: event.params.requestId, responseCode: 200,
          responseHeaders: [{ name: 'Content-Type', value: 'text/javascript; charset=utf-8' }],
          body: Buffer.from(previousApp).toString('base64')
        });
      };
      await call('Network.enable');
      await call('Network.setCacheDisabled', { cacheDisabled: true });
      await call('Fetch.enable', { patterns: [{ urlPattern: '*/src/app.js*' }] });
      const legacyUrl = new URL('../index.html?previous-app', url).href;
      await call('Page.navigate', { url: legacyUrl });
      for (let i = 0; i < 100; i++) {
        if (await evaluate(`location.href === ${JSON.stringify(legacyUrl)} && !document.getElementById('ruby-analyze')?.disabled`) && requested) break;
        await sleep(50);
      }
      const response = await call('Runtime.evaluate', {
        expression: `(async () => {
          const byId = id => document.getElementById(id);
          const set = (id, value) => {
            byId(id).value = value;
            byId(id).dispatchEvent(new Event('change', { bubbles: true }));
          };
          byId('tab-ruby').click();
          byId('input').value = '咆哮。[newpage]';
          set('ruby-target', 'kakuyomu');
          set('page-break', 'separator');
          set('separator', '◆');
          byId('ruby-analyze').click();
          for (let i = 0; i < 200 && byId('ruby-apply').disabled; i++) {
            await new Promise(resolve => setTimeout(resolve, 50));
          }
          byId('ruby-apply').click();
          return {
            output: byId('output').value,
            status: byId('ruby-status').textContent,
            sharedStatus: byId('status').textContent
          };
        })()`,
        awaitPromise: true, returnByValue: true
      });
      await call('Fetch.disable');
      handleEvent = () => {};
      const applied = response.result?.result?.value;
      if (!requested || applied?.output !== '｜咆哮《ほうこう》。◆' || !applied.sharedStatus.includes('適用 1件')) {
        message = `FAIL: 旧版の画面コードと現在のルビ機能での適用 ${JSON.stringify(applied)}`;
      } else {
        message += ' / 旧版の画面コードとの組み合わせ';
      }
    }

    if (message.startsWith('PASS:')) {
      const checkUnavailable = async (startupUrl, expectedNotice) => {
        const response = await call('Page.navigate', { url: startupUrl });
        if (response.result?.errorText) throw new Error(response.result.errorText);
        const check = `(() => {
          if (location.href !== ${JSON.stringify(startupUrl)} || document.readyState !== 'complete') return null;
          const ruby = document.getElementById('tab-ruby');
          ruby.click();
          return {
            active: ruby.getAttribute('aria-selected'),
            visible: !document.getElementById('panel-ruby').hidden,
            notice: document.getElementById('status').textContent,
            disabled: document.getElementById('ruby-analyze').disabled
          };
        })()`;
        let state;
        for (let i = 0; i < 40; i++) {
          state = await evaluate(check);
          if (state?.notice.includes(expectedNotice)) break;
          await sleep(50);
        }
        return state;
      };
      await call('Network.setBlockedURLs', { urls: ['*/src/dictionary-ui.js*'] });
      const blockedNotice = '変換機能を読み込めませんでした';
      const fileNotice = 'HTTP';
      const cases = [
        ['モジュール取得失敗', blockedNotice, await checkUnavailable(new URL('../index.html?blocked-module', url).href, blockedNotice)],
        ['ローカルファイル', fileNotice, await checkUnavailable(new URL('../index.html', import.meta.url).href, fileNotice)]
      ];
      const failures = cases.filter(([, notice, state]) =>
        state?.active !== 'true' || !state.visible || !state.disabled || !state.notice.includes(notice));
      if (failures.length) {
        message = `FAIL: ${failures.map(([name, , state]) => `${name} ${JSON.stringify(state)}`).join(' / ')}`;
      } else {
        message += ' / モジュール取得失敗時とファイル直開き時のタブ・案内';
      }
    }
  }
  console.log(message || 'タイムアウト');
  if (!message.startsWith('PASS:')) process.exitCode = 1;
  ws.send(JSON.stringify({ id: ++id, method: 'Browser.close' }));
} finally { ws?.close(); browser.kill(); }
