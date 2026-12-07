#!/usr/bin/env python3
"""Check (and optionally merge) the app's string catalog against the keys a build extracted.

usage: strings.py DERIVED_DATA [--merge TRANSLATIONS.py]

Reads every *.stringsdata the app (NEVORA), the widget extension (NevoraWidgets) and the notification service
(NevoraNotificationService) produced under DERIVED_DATA and checks each against its own catalog (App/, Widgets/ and
NotificationService/Localizable.xcstrings), then:
  - reports keys missing from App/Localizable.xcstrings or without a Spanish value,
  - reports Spanish values whose placeholders differ from the key's,
  - reports copy that breaks docs/design/voice.md: hype and filler words, exclamation marks, emoji and em dashes,
  - with --merge, adds Spanish values from a Python file defining ES = {key: value} and drops keys no longer used.
    The file may also define PLURALS = {key: {'en': forms, 'es': forms}} for counts, where forms is
    {'one': ..., 'other': ...}, or {'format': '%#@n@ · %2$@ h', 'arg': 1, 'one': ..., 'other': ...} when the string has
    other arguments too ('%arg' stands for the number inside a form).
Exit status 1 when anything is missing or mismatched, so CI can run it after a build.
"""
import glob, json, re, runpy, sys, pathlib

root = pathlib.Path(__file__).resolve().parent.parent
# Each target's build folder name and the catalog its strings belong in.
targets = [('NEVORA', root / 'App' / 'Localizable.xcstrings'), ('NevoraWidgets', root / 'Widgets' / 'Localizable.xcstrings'),
           ('NevoraNotificationService', root / 'NotificationService' / 'Localizable.xcstrings')]
spec = re.compile(r'%(?:\d+\$)?(?:lld|ld|d|@|f|\.\d+f)')

# Words and marks the voice rules ban in either language (docs/native/ios-app-roadmap.md, "Words we don't use").
banned = re.compile(r"\b(?:oops|uh-oh|whoops|seamless(?:ly)?|effortless(?:ly)?|unlock|supercharge|elevate|boost|streamline|"
                    r"hassle-free|awesome|simply|just|great job|all set|ups|fácilmente|genial)\b|^something went wrong\.?$|[!¡—]|"
                    r"[\U0001F300-\U0001FAFF\u2600-\u27BF]", re.IGNORECASE)

def unit(value):
    return {'stringUnit': {'state': 'translated', 'value': value}}

def plural(forms):
    if 'format' in forms:
        name = re.search(r'%#@(\w+)@', forms['format']).group(1)
        return {'stringUnit': {'state': 'translated', 'value': forms['format']},
                'substitutions': {name: {'argNum': forms['arg'], 'formatSpecifier': 'lld',
                                         'variations': {'plural': {k: unit(forms[k]) for k in ('one', 'other')}}}}}
    return {'variations': {'plural': {k: unit(forms[k]) for k in ('one', 'other')}}}

def texts(localization):
    """Every text a localization can show: its plain value, or each plural form."""
    if not localization: return []
    found = []
    if 'stringUnit' in localization and not localization.get('substitutions'): found.append(localization['stringUnit']['value'])
    for name, sub in localization.get('substitutions', {}).items():
        whole = localization['stringUnit']['value']
        found += [whole.replace(f'%#@{name}@', f['stringUnit']['value'].replace('%arg', '%lld')) for f in sub['variations']['plural'].values()]
    found += [f['stringUnit']['value'] for f in localization.get('variations', {}).get('plural', {}).values()]
    return found

def wording(s):
    return sorted({m.group(0) for m in banned.finditer(s)})

def specifiers(s):
    return sorted(re.sub(r'\d+\$', '', m) for m in spec.findall(s))

def main():
    dd = sys.argv[1]
    source = runpy.run_path(sys.argv[sys.argv.index('--merge') + 1]) if '--merge' in sys.argv else None
    total_keys = total_problems = 0
    for product, catalog_path in targets:
        keys = set()
        found = glob.glob(f'{dd}/Build/Intermediates.noindex/**/{product}.build/**/*.stringsdata', recursive=True)
        if not found and product != 'NEVORA':
            continue  # An older build without this target.
        for f in found:
            for table, entries in json.load(open(f))['tables'].items():
                if table == 'Localizable':
                    keys.update(e['key'] for e in entries if e['key'])  # '' is an unlabeled field, nothing to translate
        keys_count, problems = check(keys, catalog_path, source)
        total_keys += keys_count; total_problems += problems
    print(f'{total_keys} keys, {total_problems} problems')
    sys.exit(1 if total_problems else 0)

def check(keys, catalog_path, source):
    catalog = json.load(open(catalog_path)) if catalog_path.exists() else {'sourceLanguage': 'en', 'strings': {}, 'version': '1.0'}
    if source is not None:
        es, plurals = source['ES'], source.get('PLURALS', {})
        strings = {}
        for k in sorted(keys):
            entry = catalog['strings'].get(k, {})
            if k in es:
                entry.setdefault('localizations', {})['es'] = unit(es[k])
            for lang, forms in plurals.get(k, {}).items():
                entry.setdefault('localizations', {})[lang] = plural(forms)
            strings[k] = entry
        catalog['strings'] = strings
        catalog_path.write_text(json.dumps(catalog, ensure_ascii=False, indent=2, sort_keys=True) + '\n')
    problems = 0
    for k in sorted(keys):
        localizations = catalog['strings'].get(k, {}).get('localizations', {})
        shown = texts(localizations.get('es'))
        if not shown:
            print(f'missing es ({catalog_path.parent.name}): {k!r}'); problems += 1
        for value in shown:
            if specifiers(value) != specifiers(k):
                print(f'placeholders differ: {k!r} -> {value!r}'); problems += 1
        for text in [k, *shown, *texts(localizations.get('en'))]:
            if found := wording(text):
                print(f'wording {found}: {text!r}'); problems += 1
    return len(keys), problems

main()
