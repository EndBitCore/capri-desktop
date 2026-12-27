"""Export static pose previews from the packed Capri textures for GitHub."""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'assets/capri/poses'
DEST = ROOT / 'docs/images/character'
WIDTHS = {
    'afk': 692, 'carry': 832, 'edge': 1024, 'fold': 692,
    'hands': 692, 'nice': 672, 'relaxed': 832, 'seat': 832,
    'spin': 832, 'stand': 878, 'think': 878, 'top': 1024,
    'wave1': 692, 'wave2': 692,
}


def main():
    DEST.mkdir(parents=True, exist_ok=True)
    for name in sorted(p.stem for p in SOURCE.glob('face-*.webp')):
        with Image.open(SOURCE / (name + '.webp')) as image:
            image.convert('RGBA').save(DEST / (name + '.png'), optimize=True)
    for name, width in WIDTHS.items():
        with Image.open(SOURCE / (name + '.webp')) as image:
            body = image.convert('RGBA').crop((0, 0, width, image.height))
        if name == 'spin':
            body.save(DEST / 'spin.png', optimize=True)
            continue
        bounds = body.getbbox()
        if bounds:
            body = body.crop(bounds)
        body.thumbnail((640, 800), Image.Resampling.LANCZOS)
        body.save(DEST / (name + '.png'), optimize=True)
    names = list(WIDTHS)
    sheet = Image.new('RGB', (800, ((len(names) + 3) // 4) * 250), '#778299')
    draw = ImageDraw.Draw(sheet)
    for i, name in enumerate(names):
        x, y = (i % 4) * 200, (i // 4) * 250
        with Image.open(DEST / (name + '.png')) as image:
            image.thumbnail((180, 218), Image.Resampling.LANCZOS)
            sheet.paste(image, (x + (200 - image.width) // 2, y + 4), image)
        draw.text((x + 10, y + 230), name, fill='#10121b')
    sheet.save(DEST / 'poses-overview.png', optimize=True)


if __name__ == '__main__':
    main()
