"""Run after npm run build. Package with portable ZIP paths and verify local assets."""
import hashlib
import argparse
import json
from pathlib import Path
import re
import zipfile

parser = argparse.ArgumentParser()
parser.add_argument('--output', default='taptap-h5-v3.zip', help='ZIP filename in the project root')
parser.add_argument('--taptap', action='store_true', help='exclude real school/company identity artwork')
args = parser.parse_args()
if Path(args.output).name != args.output or not args.output.endswith('.zip'):
    parser.error('--output must be a ZIP filename, not a path')
root = Path(__file__).resolve().parents[1]
dist = root / 'dist'
output = root / args.output
generic_endings = {
    'expelled.webp', 'self-doubt-quit.webp', 'age-anxiety-pivot.webp',
    'stress-breakdown.webp', 'delayed-graduation.webp', 'failed.webp',
}

def is_branded_asset(file: Path) -> bool:
    relative = file.relative_to(dist).as_posix()
    if relative.startswith(('assets/visuals/schools/', 'assets/visuals/companies/')):
        return True
    if relative.startswith('assets/visuals/endings/'):
        return file.name not in generic_endings
    return False

html = (dist / 'index.html').read_text(encoding='utf-8')
missing = []
reachable = set()
pending = []
for ref in re.findall(r'(?:src|href)="(\./[^\"]+)"', html):
    if not (dist / ref).is_file():
        missing.append(ref)
    elif Path(ref).suffix in ('.js', '.css'):
        pending.append((dist / ref).resolve())
# Only ship the current entry's compiled chunks, even when dist contains older builds.
while pending:
    file = pending.pop()
    if file in reachable:
        continue
    reachable.add(file)
    for ref in re.findall(r'["\x27](\./[^"\x27\s]+\.(?:js|css))["\x27]', file.read_text(encoding='utf-8')):
        dependency = (file.parent / ref).resolve()
        if not dependency.is_relative_to(dist.resolve()) or not dependency.is_file():
            missing.append(ref)
        else:
            pending.append(dependency)
for source in (root / 'src').rglob('*'):
    if source.suffix not in ('.ts', '.tsx'):
        continue
    for ref in re.findall(r'["\x27](\./(?:assets|characters)/[^"\x27]+\.(?:webp|jpg|png|svg|mp3))["\x27]', source.read_text(encoding='utf-8')):
        if args.taptap and is_branded_asset(dist / ref):
            continue
        if not (dist / ref).is_file():
            missing.append(ref)
manifest = json.loads((dist / 'assets/asset-manifest.json').read_text(encoding='utf-8'))
for entries in manifest['groups'].values():
    missing.extend(entry['url'] for entry in entries if not (dist / entry['url'].lstrip('/')).is_file())
if missing:
    raise SystemExit('Missing package assets: ' + ', '.join(sorted(set(missing))))
with zipfile.ZipFile(output, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
    for file in sorted(dist.rglob('*')):
        if file.is_file():
            if args.taptap and is_branded_asset(file):
                continue
            if file.parent == dist / 'assets' and file.suffix in ('.js', '.css') and file.resolve() not in reachable:
                continue
            archive.write(file, 'game/' + file.relative_to(dist).as_posix())
with zipfile.ZipFile(output) as archive:
    assert archive.testzip() is None
    assert all(name.startswith('game/') and '\\' not in name for name in archive.namelist())
    assert 'game/index.html' in archive.namelist() and 'game/boot.js' in archive.namelist()
    count = len(archive.namelist())
print(json.dumps({'package': output.name, 'bytes': output.stat().st_size, 'files': count,
                  'sha256': hashlib.sha256(output.read_bytes()).hexdigest(), 'missing_assets': []}, indent=2))
