import json
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent


def read_atlas(path):
    for block in path.read_text().strip().split('\n\n'):
        page, *lines = block.splitlines()
        regions = []
        for line in lines:
            if ':' not in line:
                regions.append({'name': line.strip()})
            elif regions:
                key, value = (x.strip() for x in line.split(':', 1))
                regions[-1][key] = value
        logical_size = tuple(map(int, next(s for s in lines if s.startswith('size:')).split(':')[1].split(',')))
        yield path.with_name(page.strip()), logical_size, regions


def pair(region, key):
    return tuple(map(int, region[key].split(',')))


def export(root=ROOT):
    index = {}
    for atlas in sorted((root / 'source').rglob('*.atlas')):
        folder = atlas.parent.relative_to(root / 'source')
        variant = folder.name if folder.parts[0] == 'defaultskin' else folder.as_posix()
        result = index[variant] = []
        for page, logical_size, regions in read_atlas(atlas):
            with Image.open(page) as packed:
                rgba = packed.convert('RGBA').resize(logical_size, Image.Resampling.NEAREST)
                straight = Image.frombytes('RGBa', rgba.size, rgba.tobytes()).convert('RGBA')
            sheet = root / 'parts' / variant / '_sheets' / page.name
            sheet.parent.mkdir(parents=True, exist_ok=True)
            straight.save(sheet)
            for region in regions:
                name = region['name']
                x, y = pair(region, 'xy'); w, h = pair(region, 'size')
                orig = pair(region, 'orig'); dx, dy = pair(region, 'offset')
                rotation = int({'true':'90', 'false':'0'}.get(region['rotate'], region['rotate']))
                if rotation not in (0, 90, 180, 270): raise ValueError(f'Unsupported rotation: {rotation}')
                rw, rh = (h, w) if rotation % 180 else (w, h)
                if not (0 <= x <= straight.width-rw and 0 <= y <= straight.height-rh and 0 <= dx <= orig[0]-w and 0 <= dy <= orig[1]-h):
                    raise ValueError(f'Invalid atlas bounds: {name}')
                pixels = straight.crop((x, y, x+rw, y+rh))
                if rotation:
                    pixels = pixels.rotate(-rotation, expand=True)
                part = Image.new('RGBA', orig)
                part.paste(pixels, (dx, orig[1]-dy-h))
                target = root / 'parts' / variant / f'{len(result)+1:03d}_{Path(name).name}.png'
                part.save(target)
                result.append(dict(name=name, file=target.relative_to(root).as_posix(), page=page.relative_to(root).as_posix(), sheet=sheet.relative_to(root).as_posix(), xy=(x,y), size=(w,h), orig=orig, offset=(dx,dy), rotated=rotation != 0, rotation=rotation))
    (root / 'parts/index.json').write_text(json.dumps(index, ensure_ascii=False, separators=(',', ':')))
    print({k: len(v) for k, v in index.items()})


if __name__ == '__main__':
    import argparse
    parser = argparse.ArgumentParser(description='拆分指定干员目录中全部皮肤和视角的 Spine 3.8 图集。')
    parser.add_argument('root', nargs='?', type=Path, default=ROOT)
    export(parser.parse_args().root.resolve())
