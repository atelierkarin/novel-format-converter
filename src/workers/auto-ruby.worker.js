import '../../assets/vendor/kuromoji/build/kuromoji.js';
import { jukujikun } from '../../assets/data/jukujikun.js';
import { analyzeRuby } from '../core/auto-ruby.js';
import { parseKanjiLevels } from '../japanese/kanji-level.js';

let tokenizerPromise;
let levelsPromise;
function getDefaultLevels() {
  if (!levelsPromise) {
    levelsPromise = fetch(new URL('../../assets/data/kanji-levels.json', import.meta.url))
      .then(response => { if (!response.ok) throw new Error('級データを取得できません。'); return response.text(); })
      .then(parseKanjiLevels)
      .catch(error => { levelsPromise = null; throw error; });
  }
  return levelsPromise;
}
function getTokenizer() {
  if (!tokenizerPromise) {
    // kuromoji's browser bundle applies path.join, which corrupts URL schemes.
    const dicPath = new URL('../../assets/vendor/kuromoji/dict/', import.meta.url).pathname;
    tokenizerPromise = new Promise((resolve, reject) => {
      self.kuromoji.builder({ dicPath }).build((error, tokenizer) => error ? reject(error) : resolve(tokenizer));
    }).catch(error => { tokenizerPromise = null; throw error; });
  }
  return tokenizerPromise;
}

self.addEventListener('message', async event => {
  const { requestId, text, source, options } = event.data;
  try {
    self.postMessage({ requestId, state: 'loading' });
    const [tokenizer, levels] = await Promise.all([getTokenizer(), options.levels ?? getDefaultLevels()]);
    self.postMessage({ requestId, state: 'analyzing' });
    const result = analyzeRuby(text, source, { ...options, levels, jukujikun: options.includeJukujikun ? jukujikun : [] }, value => tokenizer.tokenize(value));
    self.postMessage({ requestId, state: 'done', result });
  } catch {
    self.postMessage({ requestId, state: 'error', message: '辞書の読込または解析に失敗しました。通常の記法変換は利用できます。' });
  }
});
