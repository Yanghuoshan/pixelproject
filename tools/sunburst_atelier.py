"""Register and publish the Sunburst paper-doll sample; offline except for `generate`."""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
from urllib.parse import quote

import numpy as np
from PIL import Image, ImageDraw

import uu_images

ROOT = Path(__file__).resolve().parents[1]
STUDIO = ROOT / 'sunburst-atelier'
RAW = [ROOT / 'rawimg' / f'ChatGPT 图像 2026年12月23日 21_14_{n}.webp' for n in ('56', '59')]
MODEL = 'gpt-image-2.6-sunburst'
N = 256
ORDER = ['base', 'field', 'flight', 'ribbon', 'clip']
SLOTS = {
    'outer': {'label': '外套', 'options': {
        'none': {'label': '只穿内搭', 'layers': []},
        'field': {'label': '石墨重装外套', 'layers': ['field']},
        'flight': {'label': '雾蓝飞行夹克', 'layers': ['flight']}}},
    'ornament': {'label': '头饰', 'options': {
        'none': {'label': '无头饰', 'layers': []},
        'ribbon': {'label': '紫缎耳结', 'layers': ['ribbon']},
        'clip': {'label': '青瓷发扣', 'layers': ['clip']}}},
}
DEFAULT = {'outer': 'field', 'ornament': 'ribbon'}


def master_path(folder, stem):
    files = [folder / (stem + ext) for ext in ('.png', '.webp', '.jpeg', '.jpg') if (folder / (stem + ext)).is_file()]
    if not files:
        raise FileNotFoundError(f'缺少 {folder}/{stem} 的母稿')
    if len(files) != 1:
        raise ValueError(f'{stem} 有多个不同格式的母稿，请先选定一张')
    return files[0]


def keyed(im):
    a = np.array(im.convert('RGBA'))
    r, g, b = a[:, :, :3].astype('int16').transpose(2, 0, 1)
    green = (g > 105) & (g - r > 48) & (g - b > 48) & ((g - r) + (g - b) > 150)
    a[green | (a[:, :, 3] < 8)] = 0
    return Image.fromarray(a)


def normalize_base(im):
    bounds = im.getchannel('A').point(lambda v: 255 if v >= 128 else 0).getbbox()
    if not bounds:
        raise ValueError('底模没有可见像素')
    cut = im.crop(bounds)
    width = round(cut.width * 230 / cut.height)
    if not 1 <= width <= N - 4:
        raise ValueError('底模明显不符合单人正面全身的比例')
    sprite = Image.new('RGBA', (N, N))
    sprite.paste(cut.resize((width, 230), Image.Resampling.BOX), ((N - width) // 2, 12))
    return sprite


def make_guides(studio):
    with Image.open(master_path(studio / 'masters', 'base')) as im:
        sprite = normalize_base(keyed(im))
    folder = studio / 'guides'
    folder.mkdir(exist_ok=True)
    for name, box, scale in [('outer', (64, 23, 192, 183), 6), ('ornament', (86, 4, 170, 76), 9)]:
        cut = sprite.crop(box)
        cut = cut.resize((cut.width * scale, cut.height * scale), Image.Resampling.NEAREST)
        board = Image.new('RGB', (1536, 1024), (0, 255, 0))
        for cell in (0, 1):
            board.paste(cut, (cell * 768 + (768 - cut.width) // 2, (1024 - cut.height) // 2), cut)
        dest = folder / (name + '.png')
        temp = dest.with_suffix('.partial')
        board.save(temp, 'PNG', optimize=True)
        temp.replace(dest)


def warp_strips(im, rows):
    if len(rows) < 2 or any(len(row) != 4 for row in rows):
        raise ValueError('每一行应包含源 y、目标 y、对应的两组 x 地标')
    sy, dy = (np.array([row[k] for row in rows], dtype=float) for k in (0, 1))
    sx, dx = (np.array([row[k] for row in rows], dtype=float) for k in (2, 3))
    if (sx.shape != dx.shape or sx.ndim != 2 or sx.shape[1] < 2 or np.any(np.diff(sy) <= 0) or np.any(np.diff(dy) <= 0)
            or np.any(np.diff(sx, axis=1) <= 0) or np.any(np.diff(dx, axis=1) <= 0)):
        raise ValueError('配准地标必须等长，且横、纵坐标必须严格递增')
    # Integrate the inverse warp over each destination pixel, not a point sample.
    scale = 4
    x = (np.arange(N * scale) + .5) / scale
    src = np.asarray(im.convert('RGBA'))
    out = np.zeros((N * scale, N * scale, 4), dtype=np.uint8)
    for j, y in enumerate(x):
        if y < dy[0] or y >= dy[-1]:
            continue
        i = min(len(dy) - 2, int(np.searchsorted(dy, y, side='right') - 1))
        t = (y - dy[i]) / (dy[i + 1] - dy[i])
        left = sx[i] * (1 - t) + sx[i + 1] * t
        right = dx[i] * (1 - t) + dx[i + 1] * t
        xx = np.floor(np.interp(x, right, left)).astype(int)
        yy = int(np.floor(sy[i] * (1 - t) + sy[i + 1] * t))
        valid = (x >= right[0]) & (x < right[-1]) & (xx >= 0) & (xx < im.width)
        if 0 <= yy < im.height:
            out[j, valid] = src[yy, xx[valid]]
    return Image.fromarray(out).resize((N, N), Image.Resampling.BOX)


def nearest_palette(rgb, palette):
    unique, inverse = np.unique(rgb.reshape(-1, 3), axis=0, return_inverse=True)
    def lab(arr):
        v = arr.astype(np.float64) / 255
        v = np.where(v <= .04045, v / 12.92, ((v + .055) / 1.055) ** 2.4)
        lms = v @ np.array([[.41222147,.21190350,.08830246],[.53633254,.68069955,.28171884],[.05144599,.10739696,.62997870]])
        return np.cbrt(lms) @ np.array([[.21045426,1.97799850,.02590404],[.79361779,-2.42859221,.78277177],[-.00407205,.45059371,-.80867577]])
    p = lab(palette)
    labels = np.argmin(((lab(unique)[:, None, :] - p[None, :, :]) ** 2).sum(axis=2), axis=1)
    return palette[labels[inverse]].reshape(rgb.shape)


def shared_pixels(items, limit=64, fixed=None):
    arrays = {k: np.asarray(v.convert('RGBA')) for k, v in items.items()}
    swatches = []
    for name, a in arrays.items():
        sample = a[:, :, :3][a[:, :, 3] >= 128]
        if len(sample) == 0:
            raise ValueError(f'{name} 没有可见像素')
        vivid = sample[(np.ptp(sample, axis=1) > 60)]
        swatches.extend([sample, vivid, vivid])
    if fixed is None:
        samples = np.concatenate(swatches)
        image = Image.fromarray(samples.reshape(-1, 1, 3))
        q = image.quantize(colors=limit, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
        colors = q.getpalette()[:3 * (max(q.getextrema()) + 1)]
        palette = np.unique(np.array(colors, dtype=np.uint8).reshape(-1, 3), axis=0)
    else:
        if not fixed or len(fixed) > limit or any(len(c) != 3 or any(not isinstance(v, int) or not 0 <= v <= 255 for v in c) for c in fixed):
            raise ValueError('共享色板格式错误')
        palette = np.asarray(fixed, dtype=np.uint8)
    result = {}
    for name, a in arrays.items():
        rgb = nearest_palette(a[:, :, :3], palette)
        alpha = (a[:, :, 3] >= 128).astype('uint8') * 255
        rgb[alpha == 0] = 0
        result[name] = Image.fromarray(np.dstack((rgb, alpha)))
    return result, palette.tolist()


def generate(studio, job, dry_run):
    refs = RAW if job == 'base' else [studio/'guides'/f'{job}.png', *RAW]
    folder = studio / 'masters'
    try:
        existing = master_path(folder, job)
    except FileNotFoundError:
        pass
    else:
        if not dry_run:
            raise FileExistsError(f'已有付费母稿 {existing}，不会重复请求')
    if dry_run:
        endpoint, _ = uu_images.prepare((studio/'prompts'/f'{job}.txt').read_text(), refs, model=MODEL,
                                        size='1024x1024' if job == 'base' else '1536x1024')
        print(f'{endpoint}  {MODEL}  {job}  {len(refs)} 张输入；未发请求')
    else:
        uu_images.run(studio/'prompts'/f'{job}.txt', refs, folder/f'{job}.png', model=MODEL,
                      size='1024x1024' if job == 'base' else '1536x1024')


def registered(studio, spec):
    masters = {}
    for name, size in spec['reference_sizes'].items():
        path = master_path(studio / 'masters', name)
        if hashlib.sha256(path.read_bytes()).hexdigest() != spec['master_sha256'][name]:
            raise ValueError(f'{path.name} 不是本组地标对应的母稿，请重新核准 registration.json')
        with Image.open(path) as im:
            if list(im.size) != size:
                raise ValueError(f'{path.name} 与用于标记地标的尺寸不同')
            masters[name] = keyed(im)
    base = normalize_base(masters['base'])
    pen = ImageDraw.Draw(base)
    for x, y, color in spec.get('optical_pixels', []):
        if not (0 <= x < N and 0 <= y < N and base.getpixel((x, y))[3] >= 128):
            raise ValueError(f'光学校正落在底模外：{x}, {y}')
        pen.point((x, y), fill=color)
    layers = {'base': base}
    for name, cfg in spec['parts'].items():
        source = masters[cfg['master']]
        if 'rows' in cfg:
            cell = source.crop(cfg['cell'])
            pen = ImageDraw.Draw(cell)
            for polygon in cfg.get('erase_source', []):
                pen.polygon([tuple(pt) for pt in polygon], fill=(0, 0, 0, 0))
            part = warp_strips(cell, cfg['rows'])
        else:
            part = Image.new('RGBA', (N, N))
            for piece in cfg['pieces']:
                x, y, x1, y1 = piece['rect']
                item = source.crop(piece['crop']).resize((x1-x, y1-y), Image.Resampling.BOX)
                part.alpha_composite(item, (x, y))
        layers[name] = part
    return layers


def compose(parts, outer, ornament):
    selected = {k for slot, option in [('outer', outer), ('ornament', ornament)] for k in SLOTS[slot]['options'][option]['layers']}
    sequence = [k for k in ORDER if k == 'base' or k in selected]
    result = Image.new('RGBA', (N, N))
    for key in sequence:
        result = Image.alpha_composite(result, parts[key])
    return result, sequence


def proof_images(parts, folder):
    folder.mkdir(exist_ok=True)
    colors = [(224, 226, 233), (50, 54, 68), (186, 201, 203)]
    variants = [compose(parts, *choice)[0] for choice in [('none','none'), ('field','ribbon'), ('flight','clip')]]
    checks = Image.new('RGB', (3 * 360, 184 + 264 + 116), (78, 81, 96))
    for i, (im, color) in enumerate(zip(variants, colors)):
        checks.paste(color, (i*360 + 1, 0, (i+1)*360 - 1, checks.height))
        for box, zoom, top in [((100,11,156,56),4,0), ((69,53,187,140),3,184), ((99,212,157,241+1),3,184+264+10)]:
            cropped = im.crop(box)
            cropped = cropped.resize((cropped.width*zoom,cropped.height*zoom), Image.Resampling.NEAREST)
            checks.paste(cropped, (i*360 + (360-cropped.width)//2, top), cropped)
    checks.save(folder/'details.png', optimize=True)
    panel = Image.new('RGB', (3*300, 490))
    for i, (im, color) in enumerate(zip(variants, colors)):
        panel.paste(color, (i*300,0,(i+1)*300,490))
        cut = im.crop((55,5,201,250)).resize((292,490), Image.Resampling.NEAREST)
        panel.paste(cut, (300*i+4,0), cut)
    panel.save(folder/'looks.png', optimize=True)


def write_json(path, obj):
    path.write_text(json.dumps(obj, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def build(studio):
    spec = json.loads((studio/'registration.json').read_text(encoding='utf-8'))
    if spec['canvas'] != [N,N] or spec['anchor'] != [128,241]:
        raise ValueError('本模板使用 256 × 256 和固定脚底锚点')
    template = (ROOT/'tools'/'sunburst_view.html').read_text(encoding='utf-8')
    if template.count('__ATELIER_DATA__') != 1:
        raise ValueError('预览模板必须有一个资源占位符')
    palette_path = studio/'palette.json'
    if not palette_path.is_file():
        raise FileNotFoundError(f'缺少定稿色板 {palette_path}，未导出素材')
    fixed = json.loads(palette_path.read_text(encoding='utf-8'))
    if not isinstance(fixed, list) or not fixed:
        raise ValueError(f'定稿色板不能为空：{palette_path}')
    parts, palette = shared_pixels(registered(studio, spec), 64, fixed)
    if set(parts) != set(ORDER):
        raise ValueError('配准部件与图层顺序不一致')
    base = np.asarray(parts['base'])
    if not np.any(base[241,:,3]) or np.any(base[242:,:,3]):
        raise ValueError('底模未踩在脚底基线上')
    outers, ornaments = SLOTS['outer']['options'], SLOTS['ornament']['options']
    atlas = Image.new('RGBA', (N * len(ornaments), N * len(outers)))
    states, unique = {}, set()
    for row, outer in enumerate(outers):
        for col, ornament in enumerate(ornaments):
            im, used = compose(parts, outer, ornament)
            a = np.asarray(im)
            for x, y, x1, y1 in [(118,37,138,54), (0,141,N,N), (74,120,84,128), (173,120,181,128)]:
                if not np.array_equal(a[y:y1,x:x1],base[y:y1,x:x1]):
                    raise ValueError(f'{outer}/{ornament} 侵入受保护区域 {(x,y,x1,y1)}')
            unique.add(im.tobytes())
            atlas.paste(im, (col*N,row*N))
            states[outer+'/'+ornament] = {'layers': used, 'rect': [col*N,row*N,N,N]}
    if len(unique) != len(states):
        raise ValueError('存在视觉上完全相同的换装组合')
    folder = studio/'parts'
    folder.mkdir(exist_ok=True)
    images, files = {}, {}
    for name in ORDER:
        path = folder/f'{name}.png'
        parts[name].save(path, optimize=True)
        files[name] = path.relative_to(studio).as_posix()
        images[name] = 'data:image/png;base64,' + base64.b64encode(path.read_bytes()).decode('ascii')
    atlas.save(studio/'sprites.png', optimize=True)
    proof_images(parts, studio/'checks')
    data = {'canvas': spec['canvas'], 'anchor': spec['anchor'], 'model': MODEL, 'default': DEFAULT,
            'slots': SLOTS, 'order': ORDER, 'parts': files, 'combinations': states, 'anchors': spec['anchors'],
            'palette': 'palette.json', 'atlas': 'sprites.png', 'sampling': 'nearest', 'alpha': 'binary',
            'references': [Path(os.path.relpath(p, studio.resolve())).as_posix() for p in RAW], 'registration': 'registration.json'}
    write_json(studio/'parts.json', data)
    html = template.replace('__ATELIER_DATA__', json.dumps(dict(data, images=images), ensure_ascii=False).replace('<', '\\u003c'))
    (studio/'index.html').write_text(html,encoding='utf-8')
    if not (studio/'workflow.html').exists():
        example = quote(Path(os.path.relpath(STUDIO/'workflow.html', studio.resolve())).as_posix())
        (studio/'workflow.html').write_text('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>批次制作说明</title>'
            '<h1>批次制作资料</h1><p><a href="index.html">返回换装台</a> · <a href="registration.json">本批地标</a> · '
            '<a href="parts.json">部件清单</a></p><p><a href="' + example + '">查看完整的角色样板工作流</a></p></html>', encoding='utf-8')
    print(f'{studio}: {len(parts)} 张透明图层，{len(states)} 种组合，{len(palette)} 色，离线构建完成')


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--studio', type=Path, default=STUDIO, help='本批次的独立输入与输出目录')
    sub = p.add_subparsers(dest='op', required=True)
    sub.add_parser('build', help='用现有母稿和登记的地标离线重建样板')
    sub.add_parser('guides', help='从选定底模生成两张配准板，不联网')
    gen = sub.add_parser('generate', help='经 uu_images 提交指定的一张母稿')
    gen.add_argument('job', choices=['base', 'outer', 'ornament'])
    gen.add_argument('--dry-run', action='store_true')
    args = p.parse_args()
    studio = args.studio.resolve()
    try:
        if args.op == 'guides':
            make_guides(studio)
        elif args.op == 'generate':
            generate(studio, args.job, args.dry_run)
        elif args.op == 'build':
            build(studio)
    except (OSError, ValueError, EOFError) as exc:
        p.exit(1, f'{exc}\n')


if __name__ == '__main__':
    main()
