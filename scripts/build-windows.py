"""Wrap the existing PNG in Win32 icon resources. Requires Python 3 and Zig 0.14.1."""
import os
import struct
import subprocess
import tempfile
from pathlib import Path
root = Path(__file__).resolve().parents[1]
os.chdir(root)
def resource(kind, ident, data):
    # Standard Win32 .res header and DWORD alignment
    header = struct.pack('<IIHHHHIHHII', len(data), 32, 0xffff, kind, 0xffff,
                         ident, 0, 0x1030 if kind else 0, 0, 0, 0)
    return header + data + bytes(-len(data) % 4)

def build():
    icon = Path('icon-192.png').read_bytes()
    group = struct.pack('<HHHBBBBHHIH', 0, 1, 1, 192, 192, 0, 0, 1, 32, len(icon), 1)
    resources = resource(0, 0, b'') + resource(3, 1, icon) + resource(14, 1, group)
    Path('dist').mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        resfile = Path(tmp) / 'icon.res'
        resfile.write_bytes(resources)
        for cpu, label in [('x86_64','x64'), ('aarch64','ARM64')]:
            output = 'dist/Yinge-Windows-' + label + '.exe'
            subprocess.run([os.environ.get('ZIG','zig'),'cc','-std=c11','-target',cpu+'-windows-gnu',
                            '-Os','-s','-Wall','-Werror','-Wl,--subsystem,windows',
                            'desktop/windows.c', str(resfile),'-o',output,
                            '-luser32','-lgdi32','-lbcrypt','-lshell32','-ladvapi32'], check=True)
            print('Built',output)

if __name__ == '__main__':
    build()
