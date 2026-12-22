import argparse
import json
import os
import re
from pathlib import Path

from PIL import Image, ImageColor, ImageOps

GROUPS = {
    'top': ('上装', r'(Chest|Coat|Collar|Scarf|yixiu|yiling|waitao|xiong|lvling|zonglin|ligndai|Tie)(_|$|[A-Z])'),
    'bottom': ('下装与鞋履', r'Pants|Skirt|_Foot|_Hip|_Waist|_ku$|_xie$|xiabai'),
    'accessory': ('配件', r'_Card$|_Glasses$|_Whistle$|tingzhengqi$|^F_Bell(?:_|$)'),
}

def write(root):
    meta = json.loads((root/'source/meta.json').read_text()); index = json.loads((root/'parts/index.json').read_text())
    for skin, views in meta['skin'].items():
        folder, view, _ = views['正面']['file'].split('/')
        parts = index[view if folder=='defaultskin' else folder+'/'+view]
        out = root/'wardrobe'/folder; out.mkdir(parents=True, exist_ok=True)
        groups = {}; regions = []
        for r in parts:
            name=r['name'].split('/')[-1]; group=next((k for k,(_,pat) in GROUPS.items() if re.search(pat,name,re.I)),None)
            file=root/r['file']; source=os.path.relpath(file,out); images={'fixed':source}
            if group=='accessory':
                groups[group]={'original':'佩戴','alt':'收起'};images={'original':source,'alt':None}
            elif group:
                groups[group]={'original':'原色','alt':'青灰' if group=='top' else '石墨'}
                target=out/'art'/file.name;target.parent.mkdir(exist_ok=True)
                with Image.open(file) as im:
                    color=ImageOps.colorize(im.convert('L'),black='#17282f',white='#a9d4c9' if group=='top' else '#a0acb9').convert('RGBA');color.putalpha(im.getchannel('A'));color.save(target)
                images={'original':source,'alt':os.path.relpath(target,out)}
            regions.append({**{k:r[k] for k in ('name','size','xy','orig','offset','rotated','rotation')},'page':Path(r['page']).name,'group':group,'images':images})
        order=[g for g in GROUPS if g in groups]
        lib={'options':{g:groups[g] for g in order},'titles':{g:GROUPS[g][0] for g in order},'presetNames':{'original':'原装','alternate':'青灰配色'},'presets':{k:{g:v for g in order} for k,v in [('original','original'),('alternate','alt')]},'regions':regions}
        (out/'wardrobe.json').write_text(json.dumps(lib,ensure_ascii=False,separators=(',',':')))
        print(meta['name'],skin,[(g,sum(r['group']==g for r in regions)) for g in order])

if __name__=='__main__':
    parser=argparse.ArgumentParser(description='按拆件索引生成正面原装和本地分件配色，以角色资源根为参数。');parser.add_argument('roots',nargs='+',type=Path)
    for root in parser.parse_args().roots: write(root)
