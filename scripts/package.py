"""Bundle only known source files, public fixtures and the desktop builds."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
from hashlib import sha256
from shutil import copyfile
import os

os.chdir(Path(__file__).resolve().parents[1])
dist=Path('dist')
out=dist/'github'
downloads=Path('downloads')
downloads.mkdir(exist_ok=True)
extension=['manifest.json','background.js','editor.html','editor.js','receive.js','icon.png']
sources=['README.md','index.html','manifest.webmanifest','icon-192.png','icon-512.png','preview.png','sw.js',
         'tests/smoke.cjs','tests/extension.cjs','tests/desktop.c',
         'desktop/Info.plist','desktop/mac.m','desktop/mac-test.inc','desktop/windows.c',
         'desktop/editor.h','desktop/README.md','docs/browser.md',
         'docs/desktop.png','docs/clipboard.png','docs/compare-a.png','docs/compare-b.png',
         'scripts/build-extension.mjs','scripts/build-mac.sh','scripts/build-windows.py',
         'scripts/test-mac.sh','scripts/package.py']+['extension/'+f for f in extension]
binaries=['Yinge-macOS.zip','Yinge-Windows-x64.exe','Yinge-Windows-ARM64.exe']
for f in binaries:
    if not (dist/f).is_file():
        raise FileNotFoundError('Please build the desktop apps first: '+f)
if Path('extension/editor.js').read_text(encoding='utf8').strip()!=Path('index.html').read_text(encoding='utf8').split('<script>')[1].split('</script>')[0].strip():
    raise RuntimeError('Sync the extension first: node scripts/build-extension.mjs')
with ZipFile(dist/'yinge-extension.zip','w',ZIP_DEFLATED,compresslevel=9) as z:
    for f in extension:
        z.write(Path('extension')/f,f)
copyfile('index.html',dist/'隐格打码.html')
copyfile('index.html',downloads/'Yinge.html')
for f in binaries+['yinge-extension.zip']:
    copyfile(dist/f,downloads/f)
deliverables=binaries+['yinge-extension.zip','Yinge.html']
(downloads/'SHA256SUMS.txt').write_text(''.join(
    sha256((downloads/f).read_bytes()).hexdigest()+'  '+f+'\n' for f in deliverables),encoding='utf8')
sources+=['downloads/'+f for f in deliverables+['SHA256SUMS.txt']]
with ZipFile(dist/'yinge-github.zip','w',ZIP_DEFLATED,compresslevel=9) as z:
    for name in sources:
        target=out/name
        target.parent.mkdir(parents=True,exist_ok=True)
        copyfile(name,target)
        if name.endswith('.sh'):
            target.chmod(0o755)
        z.write(target,name)
with ZipFile(dist/'yinge-github.zip') as z:
    assert not z.testzip()
    assert all(z.read(n)==Path(n).read_bytes() for n in sources)
print(f'Packaged {len(sources)} files in {dist/"yinge-github.zip"}')
