# Third-party notices

## kuromoji.js 0.1.2 and IPADIC

- Source: <https://www.npmjs.com/package/kuromoji/v/0.1.2>, <https://github.com/takuyaa/kuromoji.js>
- The unmodified browser bundle and `dict/*.dat.gz` are extracted from the npm package. Archive SHA-256: `ccf8778839df92ae3a3d64a93998ac92d1e92c7f73fe6193295a5258c98308b4`. Browser bundle SHA-256: `ab0ac10f1c4a9b5e246e63e57b04ba14d3a6148cd7e8d62cb97a960d4f85a3e6`.
- kuromoji.js is Apache-2.0: [license](assets/vendor/kuromoji/LICENSE-2.0.txt). Its dictionary derives from mecab-ipadic-2.7.0-20070801 and ICOT Free Software; their copyright, redistribution conditions and disclaimers are reproduced in the upstream [NOTICE](assets/vendor/kuromoji/NOTICE.md).
- The bundled browser build includes async, doublearray, zlib.js and code derived from lodash and the Node.js process shim. Their MIT notices are in [async](assets/vendor/kuromoji/LICENSE-async.txt), [doublearray](assets/vendor/kuromoji/LICENSE-doublearray.txt), [zlib.js](assets/vendor/kuromoji/LICENSE-zlibjs.txt), [lodash](assets/vendor/kuromoji/LICENSE-lodash.txt), and the process shim's notice embedded in the browser bundle. The upstream lockfile identifies async 2.6.0, doublearray 0.0.2, zlibjs 0.3.1 and lodash 4.17.5; the prebuilt npm bundle itself does not provide independently verifiable versions for every embedded component.
- To reproduce the vendored files, obtain `kuromoji-0.1.2.tgz` from npm, check the archive SHA-256 above, and extract only `package/build/kuromoji.js`, `package/dict/`, `package/LICENSE-2.0.txt`, and `package/NOTICE.md`. The separately included MIT texts come from the versions listed above.

## mimneko/kanji-data

- Source: <https://github.com/mimneko/kanji-data>, commit `0be3577f7939ec85d2b4e373a7a94262e7449e13`; [CC0 1.0](https://github.com/mimneko/kanji-data/blob/0be3577f7939ec85d2b4e373a7a94262e7449e13/LICENSE).
- The source file `漢検漢字辞典漢字.csv` has SHA-256 `e3a3bade7bb738f6e25d2ff14ea4118ed3b18d9cd32f49dd6a90f5eb6d8ef84f`. Its README cites the second edition of 『漢検漢字辞典』 (2014) and 漢字ペディア as references. The included [generated grade table](assets/data/kanji-levels.json) has SHA-256 `fb4c8330a1bd197ba4ad763c3ae35ecba81572dad024b1f526af55f27038bc42`.
- Run `python scripts/build-kanji-levels.py <source-csv> assets/data/kanji-levels.json` to reproduce the JSON. The script selects unambiguous single-code-point CJK characters and their exclusive grade; entries marked `1/準1級`, `配当外`, conflicting classifications, and image-only entries are omitted instead of being guessed. The resulting file contains 5,533 characters.
- The classifications are derived from the named dataset, not represented as an official or independently verified list. The source license is a dedication by its authors; its stated references are documented above.

## Jukujikun selection

- [assets/data/jukujikun.js](assets/data/jukujikun.js) contains 16 word and reading pairs selected from the appendix to the Cabinet Notice No. 2 of November 30, 2010. The pairs were transcribed into JavaScript in appendix order. [Agency for Cultural Affairs, Jōyō Kanji Table](https://www.bunka.go.jp/kokugo_nihongo/sisaku/joho/joho/kijun/naikaku/kanji/index.html)
- Article 13(ii) of Japan's Copyright Act excludes government notices from copyright protection. [Copyright Act](https://laws.e-gov.go.jp/law/345AC0000000048)
- SHA-256: `e5d2a0c39b858b3f3ac55efb9b55b4328d98309913c1ef15730edd91cba45bc9`.

## wordfreq — trial novel mode

- Robyn Speer and Luminoso Technologies, Inc., [wordfreq Japanese `large` word list](https://github.com/rspeer/wordfreq/blob/ec48c0a1237f271b343fa4e38fb896c8da587804/wordfreq/data/large_ja.msgpack.gz), revision `ec48c0a1237f271b343fa4e38fb896c8da587804`. The upstream data are distributed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Source SHA-256: `e6ab743b939c1802fc03791f1d58dee2861e822ceecdcdee3f0e05b863ef26d8`.
- The [adapted frequency table](assets/data/novel-wordfreq.json) is distributed under CC BY-SA 4.0. It decodes cBpack to Zipf values and retains 85,754 single tokens containing kanji. Frequency lookups here use exact keys from the surface form or tokenizer base form. Attribution and adaptation metadata are embedded in the JSON.
- Upstream Japanese data credits include Wikipedia, OpenSubtitles via OPUS, OSCAR, Twitter, and Reddit. For original credits and applicable notices, see the [upstream sources](https://github.com/rspeer/wordfreq#sources-and-supported-languages) and [license notes](https://github.com/rspeer/wordfreq#license).
- Generated SHA-256: `a8d15c9ae9b99e6cd5e914b5da29f21e43883e707ab6cab7a7e28c5a0bbd3047`.

## kanaemi-dict — trial novel mode

- Kanaemi project (`kanaemi-app`), [kanaemi-dict basic dictionary `v20261124.01`](https://github.com/kanaemi-app/kanaemi-dict/releases/tag/v20261124.01). The data are CC BY 4.0. The distributed [license](assets/vendor/kanaemi/LICENSE.txt) and upstream [material notices](assets/vendor/kanaemi/NOTICE.md) accompany the selected readings. Source `kanaemi-base.zip` SHA-256: `bf5ab05a0c156fb441fe7b36d1c135d029d81416cd501885d5477b4858d08e3d`.
- The [adapted reading data](assets/data/novel-readings.json) identify these pairs with `kanaemi`. We selected written forms and readings, normalized kana for comparison, and recorded the reading and suffix separately for the curated entry `由々しき`.

## Japanese WordNet 2.1 — trial novel mode

- [Japanese WordNet 2.1](https://bond-lab.github.io/wnja/index.ja.html). © 2009–2011 NICT, 2012–2015 Francis Bond, 2016–2017 Francis Bond and Takayuki Kuribayashi, 2018–2020 Francis Bond, 2021–2026 Francis Bond and Takayuki Kuribayashi. See the [upstream release](https://github.com/bond-lab/wnja/releases/tag/v2.1) and the accompanying [Japanese WordNet license](assets/vendor/wordnet-ja/LICENSE.txt). Source `wnja-2.1.tar.xz` SHA-256: `e6f141db243a78c729f5ef29a0dd2bdf434087dae170ad49b01034f19d9ff584`.
- The adapted reading data identify these pairs with `wordnet`. We selected written forms and kana readings from matching lexical entries, combined kana variants for comparison, and included the WordNet license in the data metadata. [Adapted reading data](assets/data/novel-readings.json)

## v1.5.0 context and glossary references

- Bundled IPADIC 2.7.0 provided readings for six glossary terms. Its redistribution terms accompany the bundled dictionary. [IPADIC notice](assets/vendor/kuromoji/NOTICE.md)
- Shogakukan's Digital Daijisen was consulted for the readings of 琥珀色 and 負ぶさる. [琥珀色](https://kotobank.jp/word/%E7%90%A5%E7%8F%80%E8%89%B2-192768) · [負ぶさる](https://kotobank.jp/word/%E8%B2%A0%E3%81%B6%E3%81%95%E3%82%8B-454155)
- The Japan Kanji Aptitude Testing Foundation's Kanjipedia was consulted for the readings of 帳, 業 and 露 in the registered phrases. [帳](https://www.kanjipedia.jp/kotoba/0000146700) · [業](https://www.kanjipedia.jp/sakuin/doukunigi/items/0007424500) · [露](https://www.kanjipedia.jp/kotoba/0007335300)
- Generated reading-data SHA-256 is `a9d815d49b3a64839769a2a592257b023373ef963840699fae1774914fd60f21`. [Reading data](assets/data/novel-readings.json)

To reproduce the two trial data files, put the three named archives in a local directory and run `python scripts/build-novel-ruby-data.py <source-directory>` with Python 3 and `msgpack`. The script verifies the source checksums and uses only local files. The browser uses the generated JSON files.
