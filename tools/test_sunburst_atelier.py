import importlib.util
import tempfile
import unittest
from pathlib import Path

from PIL import Image, ImageDraw


SPEC = importlib.util.find_spec('sunburst_atelier')
if SPEC:
    import sunburst_atelier as atelier


class PixelAtelierTests(unittest.TestCase):
    def setUp(self):
        self.assertIsNotNone(SPEC, '缺少独立的底模与部件配准工具')

    def test_keys_background_and_openings_but_not_cyan_or_dark_olive(self):
        im = Image.new('RGB', (40, 36), (4, 243, 3))
        d = ImageDraw.Draw(im)
        d.rectangle((3, 3, 36, 32), fill=(95, 99, 73))
        d.rectangle((10, 10, 19, 19), fill=(10, 245, 9))
        d.rectangle((24, 7, 30, 13), fill=(24, 210, 219))
        part = atelier.keyed(im)
        self.assertEqual(part.getpixel((0, 0)), (0, 0, 0, 0))
        self.assertEqual(part.getpixel((14, 15)), (0, 0, 0, 0))
        self.assertEqual(part.getpixel((26, 10)), (24, 210, 219, 255))
        self.assertEqual(part.getpixel((5, 5)), (95, 99, 73, 255))

    def test_normalization_locks_soles_and_rejects_empty_art(self):
        im = Image.new('RGBA', (80, 120))
        ImageDraw.Draw(im).rectangle((20, 10, 59, 109), fill=(40, 34, 64, 255))
        base = atelier.normalize_base(im)
        self.assertEqual(base.size, (256, 256))
        self.assertEqual(base.getbbox(), (82, 12, 174, 242))
        with self.assertRaises(ValueError):
            atelier.normalize_base(Image.new('RGBA', (80, 120)))

    def test_warp_aligns_landmarks_and_keeps_open_center(self):
        im = Image.new('RGBA', (80, 50))
        d = ImageDraw.Draw(im)
        d.rectangle((5, 5, 16, 44), fill=(199, 70, 55, 255))
        d.rectangle((60, 5, 73, 44), fill=(54, 160, 170, 255))
        rows = [[5, 75, [5, 16, 60, 73], [80, 91, 148, 161]],
                [44, 119, [5, 16, 60, 73], [68, 79, 160, 173]]]
        warped = atelier.warp_strips(im, rows)
        self.assertGreater(warped.getpixel((81, 88))[3], 200)
        self.assertGreater(warped.getpixel((163, 105))[3], 200)
        self.assertIsNone(warped.crop((105, 75, 143, 118)).getbbox())
        self.assertIsNone(warped.crop((0, 0, 256, 72)).getbbox())
        with self.assertRaises(ValueError):
            atelier.warp_strips(im, rows[::-1])

    def test_palette_is_shared_and_edges_have_only_binary_alpha(self):
        items = {}
        for name, shift in [('base', 0), ('coat', 60)]:
            im = Image.new('RGBA', (256, 256))
            d = ImageDraw.Draw(im)
            for x in range(32, 192):
                d.line((x, 25, x, 72), fill=(x, shift + x // 2, 125, 255))
            im.putpixel((31, 23), (12, 99, 211, 70))
            items[name] = im
        parts, palette = atelier.shared_pixels(items, 24)
        colors = {tuple(c) for c in palette}
        self.assertLessEqual(len(colors), 24)
        for im in parts.values():
            self.assertEqual(im.getpixel((31, 23)), (0, 0, 0, 0))
            self.assertTrue(all((a == 0 and (r,g,b) == (0,0,0)) or (a == 255 and (r,g,b) in colors) for _, (r,g,b,a) in im.getcolors(256)))

    def test_two_readable_lavender_eyes_survive_shared_palette(self):
        root = Path(__file__).resolve().parents[1] / 'sunburst-atelier'
        im = Image.open(root / 'parts' / 'base.png').convert('RGB')
        for x in (119, 131):
            eye = im.crop((x, 41, x + 6, 44))
            colors = [(r, g, b) for _, (r, g, b) in eye.getcolors()]
            self.assertTrue(any(b > 180 and b - r > 45 and b - g > 45 for r,g,b in colors), '虹膜被灰色/皮肤色吞掉')
            self.assertTrue(any(min(r,g,b) >= 215 and b >= r for r,g,b in colors), '眼睛缺少高光')

    def test_delivered_layers_round_trip_all_nine_looks_and_protected_zones(self):
        root = Path(__file__).resolve().parents[1] / 'sunburst-atelier'
        self.assertTrue((root / 'parts.json').is_file(), '尚未导出样板清单')
        import json
        from itertools import product
        import numpy as np
        manifest = json.loads((root / 'parts.json').read_text())
        atlas = Image.open(root / 'sprites.png').convert('RGBA')
        self.assertEqual(atlas.size, (3 * 256, 3 * 256))
        parts = {k: Image.open(root / p).convert('RGBA') for k, p in manifest['parts'].items()}
        base = np.array(parts['base'])
        original = (root / 'index.html').read_text()
        self.assertNotIn('__ATELIER_DATA__', original)
        import base64
        for k, path in manifest['parts'].items():
            self.assertIn(base64.b64encode((root / path).read_bytes()).decode(), original)
            self.assertEqual(parts[k].size, (256, 256))
            self.assertLessEqual({v for _, v in parts[k].getchannel('A').getcolors()}, {0, 255})
        combinations = list(product(('none', 'field', 'flight'), ('none', 'ribbon', 'clip')))
        seen = set()
        for outer, ornament in combinations:
            expected = parts['base'].copy()
            for key in (outer, ornament):
                if key != 'none':
                    expected = Image.alpha_composite(expected, parts[key])
            state = manifest['combinations'][outer + '/' + ornament]
            x, y, w, h = state['rect']
            self.assertEqual((w, h), (256, 256))
            self.assertEqual(atlas.crop((x, y, x+w, y+h)).tobytes(), expected.tobytes())
            self.assertTrue(np.array_equal(np.asarray(expected)[37:54,118:138], base[37:54,118:138]), '换装修改了脸')
            self.assertTrue(np.array_equal(np.asarray(expected)[141:], base[141:]), '换装修改了靴底或站姿')
            seen.add(expected.tobytes())
        self.assertEqual(len(seen), 9)

    def test_duplicate_sensitive_generation_is_rejected_before_loading_credentials(self):
        from unittest.mock import patch
        with tempfile.TemporaryDirectory() as tmp:
            studio = Path(tmp)
            (studio/'masters').mkdir()
            (studio/'masters'/'base.webp').touch()
            with patch.object(atelier.uu_images, 'run', side_effect=AssertionError('不应访问生图服务')):
                with self.assertRaises(FileExistsError):
                    atelier.generate(studio, 'base', False)

    def test_new_batch_indexes_source_files_relative_to_its_own_location(self):
        import json
        import shutil
        from unittest.mock import patch
        root = Path(__file__).resolve().parents[1] / 'sunburst-atelier'
        with tempfile.TemporaryDirectory() as tmp:
            studio = Path(tmp)/'batches'/'next-character'
            studio.mkdir(parents=True)
            for name in ('palette.json', 'registration.json'):
                shutil.copyfile(root/name, studio/name)
            (studio/'masters').symlink_to(root/'masters', target_is_directory=True)
            with patch.object(atelier.uu_images, 'run', side_effect=AssertionError('构建必须离线')):
                atelier.build(studio)
            data = json.loads((studio/'parts.json').read_text())
            self.assertEqual([(studio/ref).resolve() for ref in data['references']], atelier.RAW)
            self.assertTrue((studio/'workflow.html').is_file(), '预览页链接的流程说明也要随新批次导出')
            self.assertEqual((studio/'sprites.png').read_bytes(), (root/'sprites.png').read_bytes())

    def test_build_fails_closed_if_approved_palette_is_missing(self):
        root = Path(__file__).resolve().parents[1] / 'sunburst-atelier'
        with tempfile.TemporaryDirectory() as tmp:
            studio = Path(tmp)
            (studio/'registration.json').write_bytes((root/'registration.json').read_bytes())
            (studio/'masters').symlink_to(root/'masters', target_is_directory=True)
            with self.assertRaisesRegex(FileNotFoundError, 'palette.json'):
                atelier.build(studio)
            self.assertFalse((studio/'index.html').exists())

    def test_new_outer_style_gets_new_atlas_row_instead_of_being_clipped(self):
        import copy
        import json
        from unittest.mock import patch
        import numpy as np
        root = Path(__file__).resolve().parents[1] / 'sunburst-atelier'
        styles = copy.deepcopy(atelier.SLOTS)
        styles['outer']['options']['combined'] = {'label': '新款测试', 'layers': ['combined']}
        synthetic = {k: Image.open(root/'parts'/f'{k}.png').convert('RGBA') for k in atelier.ORDER}
        synthetic['combined'] = synthetic['field'].copy()
        synthetic['combined'].putpixel((99, 80), (200, 205, 212, 255))
        with tempfile.TemporaryDirectory() as tmp:
            studio = Path(tmp)
            (studio/'registration.json').write_bytes((root/'registration.json').read_bytes())
            (studio/'palette.json').write_bytes((root/'palette.json').read_bytes())
            with patch.object(atelier, 'registered', return_value=synthetic), patch.object(atelier, 'SLOTS', styles), patch.object(atelier, 'ORDER', ['base','field','flight','combined','ribbon','clip']):
                atelier.build(studio)
            atlas = Image.open(studio/'sprites.png').convert('RGBA')
            self.assertEqual(atlas.size, (768,1024))
            rect = json.loads((studio/'parts.json').read_text())['combinations']['combined/clip']['rect']
            self.assertEqual(rect, [512,768,256,256])
            self.assertGreater(np.asarray(atlas)[768:,:,3].max(), 0)

    def test_master_resolution_does_not_guess_between_paid_outputs(self):
        with tempfile.TemporaryDirectory() as tmp:
            masters = Path(tmp)
            with self.assertRaises(FileNotFoundError):
                atelier.master_path(masters, 'base')
            (masters/'base.webp').touch()
            self.assertEqual(atelier.master_path(masters, 'base').name, 'base.webp')
            (masters/'base.png').touch()
            with self.assertRaises(ValueError):
                atelier.master_path(masters, 'base')


if __name__ == '__main__':
    unittest.main()
