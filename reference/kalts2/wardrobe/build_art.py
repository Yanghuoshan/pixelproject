import json
import re
from pathlib import Path
from PIL import Image, ImageChops, ImageDraw

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
OPTIONS = {'hair': {'long':'长侧辫','short':'短侧发'}, 'face': {'normal':'原表情','smile':'微笑'}, 'top': {'base':'石墨内搭','clinic':'象牙制服','field':'青灰短夹克'}, 'bottom': {'base':'训练裤','clinic':'长后摆','field':'短披摆'}, 'gear': {'none':'无器械','kit':'原配手持'}}
PRESETS = {k:dict(hair=h, face=f, top=k, bottom=k, gear=g) for k,h,f,g in [('base','short','normal','none'),('clinic','long','normal','kit'),('field','short','smile','kit')]}


def group(n):
    if re.search('Hair', n): return 'hair'
    if 'Mouth' in n: return 'face'
    if 'Wepaon' in n: return 'gear'
    if re.search('Skirt|Waist|Belt|_Leg$|_Calf|_Foot|_Tape',n): return 'bottom'
    if re.search('Chest|Belly|Collar|Coat_arm|_Arm|_Body_|Forearm',n): return 'top'
    return None


def tone(im, ramp):
    factors = (.24,.60,.16)
    gray = im.convert('RGB').convert('L', (*factors,0))
    result = Image.merge('RGB',tuple(gray.point([round(ramp[0][i]+(ramp[1][i]-ramp[0][i])*x/255) for x in range(256)]) for i in range(3))).convert('RGBA')
    result.putalpha(im.getchannel('A')); return result


def pix(p, w, h): return [(round(x*(w-1)),round(y*(h-1))) for x,y in p]


def cut(im, hem):
    mask = Image.new('L',im.size); d=ImageDraw.Draw(mask); w,h=im.size
    d.polygon(pix([(0,0),(1,0)]+list(reversed(hem)),w,h),fill=255)
    edge=Image.new('RGBA',im.size); ImageDraw.Draw(edge).line(pix(hem,w,h),fill='#393f42',width=1)
    out=Image.alpha_composite(im,edge);out.putalpha(ImageChops.multiply(im.getchannel('A'),mask));return out


def pane(im, n, field):
    w,h=im.size; alpha=im.getchannel('A'); d=ImageDraw.Draw(im)
    if n=='F_Chest':
        skin=im.copy(); d.rectangle((0,0,w,h),fill='#455459' if field else '#424746')
        d.polygon(pix([(0,.48),(.58,.46),(.8,.67),(1,.72),(1,1),(0,1)],w,h),fill='#637676' if field else '#565b57')
        d.polygon(pix([(.02,.67),(.24,.60),(.44,.69),(.42,.81),(.17,.86)],w,h),fill='#374145')
        d.line(pix([(.14,.51),(.36,.59),(.48,.57),(.66,.42)],w,h), fill='#afb9a5',width=1)
        if field:
            d.line(pix([(.34,.56),(.59,.73),(.62,.98)],w,h),fill='#212b2f',width=2)
            d.line(pix([(.70,.70),(.87,.66)],w,h),fill='#d4cc85',width=2)
        neck=int(h*.22); im.paste(skin.crop((0,0,w,neck)),(0,0)); im.putalpha(alpha)
    elif n=='F_Waist_skirt' and field:
        d.line(pix([(.20,.64),(.52,.76),(.94,.69)],w,h), fill='#cbc7a4', width=2)
        d.line(pix([(.35,.66),(.36,.87),(.56,.92),(.59,.71)],w,h),fill='#303a3b',width=2); im.putalpha(alpha)
    return im


def artwork(n,item,src,smile):
    cat=group(n)
    if cat=='gear': return None if item=='none' else src
    if cat=='hair' and item=='short' and ('Braid' in n or 'Temple_d' in n):
        return cut(src, [(0,.50),(.20,.59),(.48,.47),(.70,.61),(1,.40)])
    if cat=='face' and item=='smile' and n=='F_Mouth': return smile.resize(src.size,Image.Resampling.LANCZOS)
    if cat not in ('top','bottom') or item=='clinic': return src
    field=item=='field'
    if not field and re.search('Collar|_Tape|F_L_Skirt|Skirt_Back|Belt|Coat_arm|_Body_',n): return None
    ramp=((22,38,39),(192,211,192)) if field else ((26,29,30),(131,137,129))
    if re.search('Leg|Calf|Foot|Waist',n): ramp=((24,28,29),(171,178,154) if field else (117,123,115))
    if field and n in ('F_Skirt_Back','F_L_Tape','F_L_Skirt'): ramp=((51,53,36),(221,213,145))
    result=tone(src,ramp)
    if field and n in ('F_L_Skirt','F_Skirt_Back','F_L_Tape'):
        result=cut(result,[(0,.39),(.27,.48),(.49,.43),(.72,.54),(1,.36)])
    if field and 'Collar' in n:
        result=cut(result,[(0,.46),(.34,.75),(.69,.66),(1,.53)])
    result=pane(result,n,field)
    if n=='F_Chest':
        neck=round(src.height*.22); result.paste(src.crop((0,0,src.width,neck)),(0,0))
    return result


def build():
    original=json.loads((ROOT/'parts/index.json').read_text())['front']
    selected=[r for r in original if r['name'].startswith('A/F_') and not re.search('Back_Mac|Green_line|G_Light|Inter_Light|Skill_Crysta',r['name'])]
    smile=Image.open(ROOT/next(r['file'] for r in selected if r['name']=='A/F_Mouth_Smile')).convert('RGBA')
    result=[]
    for r in selected:
        n=r['name'][2:]; cat=group(n); images={}; source='../'+r['file']
        with Image.open(ROOT/r['file']) as original_img:
            src=original_img.convert('RGBA')
            for key in OPTIONS.get(cat,{'fixed':''}):
                im=artwork(n,key,src,smile)
                if im is None: images[key]=None
                elif im is src or im.tobytes()==src.tobytes(): images[key]=source
                else:
                    path=Path('art')/key/(n+'.png'); (HERE/path).parent.mkdir(parents=True,exist_ok=True); im.save(HERE/path); images[key]=path.as_posix()
        result.append({**{k:r[k] for k in ('name','xy','size','orig','offset','rotated')},'page':Path(r['page']).name,'group':cat,'images':images})
    (HERE/'wardrobe.json').write_text(json.dumps(dict(options=OPTIONS,presets=PRESETS,regions=result),ensure_ascii=False,indent=1))
    print(len(result),'可用区域；',sum(1 for _ in (HERE/'art').rglob('*.png')),'张衍生衣片')


if __name__=='__main__':build()
