#!/usr/bin/env python3
"""Builds the overviews of the rendered screens and one sheet per screen with the mockup beside the render.

    python3 tools/design/compare-mockups.py docs/design/rendered
"""
import glob
import os
import sys

from PIL import Image, ImageDraw, ImageFont

OUT = sys.argv[1] if len(sys.argv) > 1 else 'docs/design/rendered'
MOCKUPS = 'docs/design/mockups/day'
HEIGHT = 1000


def font(size):
    for path in ('/usr/share/fonts/opentype/inter/Inter-SemiBold.otf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'):
        if os.path.exists(path):
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def fit(image, height):
    return image.resize((round(image.width * height / image.height), height), Image.LANCZOS)


def overview(theme):
    files = sorted(glob.glob(f'{OUT}/{theme}/[0-9]*.png'))
    if not files:
        return
    tiles = [fit(Image.open(f).convert('RGB'), 540) for f in files]
    cols, gap = 8, 12
    rows = (len(tiles) + cols - 1) // cols
    w, h = tiles[0].size
    background = (238, 240, 245) if theme == 'day' else (11, 11, 16)
    sheet = Image.new('RGB', (cols * w + (cols + 1) * gap, rows * h + (rows + 1) * gap), background)
    for i, tile in enumerate(tiles):
        r, c = divmod(i, cols)
        sheet.paste(tile, (gap + c * (w + gap), gap + r * (h + gap)))
    sheet.save(f'{OUT}/{theme}-overview.png')


def comparisons():
    os.makedirs(f'{OUT}/compare', exist_ok=True)
    label = font(30)
    for mock_path in sorted(glob.glob(f'{MOCKUPS}/[0-9]*.png')):
        name = os.path.basename(mock_path)
        panels = [('Mockup', mock_path), ('Day', f'{OUT}/day/{name}'), ('Night', f'{OUT}/night/{name}')]
        images = [(title, fit(Image.open(p).convert('RGB'), HEIGHT)) for title, p in panels if os.path.exists(p)]
        gap, top = 40, 70
        width = sum(i.width for _, i in images) + gap * (len(images) + 1)
        sheet = Image.new('RGB', (width, HEIGHT + top + gap), (250, 250, 252))
        draw = ImageDraw.Draw(sheet)
        x = gap
        for title, image in images:
            draw.text((x, 20), title, fill=(20, 22, 34), font=label)
            sheet.paste(image, (x, top))
            x += image.width + gap
        sheet.save(f'{OUT}/compare/{name}')


overview('day')
overview('night')
comparisons()
