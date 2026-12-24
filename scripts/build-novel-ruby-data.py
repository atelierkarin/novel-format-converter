"""Build the trial novel-mode data from three local, versioned source archives."""

import argparse
import gzip
import hashlib
import io
import json
from pathlib import Path
import tarfile
import unicodedata
import xml.etree.ElementTree as ET
import zipfile

import msgpack


WORDFREQ_COMMIT = 'ec48c0a1237f271b343fa4e38fb896c8da587804'
SOURCE_HASHES = {
    'large_ja.msgpack.gz': 'e6ab743b939c1802fc03791f1d58dee2861e822ceecdcdee3f0e05b863ef26d8',
    'kanaemi-base.zip': 'bf5ab05a0c156fb441fe7b36d1c135d029d81416cd501885d5477b4858d08e3d',
    'wnja-2.1.tar.xz': 'e6f141db243a78c729f5ef29a0dd2bdf434087dae170ad49b01034f19d9ff584',
}

# Surface, candidate reason, ruby base, attested full reading.
GLOSSARY = [
    ('根茎', 'specialty', '根茎', 'こんけい'),
    ('林床', 'specialty', '林床', 'りんしょう'),
    ('葉脈', 'specialty', '葉脈', 'ようみゃく'),
    ('冪等', 'specialty', '冪等', 'べきとう'),
    ('由々しき', 'special-reading', '由々', 'ゆゆしき'),
    ('嬌姿', 'difficult', '嬌姿', 'きょうし'),
]
# Additional exact readings checked against the bundled IPADIC or the source below.
CURATED_GLOSSARY = (
    ('琥珀色', 'こはくいろ', 'daijisen'),
    ('格子戸', 'こうしど', 'ipadic'),
    ('唖然', 'あぜん', 'ipadic'),
    ('忸怩', 'じくじ', 'ipadic'),
    ('素性', 'すじょう', 'ipadic'),
    ('真摯', 'しんし', 'ipadic'),
    ('所詮', 'しょせん', 'ipadic'),
)
# Whole same-line literal, ruby base, UTF-16 offset, reading, reference.
CONTEXTS = (
    ('夜の帳', '帳', 2, 'とばり', 'kanjipedia'),
    ('至難の業', '業', 3, 'わざ', 'kanjipedia'),
    ('露わに', '露', 0, 'あら', 'kanjipedia'),
    ('露わ', '露', 0, 'あら', 'kanjipedia'),
    ('負ぶさる', '負', 0, 'お', 'daijisen'),
    ('負ぶさっ', '負', 0, 'お', 'daijisen'),
)
REFERENCE_TERMS = ('咆哮', '睦言', '躊躇', '明日', '一日', '人気', '生物')
COMMON_WORDS = ('嬉しい', '閑静', '呈する', '呈す', '呆然', '呆然と')


def load_source(directory, name):
    data = (directory / name).read_bytes()
    if hashlib.sha256(data).hexdigest() != SOURCE_HASHES[name]:
        raise ValueError(f'Unexpected SHA-256 for {name}')
    return data


def as_hiragana(reading):
    return ''.join(chr(ord(char) - 0x60) if 'ァ' <= char <= 'ヶ' else char for char in reading)


def frequency_data(archive):
    header, *buckets = msgpack.unpackb(gzip.decompress(archive), raw=False)
    if header != {'format': 'cB', 'version': 1}:
        raise ValueError('Unexpected wordfreq data format')
    entries = {}
    for index, bucket in enumerate(buckets):
        for word in bucket:
            if not any(char == '〇' or unicodedata.name(char, '').startswith(
                ('CJK UNIFIED IDEOGRAPH-', 'CJK COMPATIBILITY IDEOGRAPH-')
            ) for char in word):
                continue
            if not any(char.isspace() for char in word):
                entries[word] = (900 - index) / 100
    return {
        'schemaVersion': 1,
        'source': 'wordfreq Japanese large word list',
        'author': 'Robyn Speer and Luminoso Technologies, Inc.',
        'edition': WORDFREQ_COMMIT,
        'sourceUrl': f'https://github.com/rspeer/wordfreq/blob/{WORDFREQ_COMMIT}/wordfreq/data/large_ja.msgpack.gz',
        'sourceSha256': SOURCE_HASHES['large_ja.msgpack.gz'],
        'license': 'CC BY-SA 4.0',
        'licenseUrl': 'https://creativecommons.org/licenses/by-sa/4.0/',
        'creditsUrl': 'https://github.com/rspeer/wordfreq#sources-and-supported-languages',
        'upstreamCredits': ['Wikipedia', 'OpenSubtitles via OPUS', 'OSCAR', 'Twitter', 'Reddit'],
        'changes': 'Decoded cBpack to Zipf scores and retained single tokens containing kanji for local lookup.',
        'tokenization': 'MeCab with IPADIC (wordfreq)',
        'unit': 'zipf',
        'threshold': 3,
        'entries': sorted(entries.items()),
    }


def kanaemi_readings(archive, terms):
    readings = {word: set() for word in terms}
    with zipfile.ZipFile(io.BytesIO(archive)) as package:
        for line in package.read('base/kanaemi-base.tsv').decode('utf-8').splitlines():
            columns = line.split('\t')
            if len(columns) != 4:
                continue
            reading, surface, conjugation, _cost = columns
            if surface in readings and not conjugation:
                readings[surface].add(as_hiragana(reading))
        notices = {name: package.read(f'base/{name}') for name in ('LICENSE', 'NOTICE')}
    return readings, notices


def wordnet_readings(archive, terms):
    readings = {word: set() for word in terms}
    with tarfile.open(fileobj=io.BytesIO(archive), mode='r:xz') as package:
        xml = next(member for member in package.getmembers() if member.name.endswith('.xml'))
        lexicon = ET.parse(package.extractfile(xml)).getroot().find('Lexicon')
        for entry in lexicon.findall('LexicalEntry'):
            forms = entry.findall('Form')
            spellings = {entry.find('Lemma').get('writtenForm')}
            for form in forms:
                if form.get('script') not in ('hira', 'kana'):
                    spellings.add(form.get('writtenForm'))
            for surface in spellings.intersection(readings):
                readings[surface].update(
                    as_hiragana(form.get('writtenForm'))
                    for form in forms if form.get('script') in ('hira', 'kana')
                )
        license_text = package.extractfile('wnja/LICENSE').read()
    return readings, license_text


def reading_data(kanaemi, wordnet, wordnet_license):
    def sources(surface, reading):
        return [name for name, table in [('kanaemi', kanaemi), ('wordnet', wordnet)] if reading in table[surface]]

    glossary = []
    for surface, reason, base, full_reading in GLOSSARY:
        attested = sources(surface, full_reading)
        if not attested or not surface.startswith(base):
            raise ValueError(f'Cannot verify {surface} ({full_reading})')
        suffix = as_hiragana(surface[len(base):])
        if suffix and (not full_reading.endswith(suffix) or len(full_reading) <= len(suffix)):
            raise ValueError(f'Cannot align {surface} ({full_reading})')
        reading = full_reading[:-len(suffix)] if suffix else full_reading
        glossary.append({'surface': surface, 'base': base, 'reading': reading, 'reason': reason, 'sources': attested})
    glossary.extend({'surface': surface, 'base': surface, 'reading': reading, 'reason': 'difficult', 'sources': [source]}
                    for surface, reading, source in CURATED_GLOSSARY)

    references = []
    for surface in REFERENCE_TERMS:
        readings = sorted(kanaemi[surface] | wordnet[surface])
        references.append([surface, [{'reading': reading, 'sources': sources(surface, reading)} for reading in readings]])

    return {
        'sources': {
            'kanaemi': {
                'title': 'kanaemi-app / kanaemi-dict',
                'edition': 'v20261124.01',
                'url': 'https://github.com/kanaemi-app/kanaemi-dict/releases/tag/v20261124.01',
                'license': 'https://creativecommons.org/licenses/by/4.0/',
                'changes': 'Selected exact written form and reading pairs. Converted katakana to hiragana for comparison.',
                'notice': '../vendor/kanaemi/NOTICE.md',
            },
            'wordnet': {
                'title': 'Japanese WordNet 2.1',
                'url': 'https://bond-lab.github.io/wnja/index.ja.html',
                'license': wordnet_license.decode('utf-8'),
                'changes': 'Selected written forms and kana readings from matching WN-LMF lexical entries.',
            },
            'ipadic': {'title': 'IPADIC 2.7.0', 'notice': '../vendor/kuromoji/NOTICE.md'},
            'daijisen': {'title': '小学館 デジタル大辞泉', 'notice': '../../THIRD_PARTY_NOTICES.md#v150-context-and-glossary-references'},
            'kanjipedia': {'title': '漢字ペディア', 'notice': '../../THIRD_PARTY_NOTICES.md#v150-context-and-glossary-references'},
        },
        'glossary': glossary,
        'references': references,
        'commonWords': COMMON_WORDS,
        'contexts': [
            {'pattern': pattern, 'base': base, 'baseOffset': offset, 'reading': reading, 'sources': [source]}
            for pattern, base, offset, reading, source in CONTEXTS
        ],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source_directory', type=Path, help='directory holding the three source archives')
    parser.add_argument('--output', type=Path, default=Path(__file__).resolve().parents[1] / 'assets')
    args = parser.parse_args()
    source = args.source_directory
    terms = {item[0] for item in GLOSSARY} | set(REFERENCE_TERMS)
    frequencies = frequency_data(load_source(source, 'large_ja.msgpack.gz'))
    kanaemi, notices = kanaemi_readings(load_source(source, 'kanaemi-base.zip'), terms)
    wordnet, wordnet_license = wordnet_readings(load_source(source, 'wnja-2.1.tar.xz'), terms)
    reading = reading_data(kanaemi, wordnet, wordnet_license)

    output = args.output
    (output / 'data').mkdir(parents=True, exist_ok=True)
    for name, data, indent in [('novel-wordfreq.json', frequencies, None), ('novel-readings.json', reading, 2)]:
        encoded = json.dumps(data, ensure_ascii=False, indent=indent, separators=(',', ':') if indent is None else None)
        (output / 'data' / name).write_text(encoded + '\n', encoding='utf-8', newline='\n')
    for name, data in [
        ('kanaemi/LICENSE.txt', notices['LICENSE']), ('kanaemi/NOTICE.md', notices['NOTICE']),
        ('wordnet-ja/LICENSE.txt', wordnet_license),
    ]:
        destination = output / 'vendor' / name
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_bytes(data)


if __name__ == '__main__':
    main()
