import '../../assets/vendor/kuromoji/build/kuromoji.js';
import { jukujikun } from '../../assets/data/jukujikun.js';
import { analyzeRuby } from '../core/auto-ruby.js?v=1.5.0';
import { parseKanjiLevels } from '../japanese/kanji-level.js';
import { parseNovelFrequency, parseNovelReadings } from '../japanese/novel-ruby.js?v=1.5.0';

let tokenizerPromise;
let levelsPromise;
const novelData = new Map();

function getOptionalData(file, parse) {
  if (!novelData.has(file)) {
    const promise = fetch(new URL(`../../assets/data/${file}`, import.meta.url))
      .then(response => {
        if (!response.ok) throw new Error('小説向けのデータを取得できません。');
        return response.json();
      })
      .then(parse)
      .catch(() => { novelData.delete(file); return null; });
    novelData.set(file, promise);
  }
  return novelData.get(file);
}

async function getNovelData() {
  const [frequency, readings] = await Promise.all([
    getOptionalData('novel-wordfreq.json', parseNovelFrequency),
    getOptionalData('novel-readings.json?v=1.5.0', parseNovelReadings)
  ]);
  return { frequency, ...readings, readingDataAvailable: readings !== null };
}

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
    const [tokenizer, levels, novel] = await Promise.all([
      getTokenizer(), options.levels ?? getDefaultLevels(), options.mode === 'novel' && !options.proposals ? getNovelData() : null
    ]);
    self.postMessage({ requestId, state: 'analyzing' });
    const result = analyzeRuby(text, source, {
      ...options, levels, novel, jukujikun: options.includeJukujikun ? jukujikun : []
    }, value => tokenizer.tokenize(value));
    if (novel && !novel.frequency) result.warnings.push('FREQUENCY_UNAVAILABLE');
    if (novel && !novel.readingDataAvailable) result.warnings.push('READINGS_UNAVAILABLE');
    if (novel?.contextDataInvalid) result.warnings.push('CONTEXTS_INVALID');
    self.postMessage({ requestId, state: 'done', result });
  } catch {
    self.postMessage({ requestId, state: 'error', message: '辞書の読込または解析に失敗しました。通常の記法変換は利用できます。' });
  }
});
