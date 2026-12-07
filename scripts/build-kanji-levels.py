"""Build a conservative grade table from mimneko/kanji-data's CSV.

Usage: python scripts/build-kanji-levels.py <csv-path> <output-path>
"""
import collections
import csv
import json
import sys
import unicodedata

labels = {f'{i}級': str(i) for i in range(1, 11)}
labels.update({'準1級': 'pre1', '準2級': 'pre2'})
observed = collections.defaultdict(set)
with open(sys.argv[1], encoding='utf-8-sig', newline='') as source:
    for row in csv.DictReader(source):
        char, label = row['漢字テキスト'], row['漢検級']
        if len(char) != 1 or not unicodedata.name(char, '').startswith(('CJK UNIFIED IDEOGRAPH-', 'CJK COMPATIBILITY IDEOGRAPH-')):
            continue
        observed[char].add(labels.get(label))

# Ambiguous categories, unassigned characters, and conflicting entries remain unknown.
grades = {char: next(iter(values)) for char, values in sorted(observed.items())
          if len(values) == 1 and None not in values}
result = {'schemaVersion': 1, 'source': 'mimneko/kanji-data: 漢検漢字辞典漢字.csv',
          'edition': '0be3577f7939ec85d2b4e373a7a94262e7449e13', 'grades': grades}
with open(sys.argv[2], 'w', encoding='utf-8', newline='\n') as output:
    json.dump(result, output, ensure_ascii=False, separators=(',', ':'))
    output.write('\n')
print(f'{len(grades)} characters; {len(observed) - len(grades)} ambiguous or unassigned')
