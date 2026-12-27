"""Builds the store icon and banner from art/, and turns the raw screenshots into upload files.
   python build-graphics.py        Needs Pillow and Chrome. Fails if a file breaks a Play rule."""
import pathlib, subprocess, sys, tempfile
from PIL import Image

here = pathlib.Path(__file__).parent.resolve()
out = here / 'graphics'
chrome = r'C:\Program Files\Google\Chrome\Application\chrome.exe'
SHOTS = ['ideas', 'draw', 'solar', 'lesson', 'timeline']

def render(page, size):
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        png = pathlib.Path(tmp) / 'o.png'
        subprocess.run([chrome, '--headless=new', '--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files',
                        f'--user-data-dir={tmp}/p', '--force-device-scale-factor=1', '--virtual-time-budget=3000',
                        f'--window-size={size[0]},{size[1] + 200}', f'--screenshot={png}', (here / 'art' / page).as_uri()],
                       check=True, timeout=50, capture_output=True)
        return Image.open(png).convert('RGBA').crop((0, 0, *size))

if '--shots' not in sys.argv:
    render('icon.html', (512, 512)).save(out / 'icon-512.png', optimize=True)
    render('feature-graphic.html', (1024, 500)).convert('RGB').save(out / 'feature-1024x500.png', optimize=True)
for i, name in enumerate(SHOTS, 1):
    raw = out / f'raw-{name}.png'
    if raw.exists():
        Image.open(raw).convert('RGB').save(out / f'phone-{i}-{name}.png', optimize=True)

bad = []
def check(name, size, mode, limit):
    f = out / name
    im = Image.open(f)
    print(f'{name:26} {im.size[0]}x{im.size[1]} {im.mode:5} {f.stat().st_size // 1024} KB')
    if im.size != size or im.mode != mode or f.stat().st_size > limit:
        bad.append(name)
check('icon-512.png', (512, 512), 'RGBA', 1024 * 1024)
check('feature-1024x500.png', (1024, 500), 'RGB', 15 * 1024 * 1024)
for i, name in enumerate(SHOTS, 1):
    check(f'phone-{i}-{name}.png', (1080, 1920), 'RGB', 8 * 1024 * 1024)
sys.exit(f'Breaks a Play rule: {bad}' if bad else 0)
