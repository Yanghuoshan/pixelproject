import json
import unittest
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent


class AssetContract(unittest.TestCase):
    def test_exported_regions(self):
        manifest = ROOT / 'parts' / 'index.json'
        self.assertTrue(manifest.is_file(), '缺少拆件索引')
        data = json.loads(manifest.read_text())
        for variant, expected in {'front': 268, 'back': 268, 'build': 152}.items():
            records = data[variant]
            self.assertEqual(len(records), expected)
            self.assertEqual(len({r['file'].casefold() for r in records}), expected)
            pages = {}
            for r in records:
                page = r['page']
                if page not in pages:
                    logical_size = (1016, 1016) if variant == 'build' else (528, 528)
                    with Image.open(ROOT / page) as source:
                        pages[page] = source.convert('RGBA').resize(logical_size, Image.Resampling.NEAREST)
                with Image.open(ROOT / r['file']) as part:
                    self.assertEqual(part.size, tuple(r['orig']))
                    x, y = r['xy']; w, h = r['size']; dx, dy = r['offset']
                    trim = part.crop((dx, part.height-dy-h, dx+w, part.height-dy))
                    if r['rotated']:
                        trim = trim.transpose(Image.Transpose.ROTATE_90)
                    src = pages[page].crop((x, y, x+trim.width, y+trim.height))
                    self.assertEqual(trim.getchannel('A').tobytes(), src.getchannel('A').tobytes(), r['name'])
                    for p, q in zip(trim.get_flattened_data(), src.get_flattened_data()):
                        if max(abs(round(c*p[3]/255)-s) for c, s in zip(p[:3], q[:3])) > 1:
                            self.fail('透明色还原不匹配：' + r['name'])

    def test_local_entry(self):
        entry = ROOT / 'index.html'
        self.assertTrue(entry.is_file(), '缺少本地预览入口')
        self.assertTrue((ROOT / 'viewer.js').is_file())


if __name__ == '__main__':
    unittest.main()
