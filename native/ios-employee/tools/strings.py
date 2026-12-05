#!/usr/bin/env python3
"""Check (and optionally merge) the app's string catalog against the keys a build extracted.

usage: strings.py DERIVED_DATA [--merge TRANSLATIONS.py]

Reads every NEVORA *.stringsdata under DERIVED_DATA, then:
  - reports keys missing from App/Localizable.xcstrings or without a Spanish value,
  - reports Spanish values whose placeholders differ from the key's,
  - reports copy that breaks docs/design/voice.md: hype and filler words, exclamation marks, emoji and em dashes,
  - with --merge, adds Spanish values from a Python file defining ES = {key: value} and drops keys no longer used.
Exit status 1 when anything is missing or mismatched, so CI can run it after a build.
"""
import glob, json, re, runpy, sys, pathlib

root = pathlib.Path(__file__).resolve().parent.parent
catalog_path = root / 'App' / 'Localizable.xcstrings'
spec = re.compile(r'%(?:\d+\$)?(?:lld|ld|d|@|f|\.\d+f)')

# Words and marks the voice rules ban in either language (docs/native/ios-app-roadmap.md, "Words we don't use").
banned = re.compile(r"\b(?:oops|uh-oh|whoops|seamless(?:ly)?|effortless(?:ly)?|unlock|supercharge|elevate|boost|streamline|"
                    r"hassle-free|awesome|simply|just|great job|all set|ups|fácilmente|genial)\b|^something went wrong\.?$|[!¡—]|"
                    r"[\U0001F300-\U0001FAFF\u2600-\u27BF]", re.IGNORECASE)

def wording(s):
    return sorted({m.group(0) for m in banned.finditer(s)})

def specifiers(s):
    return sorted(re.sub(r'\d+\$', '', m) for m in spec.findall(s))

def main():
    dd = sys.argv[1]
    keys = set()
    for f in glob.glob(f'{dd}/Build/Intermediates.noindex/**/NEVORA.build/**/*.stringsdata', recursive=True):
        for table, entries in json.load(open(f))['tables'].items():
            if table == 'Localizable':
                keys.update(e['key'] for e in entries if e['key'])  # '' is an unlabeled field, nothing to translate
    catalog = json.load(open(catalog_path)) if catalog_path.exists() else {'sourceLanguage': 'en', 'strings': {}, 'version': '1.0'}
    if '--merge' in sys.argv:
        es = runpy.run_path(sys.argv[sys.argv.index('--merge') + 1])['ES']
        strings = {}
        for k in sorted(keys):
            entry = catalog['strings'].get(k, {})
            if k in es:
                entry.setdefault('localizations', {})['es'] = {'stringUnit': {'state': 'translated', 'value': es[k]}}
            strings[k] = entry
        catalog['strings'] = strings
        catalog_path.write_text(json.dumps(catalog, ensure_ascii=False, indent=2, sort_keys=True) + '\n')
    problems = 0
    for k in sorted(keys):
        value = catalog['strings'].get(k, {}).get('localizations', {}).get('es', {}).get('stringUnit', {}).get('value')
        if value is None:
            print(f'missing es: {k!r}'); problems += 1
        elif specifiers(value) != specifiers(k):
            print(f'placeholders differ: {k!r} -> {value!r}'); problems += 1
        for text in (k, value or ''):
            if found := wording(text):
                print(f'wording {found}: {text!r}'); problems += 1
    print(f'{len(keys)} keys, {problems} problems')
    sys.exit(1 if problems else 0)

main()
