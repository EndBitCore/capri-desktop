"""Pack Capri's authored PNG cels as lossless WebP, without resizing the bodies.

    python tools/build-sprite.py "path/to/капри 2 0"   (Pillow)

Each texture has the original drawing on the left and a narrow strip of face
cels on the right. Only the small visor/mouth crops need registration. The
renderer can blink and speak together without uploading another body.
"""
import shutil
import sys
from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parents[1] / 'assets' / 'capri' / 'poses'
if len(sys.argv) != 2:
    raise SystemExit(__doc__)
SRC = Path(sys.argv[1])
ART = SRC / 'новая капри'
OUT.mkdir(exist_ok=True)


def read(name, folder=ART):
    with Image.open(folder / (name + '.png')) as im:
        return im.convert('RGBA')


def write(name, im):
    im.save(OUT / (name + '.webp'), lossless=True, method=5)


# Eye midpoint, vector between pupils and mouth centre in the original PNG.
# The same landmarks register the visor on the two angled edge drawings.
poses = {
    'stand': ('stand', 450, 496, 52, -19, 457, 527),
    'hands': ('stndhand3face', 360, 494, 50, -18, 366, 529),
    'think': ('hmm', 350, 491, 52, -22, 352, 527),
    'wave1': ('hello (1)', 350, 496, 51, -19, 355, 528),
    'wave2': ('hello (2)', 348, 496, 52, -19, 353, 528),
    'nice': ('nice', 348, 496, 52, -19, 355, 527),
    'relaxed': ('stand2', 436, 431, 43, -17, 442, 458),
    'fold': ('openmouthpose', 357, 487, 51, -20, 366, 520),
    'seat': ('seatonwindow', 427, 471, 47, -18, 434, 501),
    'edge': ('outside the screen', 748, 522, 59, -48, 774, 559),
    'top': ('outside the window', 507, 741, 92, -39, 523, 799),
}
stand = read('stand')
blink = read('standblink')
smug = read('ehidna')
happy = read('yay')
smile = read('ehidnayay')
hand_blink = read('standhandblnk')
hand_open = read('standhand')  # openmouthand.png is byte-identical
hand_smug = read('ehiniymouthstand')
think_open = read('hmmopenmouth')


def pack(name, source, x, y, dx, dy, mx, my):
    body = read(source, SRC / 'взятие' if name == 'carry' else ART)
    unit = 2 if name in ('top', 'edge') else 1
    w, h = 144 * unit, 120 * unit
    left, top = x - w // 2, y - 52 * unit
    box = (left, top, left + w, top + h)
    sheet = Image.new('RGBA', (body.width + 16 + w, max(body.height, h * 6)))
    sheet.paste(body)
    # Map a point in the destination crop back to the donor's eye frame.
    ratio = complex(52, -19) / complex(dx, dy)

    def registered(donor, origin, centre):
        a, b = ratio.real, ratio.imag
        c = complex(*origin) + ratio * complex(left - centre[0], top - centre[1])
        return donor.transform((w, h), Image.Transform.AFFINE,
                               (a, -b, c.real, b, a, c.imag), Image.Resampling.BICUBIC)

    def mask(poly, centre):
        m = Image.new('L', (w, h))
        points = [complex(*centre) - complex(left, top) + complex(*p) / ratio for p in poly]
        ImageDraw.Draw(m).polygon([(round(p.real), round(p.imag)) for p in points], fill=255)
        return m

    visor = mask([(-48, 9), (-22, -17), (49, -40), (51, 10), (-33, 35)], (x, y))
    mouth = mask([(-30, 0), (26, -18), (30, -10), (4, 17), (-14, 14), (-30, 6)], (mx, my))
    for index in range(6):
        eyes, opened = divmod(index, 2)
        tile = body.crop(box)
        if name == 'stand':
            tile = [stand, happy, blink, blink, smug, smile][index].crop(box)
        elif name == 'hands':
            tile = [body, hand_open, hand_blink, hand_blink, body, hand_smug][index].crop(box)
        elif name == 'think' and opened:
            # The talking cel is offset by (+14,-8), including the fingers.
            tile = think_open.crop((left+14, top-8, left+w+14, top+h-8))
        if eyes and not (name == 'stand' or (name == 'hands' and index in (2, 3, 5))):
            donor = blink if eyes == 1 else smug
            tile.paste(registered(donor, (450, 496), (x, y)), mask=visor)
        # Keep the wide greeting smile and the original talking cels.
        native_open = name in ('wave1', 'wave2', 'think') or (
            name in ('stand', 'hands') and eyes != 1)
        if (opened and not native_open) or (not opened and name in ('wave1', 'wave2', 'fold')):
            donor = happy if opened else stand
            tile.paste(registered(donor, (457, 527), (mx, my)), mask=mouth)
        sheet.paste(tile, (body.width + 16, h * index))
    write(name, sheet)


if (SRC / 'взятие').is_dir():
    pack('carry', 'держать', 416, 434, 42, -18, 423, 459)

for key, data in poses.items():
    pack(key, *data)
write('afk', read('afk', SRC / 'позы простоя'))

# Static thumbnails for surfaces without a WebGL context.
shutil.copyfile(ART / 'stand.png', OUT.parent / 'capri-cutout.png')
for name, art in [('calm', stand), ('smug', smug), ('grin', happy), ('laugh', smile)]:
    write('face-' + name, art.crop((292, 336, 612, 656)))
write('face-think', read('hmm').crop((190, 331, 510, 651)))
