import json
import unittest
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent

def read(p):
    return json.loads(p.read_text())

class Platform(unittest.TestCase):
    def test_registered_models_and_parts(self):
        self.assertTrue((ROOT/'operators.json').exists(), '缺少角色注册表')
        ops = read(ROOT/'operators.json')
        for key, expected in [('kalts2',1),('fang',2),('ansel',3)]:
            base = ROOT/ops[key]['root']; meta = read(base/'source/meta.json'); parts = read(base/'parts/index.json')
            self.assertEqual(len(meta['skin']), expected)
            for skin, views in meta['skin'].items():
                self.assertEqual(set(views), {'正面','背面','基建'})
                for view in views.values():
                    p = Path(view['file']); variant = p.parent.name if skin=='默认' else p.parent.as_posix()
                    self.assertTrue((base/'source'/p.with_suffix('.skel')).is_file())
                    records = parts[variant]; self.assertTrue(records)
                    self.assertEqual(len({r['file'] for r in records}), len(records))
                    sheets = {}
                    for r in records:
                        if r['sheet'] not in sheets:
                            with Image.open(base/r['sheet']) as sheet: sheets[r['sheet']]=sheet.copy()
                        with Image.open(base/r['file']) as im:
                            self.assertEqual(tuple(r['orig']),im.size)
                            dx,dy=r['offset']; w,h=r['size']; x,y=r['xy']; top=im.height-dy-h
                            crop=im.crop((dx,top,dx+w,top+h)).rotate(r.get('rotation',90 if r['rotated'] else 0),expand=True)
                            self.assertEqual(crop.tobytes(),sheets[r['sheet']].crop((x,y,x+crop.width,y+crop.height)).tobytes(),r['file'])
                if key!='kalts2':
                    folder=Path(views['正面']['file']).parts[0]
                    libfile=base/'wardrobe'/folder/'wardrobe.json'; lib=read(libfile)
                    self.assertGreaterEqual(len(lib['presets']),2)
                    self.assertEqual(len(lib['regions']), len(parts['front' if skin=='默认' else folder+'/front']))
                    for r in lib['regions']:
                        for f in r['images'].values():
                            if f: self.assertTrue((libfile.parent/f).is_file(),f)

if __name__=='__main__': unittest.main()
