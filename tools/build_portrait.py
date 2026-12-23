"""Rebuild the fixed-pose layered portrait. Requires Pillow and NumPy."""
import argparse
from io import BytesIO
import json
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile, ZIP_STORED, ZIP_DEFLATED

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from portrait_masks import IDS, PARTS, SIZE, ownership
from portrait_repairs import artwork, CINK, CLOW, CMID, CHI, EDGE

ROOT = Path(__file__).resolve().parents[1]
SLOTS = {'body':'身体底板','hair':'发型','ears':'猫耳','bows':'发结','shirt':'长上衣','scarf':'领巾','chain':'项链','coat':'外套','badge':'胸牌','armor':'肩甲','patch':'创可贴','gloves':'手套','boots':'长靴','ankles':'短靴'}
ORIGINAL = [s for s in SLOTS if s != 'ankles']
LIGHT = [s for s in ORIGINAL if s not in {'coat','badge','armor','gloves','boots'}] + ['ankles']


def transparent():
    return Image.new('RGBA', SIZE)


def masked(im, mask):
    result = transparent()
    result.paste(im, (0, 0), Image.fromarray(mask))
    return result


def ankle_boot(source, side):
    left = side == 'l'
    x0, x1, top = (70,118,340) if left else (118,163,341)
    im = transparent()
    box = (x0,top,x1,SIZE[1]); im.paste(source.crop(box), box[:2]); d = ImageDraw.Draw(im)
    x = 94 if left else 136
    d.polygon([(x,top+2),(x+2,top-2),(x+16,top-2),(x+18,top+1),(x+17,top+6),(x+12,top+8),(x+2,top+6)],fill=CMID,outline=CINK)
    d.line([(x+1,top+2),(x+4,top),(x+13,top),(x+16,top+1)],fill=EDGE)
    d.line([(x+2,top+5),(x+10,top+6),(x+16,top+5)],fill=CLOW)
    d.rectangle((x+4,top+2,x+6,top+7),fill='#20383e'); d.line((x+5,top+2,x+5,top+6),fill='#25d8db'); d.point((x+1,top+3),fill=CHI)
    return im


def png_bytes(im):
    buf = BytesIO(); im.save(buf, format='PNG'); return buf.getvalue()


def export_ora(path, layers, sprites, merged):
    root = ET.Element('image', {'version':'0.0.3','name':'Unknown-2 · 模块化立绘','w':str(SIZE[0]),'h':str(SIZE[1])})
    stack = ET.SubElement(root,'stack')
    with ZipFile(path,'w') as z:
        z.writestr('mimetype','image/openraster',compress_type=ZIP_STORED)
        for layer in reversed(layers):
            name = 'data/' + layer['id'] + '.png'
            ET.SubElement(stack,'layer',{'name':f"{SLOTS[layer['slot']]} / {layer['name']}",'src':name,'visibility':'visible' if layer['slot'] in ORIGINAL else 'hidden','x':'0','y':'0','opacity':'1.0','composite-op':'svg:src-over'})
            z.writestr(name,png_bytes(sprites[layer['id']]))
        z.writestr('stack.xml',ET.tostring(root,encoding='utf-8',xml_declaration=True),compress_type=ZIP_DEFLATED)
        z.writestr('mergedimage.png',png_bytes(merged)); thumb = merged.copy(); thumb.thumbnail((256,256),Image.Resampling.NEAREST); z.writestr('Thumbnails/thumbnail.png',png_bytes(thumb))


def sheet(path, sprites):
    cols, w, h = 6, 138, 156
    board = Image.new('RGB',(cols*w,((len(PARTS)+cols-1)//cols)*h),'#20212b'); d = ImageDraw.Draw(board)
    font = ImageFont.load_default()
    for i,(key,_,slot) in enumerate(PARTS):
        x,y=(i%cols)*w,(i//cols)*h; d.rectangle((x+3,y+3,x+w-4,y+h-4),fill='#373946'); d.text((x+8,y+8),f'{i+1:02d} / {slot}',font=font,fill='#a3b7cc')
        im=sprites[key]; im=im.crop(im.getbbox()); scale=min(4,(w-16)/im.width,(h-48)/im.height); im=im.resize((max(1,round(im.width*scale)),max(1,round(im.height*scale))),Image.Resampling.NEAREST); board.paste(im,(x+(w-im.width)//2,y+24+(h-48-im.height)//2),im)
        d.text((x+8,y+h-20),key,font=font,fill='#e9e4df')
    board.save(path)


def build(source, out):
    ref = Image.open(source).convert('RGBA')
    if ref.size != SIZE or not set(ref.getchannel('A').getextrema()) <= {0,255} or ref.getchannel('A').histogram()[1:255] != [0]*254:
        raise ValueError('需要 256 × 384、二值透明的 Unknown-2 工作图')
    labels = ownership(ref); art = artwork(); sprites = {}; layers = []
    for folder in ('parts','visible','repair'):
        (out/folder).mkdir(parents=True,exist_ok=True)
    for key, title, slot in PARTS:
        idx=IDS[key]; vis=masked(ref,labels == idx)
        repair=masked(art.get(key,transparent()),labels > idx)
        im=Image.alpha_composite(repair,vis)
        if slot == 'ankles':
            im=ankle_boot(ref,key[-1]); repair=im.copy()
        sprites[key]=im
        layer={'id':key,'name':title,'slot':slot,'file':f'parts/{key}.png','visible':f'visible/{key}.png','repair':f'repair/{key}.png'}
        for field, image in [('file',im),('visible',vis),('repair',repair)]: image.save(out/layer[field])
        layers.append(layer)
    data={'version':1,'canvas':list(SIZE),'origin':[0,0],'side_convention':'左右按画面方向','order':'layers 按后到前叠加；同一 slot 联动','slots':SLOTS,'requires':{'armor':['coat'],'badge':['coat'],'bows':['hair'],'ears':['hair']},'exclusive':[['boots','ankles']],'presets':{'original':ORIGINAL,'light':LIGHT},'layers':layers}
    (out/'parts.json').write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    for name, slots in data['presets'].items():
        merged=transparent()
        for key,_,slot in PARTS:
            if slot in slots: merged.alpha_composite(sprites[key])
        merged.save(out/(name+'.png'))
        if name == 'original': export_ora(out/'portrait.ora',layers,sprites,merged)
    sheet(out/'parts-sheet.png',sprites)
    from base64 import b64encode
    images = {z['id']: b64encode((out/z['file']).read_bytes()).decode('ascii') for z in layers}
    template = Path(__file__).with_name('portrait_view.html').read_text(encoding='utf-8')
    (out/'index.html').write_text(template.replace('__ASSETS__',json.dumps(dict(data,images=images),ensure_ascii=False)),encoding='utf-8')
    return len(layers)


if __name__ == '__main__':
    parser=argparse.ArgumentParser(description=__doc__); parser.add_argument('--source',type=Path,default=ROOT/'Unknown-2.256x384.png'); parser.add_argument('--out',type=Path,default=ROOT/'wardrobe'); args=parser.parse_args(); print(f'{build(args.source,args.out)} layers → {args.out}')
