import json, re, sys, pathlib
d = pathlib.Path(__file__).parent
src = (d/'source.html').read_text(encoding='utf8')
assets = json.loads((d/'assets.json').read_text())
out = re.sub(r'\{\{(ASSET_\d+)\}\}', lambda m: assets[m.group(1)], src)
missing = re.findall(r'\{\{[^}]+\}\}', out)
if missing:
    sys.exit('unresolved placeholders: %s' % missing)
(d/'concept-c.build.html').write_text(out, encoding='utf8')
print('built', len(out), 'bytes')
