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
