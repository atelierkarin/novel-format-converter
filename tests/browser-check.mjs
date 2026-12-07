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
  ws.onmessage = event => { const message = JSON.parse(event.data); if (message.id && pending.has(message.id)) { pending.get(message.id)(message); pending.delete(message.id); } };
  const call = (method, params = {}) => new Promise(resolve => { const next = ++id; pending.set(next, resolve); ws.send(JSON.stringify({ id: next, method, params })); });
  let message = '';
  for (let i = 0; i < 600; i++) {
    const response = await call('Runtime.evaluate', { expression: "document.querySelector('#result')?.textContent", returnByValue: true });
    message = response.result?.result?.value ?? '';
    if (/^(PASS|FAIL):/.test(message)) break;
    await sleep(100);
  }
  console.log(message || 'タイムアウト');
  if (!message.startsWith('PASS:')) process.exitCode = 1;
  ws.send(JSON.stringify({ id: ++id, method: 'Browser.close' }));
} finally { ws?.close(); browser.kill(); }
