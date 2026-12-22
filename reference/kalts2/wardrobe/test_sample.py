import json
import unittest
from pathlib import Path
from PIL import Image, ImageChops

HERE = Path(__file__).resolve().parent


class Sample(unittest.TestCase):
    def test_artwork(self):
        self.assertTrue((HERE/'wardrobe.json').is_file(), '缺少可换装衣橱')
        manifest = json.loads((HERE/'wardrobe.json').read_text())
        self.assertEqual(set(manifest['options']), {'hair','face','top','bottom','gear'})
        self.assertEqual(set(manifest['presets']), {'base','clinic','field'})
        for p in manifest['presets'].values():
            self.assertEqual(set(p), set(manifest['options']))
            for key, value in p.items(): self.assertIn(value, manifest['options'][key])
        regions = {r['name']:r for r in manifest['regions']}
        self.assertFalse(any('Machine' in name or 'Back_Mac' in name for name in regions))
        for name in ('F_Chest','F_Waist_skirt','F_L_Arm','F_R_Leg'):
            r = regions['A/'+name]
            self.assertIsNotNone(r['images']['base'])
            self.assertIsNotNone(r['images']['field'])
            with Image.open(HERE/r['images']['base']) as a, Image.open(HERE/r['images']['field']) as b:
                self.assertEqual(a.size, b.size)
                self.assertNotEqual(a.tobytes(), b.tobytes())
        r = regions['A/F_Skirt_Back']; self.assertIsNone(r['images']['base'])
        with Image.open(HERE/r['images']['field']) as short, Image.open(HERE/r['images']['clinic']) as long:
            self.assertLess(short.getbbox()[3], long.getbbox()[3])


if __name__ == '__main__': unittest.main()
