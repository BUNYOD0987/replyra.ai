import json, re, pathlib, sys
d = pathlib.Path(__file__).parent
src = (d / 'source.html').read_text(encoding='utf8')
assets = json.loads((d / '../landing-night/assets.json').read_text())
out = re.sub(r'\{\{(ASSET_\d+)\}\}', lambda m: assets[m.group(1)], src)
left = re.findall(r'\{\{[^}]+\}\}', out)
if left:
    sys.exit('unresolved: %s' % left)
(d / 'login.build.html').write_text(out, encoding='utf8')
print('built', len(out), 'bytes')
