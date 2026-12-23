import json
import unittest
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile

from PIL import Image, ImageChops

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'wardrobe'


class PortraitPartsTest(unittest.TestCase):
    def setUp(self):
        manifest = OUT / 'parts.json'
        self.assertTrue(manifest.is_file(), '缺少部件清单，尚未导出拆件')
        self.data = json.loads(manifest.read_text())
        self.source = Image.open(ROOT / 'Unknown-2.256x384.png').convert('RGBA')

    def compose(self, preset):
        result = Image.new('RGBA', self.source.size)
        for layer in self.data['layers']:
            if layer['slot'] in self.data['presets'][preset]:
                result.alpha_composite(Image.open(OUT / layer['file']).convert('RGBA'))
        return result

    def test_original_recomposes_exactly(self):
        self.assertEqual(self.source.tobytes(), self.compose('original').tobytes())

    def test_unique_ownership_and_repairs(self):
        occupied = Image.new('L', self.source.size)
        for layer in self.data['layers']:
            combined = Image.open(OUT / layer['file']).convert('RGBA')
            self.assertEqual(combined.size, (256, 384))
            self.assertIsNotNone(combined.getbbox(), layer['id'])
            if layer['slot'] not in self.data['presets']['original']:
                continue
            visible = Image.open(OUT / layer['visible']).convert('RGBA')
            repair = Image.open(OUT / layer['repair']).convert('RGBA')
            a = visible.getchannel('A')
            self.assertIsNone(ImageChops.multiply(occupied, a).getbbox(), layer['id'])
            self.assertIsNone(ImageChops.multiply(repair.getchannel('A'), a).getbbox(), layer['id'])
            self.assertEqual(Image.alpha_composite(repair, visible).tobytes(), combined.tobytes())
            occupied = ImageChops.lighter(occupied, a)
        self.assertEqual(occupied.tobytes(), self.source.getchannel('A').tobytes())

    def test_light_outfit(self):
        light = self.compose('light')
        self.assertEqual(light.tobytes(), Image.open(OUT / 'light.png').convert('RGBA').tobytes())
        for p in [(84, 110), (126, 128), (68, 192), (97, 288), (145, 291), (101, 351), (144, 351)]:
            self.assertEqual(light.getpixel(p)[3], 255, p)
        for p in [(55, 175), (185, 168)]:
            self.assertEqual(light.getpixel(p)[3], 0, p)
        self.assertNotEqual(light.getpixel((97, 288)), self.source.getpixel((97, 288)))

    def test_shoulder_fit(self):
        def span(name, y):
            with Image.open(OUT / 'parts' / (name + '.png')) as layer:
                x0, _, x1, _ = layer.crop((0, y, 256, y+1)).getbbox()
                return x0, x1-1

        for y in (100, 105, 110, 115):
            left, right = span('shirt', y)
            self.assertLessEqual(right-left+1, 80, y)
            self.assertLessEqual(abs((left+right)/2 - 119), 2, y)
            self.assertLess(left, span('arm_l', y)[0], y)
            self.assertGreater(right, span('arm_r', y)[1], y)
            self.assertLess(span('base', y)[1]-span('base', y)[0], 67, y)
        for y in range(100, 120):
            self.assertGreaterEqual(span('arm_l', y)[1], span('base', y)[0])
            self.assertLessEqual(span('arm_r', y)[0], span('base', y)[1])

    def test_leg_profiles_and_contact(self):
        legs = [Image.open(OUT / 'parts' / f'leg_{s}.png').convert('RGBA') for s in 'lr']
        for y in range(244,345):
            widths = []
            for leg in legs:
                row = leg.crop((0,y,256,y+1))
                left, _, end, _ = row.getbbox()
                widths.append(end - left)
                self.assertTrue(all(row.getpixel((x,0))[3] for x in range(left,end)), y)
                for edge in (left,end-1):
                    self.assertLess(row.getpixel((edge,0))[0], 140, (y,edge))
            self.assertLessEqual(abs(widths[0]-widths[1]), 3, y)
            if 319 <= y <= 339:
                self.assertGreaterEqual(min(widths), 12, y)
        for leg, center in zip(legs,(103,146)):
            a, _, b, _ = leg.crop((0,336,256,337)).getbbox()
            self.assertLessEqual(abs((a+b-1)/2-center), 1)
            self.assertGreaterEqual(leg.crop((0,356,256,378)).getbbox()[2]-leg.crop((0,356,256,378)).getbbox()[0],27)

    def test_wrists_blend_into_palms(self):
        light = self.compose('light')
        for y in range(193,204):
            for x in (67,166):
                r,_,_,a = light.getpixel((x,y))
                self.assertTrue(a == 255 and r > 150, (x,y,r,a))
        for x in (132,137,141):
            self.assertGreater(light.getpixel((x,214))[0], 145, x)

    def test_no_coat_zipper_or_boot_lace_on_uncovered_parts(self):
        light = self.compose('light')
        for p in [(130,144), (130,160), (129,180), (129,200)]:
            r,g,b,_ = light.getpixel(p)
            self.assertTrue(60 < g < 170 and g > b + 8, (p, light.getpixel(p)))
        for layer in ('leg_l', 'leg_r'):
            knee = Image.open(OUT / 'visible' / (layer + '.png'))
            for y in range(235,243):
                for x in range(85,151):
                    r,g,b,a = knee.getpixel((x,y))
                    if a: self.assertGreater(r, 170, (layer,x,y))

    def test_offline_viewer_matches_delivered_layers(self):
        import base64
        import re
        path = OUT / 'index.html'
        self.assertTrue(path.exists(), '缺少离线试搭入口')
        data = json.loads(re.search(r'<script id="assets" type="application/json">(.*?)</script>', path.read_text(), re.S)[1])
        self.assertEqual(data['presets'], self.data['presets'])
        self.assertIn('hair', data['requires'].get('bows', []), '关闭发型时不可留下悬空发结')
        for layer in self.data['layers']:
            self.assertEqual(base64.b64decode(data['images'][layer['id']]), (OUT / layer['file']).read_bytes())

    def test_editable_project_matches_manifest(self):
        with ZipFile(OUT / 'portrait.ora') as z:
            stack = ET.fromstring(z.read('stack.xml')).find('stack')
            self.assertEqual(len(stack), len(self.data['layers']))
            result = Image.new('RGBA', self.source.size)
            for node in reversed(list(stack)):
                if node.get('visibility', 'visible') == 'visible':
                    with z.open(node.attrib['src']) as f:
                        result.alpha_composite(Image.open(f).convert('RGBA'))
            self.assertEqual(self.source.tobytes(), result.tobytes())


if __name__ == '__main__':
    unittest.main()
