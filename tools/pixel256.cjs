// Build the 256px wardrobe directly from the three-pose reference.
// Art coordinates are in 3px source cells. Translate by X0 only at the canvas boundary.
const fs=require('node:fs'), {PNG}=require('pngjs')
process.chdir(__dirname+'/..')
const source='imgtask_7fb61905f9cb4b9082c03f4351d52491-0.png'
const raw=PNG.sync.read(fs.readFileSync(source))
if(raw.width!==1024||raw.height!==768)throw Error('Expected the original 1024x768 reference')
const out='wardrobe-256/', X0=53, N=256, idx=(x,y)=>y*N+x+X0
fs.mkdirSync(out+'parts',{recursive:true})
const blank=()=>new Uint32Array(N*N)
const hex=s=>(parseInt(s,16)*256+255)>>>0
const palette=s=>s.split(' ').map(hex)
const [ink,deep,shade,slate,mid,rim,silver,snow]=palette('171429 262138 353044 474157 605970 847e99 c3bbd4 fdf5ff')
const hair=palette('171329 282040 3b2d56 514072 6b5699 8e79c5 b9a3eb')
const skin=palette('643e51 9e5f66 c88180 eaa298 f6c1b1 ffdecb fff0db')
const cloth=palette('191723 292637 383446 494458 605b71 807b95 a39fb6')
const ivory=palette('4d3d54 816d82 b49daf d3c2d1 e9dce4 fff6f4')
const violet=palette('271839 48235f 723192 9843b7 bc72e1 f5c4ff')
const metal=palette('151427 29293f 42405a 585872 787b97 a2aac3 dadff0')
const wool=palette('302635 544553 736052 92806b b69e7f d6c29e')
const aqua=palette('174465 217ca9 25cbe1 adffff')
const pink=palette('5d325c a55280 f586ab ffc3cc')
function row(a,y,x,r,c){for(;x<=r;x++)a[idx(x,y)]=c}
function line(a,color,...points){
 for(let j=2;j<points.length;j+=2){
  const [x,y,u,v]=points.slice(j-2,j+2)
  const n=Math.max(Math.abs(x-u),Math.abs(y-v),1)
  for(let k=0;k<=n;k++)a[idx(Math.round(x+(u-x)*k/n),Math.round(y+(v-y)*k/n))]=color
 }
}
function curve(t,p){
 if(t<=p[0])return p[1]
 for(let j=2;j<p.length;j+=2)if(t<=p[j])return p[j-1]+(t-p[j-2])*(p[j+1]-p[j-1])/(p[j]-p[j-2])
 return p.at(-1)
}
const edge=(y,...p)=>Math.round(curve(y,p))
function panel(a,color,start,end,left,right){
 for(let y=start;y<=end;y++)row(a,y,edge(y,...left),edge(y,...right),color)
}
function over(...arrays){
 const a=blank()
 for(const b of arrays)b.forEach((v,i)=>{if(v)a[i]=v})
 return a
}
function outline(a,color,edges=[-1,1,-N,N]){
 const copy=a.slice()
 copy.forEach((c,i)=>{if(c&&edges.some(d=>!copy[i+d]))a[i]=typeof color==='function'?color(c,i):color})
}
function png(a){
 const im=new PNG({width:N,height:N})
 a.forEach((c,i)=>im.data.writeUInt32BE(c,i*4))
 return PNG.sync.write(im)
}
function sheet(name,items,cols,scale,{x=35,y=0,w=80,h=256,grid=false,bg=0}={}){
 const width=w*cols*scale, height=h*Math.ceil(items.length/cols)*scale
 const p=new PNG({width,height})
 items.forEach((a,k)=>{
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
   const u=x+i,v=j+y,px=(i+w*(k%cols))*scale,py=(j+h*Math.floor(k/cols))*scale
   const color=a[idx(u,v)]||bg||(((u>>3^v>>3)&1)?0x393348ff:0x413b52ff)
   for(let r=0;r<scale;r++)for(let c=0;c<scale;c++){
    const guide=grid&&((u%5===0&&c===0)||(v%5===0&&r===0))
    p.data.writeUInt32BE(guide?0x1f928fff:color,4*((py+r)*width+px+c))
   }
  }
 })
 fs.writeFileSync(out+name+'.png',PNG.sync.write(p))
}
// Pivot the base at the neck. Bring the fingers to the centers of the cuffs;
// keep the hips fixed, so the feet and the boots share one stance.
function registration(x,y){
 const neck=curve(y,[47,580,62,575,78,574])
 const arm=curve(y,[86,0,122,1,137,1,141,0])
 const hand=curve(x,[49,9,56,0,89,0,96,-9])
 return Math.round(neck+arm*hand)
}
function sample(x,y,dx){
 const samples=[]
 for(let j=0;j<3;j++)for(let k=0;k<3;k++){
  const n=((y*3+j)*raw.width+(3*x+dx+k))*4
  const r=raw.data[n],g=raw.data[n+1],b=raw.data[n+2]
  if(Math.min(r,g,b)<237||x>=61&&x<=80&&y>=70&&y<=77)
    samples.push({r,g,b,l:Math.round(.28*r+.55*g+.17*b)})
 }
 if(samples.length<4)return
 samples.sort((a,b)=>a.l-b.l)
 return samples[Math.floor(samples.length*.42)]
}
function samplePose(offset){
 const a=[]
 for(let y=0;y<248;y++)for(let x=39;x<=110;x++)
  a[idx(x,y)]=sample(x,y,typeof offset==='function'?offset(x,y):offset)
 return a
}
function tones(ramp,v,...thresholds){return ramp[thresholds.filter(t=>v>=t).length]}
const lockColor=p=>tones(hair,p.l,31,49,70,93,114,139)
const skinColor=p=>tones(skin,p.l,102,142,168,195,218,236)
const coatColor=p=>tones(cloth,p.l,32,47,60,74,91,116)
const purple=p=>tones(violet,p.l,35,56,79,104,145)
const plate=p=>tones(metal,p.l,39,55,72,88,109,135)
const [F,M,B]=[0,291,registration].map(samplePose)
function paint(sampled,pick){
 const a=blank()
 for(let y=0;y<245;y++)for(let x=40;x<=109;x++){
  const p=sampled[idx(x,y)]
  if(p)a[idx(x,y)]=pick(p,x,y)||0
 }
 return a
}
const body=paint(B,(p,x,y)=>{
 if(y<=54&&p.b>p.r-4)return lockColor(p)
 if((y>=60&&y<=86||y>=104&&y<=124)&&p.b>=p.r-15)
  return tones(ivory,p.l,105,153,188,211,231)
 return skinColor(p)
})
const sourceInk=paint(F,(p,x,y)=>{
 if(y<55)return lockColor(p)
 if(y>=130&&y<151&&p.r>p.b)return skinColor(p)
 if(p.b>p.r+35&&p.g>p.r+36)return aqua[2]
 if(p.b>p.g+33)return purple(p)
 return coatColor(p)
})
if(process.argv.includes('--study')){
 fs.mkdirSync(out+'study',{recursive:true})
 sheet('study/registered',[body,sourceInk],2,4,{bg:0x9993b1ff})
 sheet('study/fit',[body,sourceInk],2,7,{x:40,y:45,w:70,h:110,grid:true})
}

// Remove fringe noise before outlining. Keep the hands as part of the intact base.
function clean(a){
 const src=a.slice()
 src.forEach((c,i)=>{
  const count=[1,-1,N,-N].filter(d=>src[i+d]).length
  if(c&&count===0)a[i]=0
  if(!c&&count===4)a[i]=src[i-1]
 })
}
clean(body)
for(let y=52;y<=57;y++)for(let x=69;x<=82;x++){
 const i=idx(x,y)
 if(body[i]&&skin.includes(body[i]))body[i]=y<54?skin[2]:y<56?skin[3]:skin[4]
}
outline(body,(c,i)=>i<54*N?hair[0]:ivory.includes(c)?ivory[0]:skin[0])
// Curved clusters of fringe and reflected light. Clip all highlights to the hair mass.
function strokes(a,allowed,strokes){
 const tmp=blank()
 for(const [color,...pts] of strokes)line(tmp,color,...pts)
 tmp.forEach((c,i)=>{if(c&&allowed(a[i]))a[i]=c})
}
strokes(body,c=>hair.includes(c)&&c!==hair[0],[
 [hair[1],59,41,59,33,61,26,65,21,69,19],
 [hair[1],63,37,63,30,65,23,69,19],
 [hair[2],67,36,66,30,67,23,69,20],
 [hair[1],69,20,71,27,71,34,70,37],
 [hair[1],70,19,75,26,77,35,77,40,75,46],
 [hair[1],72,20,79,27,81,36,79,47,77,51],
 [hair[1],80,22,85,31,87,42,86,48],
 [hair[1],87,25,90,34,91,44],
 [hair[4],60,29,63,30,72,30,75,29],
 [hair[5],61,29,62,30],[hair[5],64,30,66,30],[hair[6],65,30,65,31],
 [hair[5],68,30,69,30],[hair[5],72,30,73,29],
 [hair[4],81,29,84,27],[hair[5],83,28,84,27],
 [hair[4],84,45,83,50],[hair[4],61,46,63,50]
])
function stamp(a,x,y,rows,colors){
 rows.forEach((s,j)=>[...s].forEach((key,i)=>{if(key!=='.')a[idx(x+i,y+j)]=colors[key]}))
}
// Two distinct eyes at 1x. A dark upper lash, iris, and single specular pixel each.
stamp(body,62,36,[
 '...im.mm...im..',
 '..dcmmmmcccdi..',
 'ikkdcccckkkkik.',
 'kikdeeemkiwik..',
 'ivweeeefwpvwf..',
 'ipfefffffllff..',
 'meffffffffffc..',
 'cfffdeffffecc..',
 'cfffffffffe....',
 'efffffffffe....',
 'efffffffffe....',
 '.ffdbbdefff....',
 '.effffffffe....',
 '..effffffee....',
 '...eeffeecc....',
 '.....ccbb......'
],{k:ink,i:hair[1],m:hair[3],w:snow,v:hair[4],p:hair[5],l:hair[6],b:skin[1],c:skin[3],d:skin[4],e:skin[5],f:skin[6]})
line(body,hair[1],78,34,78,41,76,45,74,46)
line(body,hair[2],77,43,76,45,75,45)
line(body,skin[1],62,46,64,49,67,51,70,51)
line(body,hair[1],62,39,62,42)
row(body,39,67,69,skin[4])
row(body,47,64,69,skin[6])
row(body,47,66,67,skin[1])
body[idx(68,47)]=skin[3]
body[idx(69,46)]=skin[3]
body[idx(72,39)]=snow
body[idx(71,40)]=hair[4]
body[idx(73,40)]=hair[3]
body[idx(71,41)]=hair[5]
body[idx(64,40)]=hair[3]
body[idx(64,41)]=hair[5]
row(body,44,63,64,skin[3])
row(body,51,70,72,skin[1])
for(let y=70;y<=75;y++)for(let x=58;x<=64;x++){
 if(!body[idx(x,y)])body[idx(x,y)]=ivory[4]
}
line(body,ivory[0],57,73,58,71,60,69)
row(body,72,59,61,ivory[4])
row(body,73,59,62,ivory[4])
row(body,74,59,61,ivory[4])
body[idx(63,54)]=0
line(body,ivory[2],62,69,65,70,70,69,75,66,80,60)
line(body,ivory[2],61,84,70,83,79,85)
line(body,skin[2],67,96,67,98)
line(body,ivory[2],60,107,70,108,85,105)
line(body,ivory[2],70,108,71,121)
line(body,ivory[2],59,121,67,122,72,124,77,122,89,120)
line(body,skin[2],71,125,72,138,73,148)
// Restore the outer contour at the calf, then articulate the fingers where
// the projection of the hands overlaps the thigh.
body[idx(77,183)]=0
body[idx(78,183)]=skin[0]
line(body,skin[2],64,164,66,165,68,165)
line(body,skin[3],65,166,68,166,71,164)
line(body,skin[3],78,167,81,168,83,166)
line(body,skin[6],66,179,66,182)
line(body,skin[6],86,175,86,181)
// The hand reference overlaps the leg after registration. Rebuild both edges
// explicitly to leave negative space between the fingers and the thigh.
const hands=blank()
for(let y=117;y<=140;y++){
 const l=edge(y,117,56,132,56,139,58),r=edge(y,117,90,121,90,129,89,140,88)
 row(body,y,44,l-1,0)
 row(body,y,r+1,103,0)
 body[idx(l,y)]=body[idx(r,y)]=skin[0]
 if(y>=124){
  body[idx(l+1,y)]=skin[4]
  body[idx(r-1,y)]=skin[4]
 }
}
const flesh={a:skin[0],b:skin[1],c:skin[2],d:skin[3],e:skin[4],f:skin[5]}
stamp(hands,46,117,[
 '....aeeffa',
 '....aeefea',
 '....aeefea',
 '...aceefda',
 '...aeeefda',
 '..aceeefda',
 '..aeeffea.',
 '..aefffea.',
 '.adefffea.',
 '.aeffffda.',
 'aeeefffea.',
 'aeeeceeea.',
 'aeedaceda.',
 'aeedaaeda.',
 'aeeda.aba.',
 'aedda..a.',
 'aeddca...',
 '.aedcda..',
 '.aeecdba.',
 '..aeacda.',
 '..aedadba',
 '...adbaa.',
 '....aa...'
],flesh)
stamp(hands,91,117,[
 'aeefffea..',
 'aeefffea..',
 'aeefffea..',
 'aeefffea..',
 '.aefffea..',
 '.aefffea..',
 '.aefffeea.',
 '.aeefffea.',
 '.aeefffea.',
 '.aeefffea.',
 '.aeeffffea',
 'aeeeffffea',
 'aeecefffea',
 'aeeadeefea',
 'aedaadeeda',
 'ada.aeedda',
 '.a..aeddea',
 '....aeeda.',
 '...aededa',
 '...aedcea.',
 '..aedcea..',
 '.aedcaa...',
 '.aada.....',
 '..aa......'
],flesh)
hands.forEach((c,i)=>{if(c)body[i]=c})
const ears=paint(M,(p,x,y)=>{
 if(y>24||x<58||x>86)return
 if(x>70&&x<75)return
 if(y<edge(x,58,11,59,10,70,16,75,16,83,7,86,16))return
 return p.r>p.g+31?tones(pink,p.r,135,181,222):lockColor(p)
})
outline(ears,hair[0])
line(ears,pink[2],61,14,63,18)
line(ears,pink[2],79,16,82,12,83,16)
const bows=paint(M,(p,x,y)=>{
 if(y<13||y>46)return
 if(y<25&&((x>=88&&x<=92)||(x>=56&&x<=61)))return ink
 if(y<25)return
 const left=x<=edge(y,25,60,32,56,40,57,46,57)
 const right=x>=edge(y,25,88,32,88,37,89,46,89)&&x<=edge(y,25,91,32,95,37,95,45,93)
 if((left&&x>=55)||right)return y===25?snow:purple(p)
})
bows[idx(89,18)]=ink
line(bows,ink,56,35,51,41)
line(bows,ink,94,30,102,40)
line(bows,violet[3],89,26,91,34,92,36)
line(bows,violet[2],90,38,91,43)
row(bows,25,88,90,ivory[4])
function lock(left){
 const a=blank()
 const path=left?[44,64,57,64,63,61,70,56,77,54,85,55,91,57]:
                       [44,80,57,79,70,79,78,80,84,79,91,76]
 for(let y=left?51:44;y<=91;y++){
  const cx=edge(y,...path), width=left?(y<84?1:0):(y<86?2:y<90?1:0)
  for(let x=cx-width;x<=cx+width;x++){
   const p=M[idx(x,y)]
   a[idx(x,y)]=p&&p.b>p.r+10?lockColor(p):hair[2]
  }
  a[idx(cx-width,y)]=hair[0]
  if(width)a[idx(cx+width,y)]=hair[1]
  if(width&&y<85)a[idx(cx+(left?0:-1),y)]=hair[y>=71&&y<=78?5:3]
 }
 if(!left)line(a,hair[1],81,79,81,85,78,90)
 else line(a,hair[1],53,78,53,86,55,89)
 return a
}
const strandL=lock(true),strandR=lock(false)
strandL[idx(61,66)]=hair[1]
if(process.argv.includes('--study')){
 sheet('study/head',[body,over(ears,body,bows,strandL,strandR)],2,8,{x:44,y:3,w:62,h:93,bg:0x918fabff})
}

// Ribbed sleeveless sweater. Shape the armholes to the base, not the coat opening.
// The right side hidden in the reference is extrapolated with a seam and knit folds.
const shirt=blank()
const sideL=[52,72,55,71,58,69,61,63,65,61,70,57,75,56,79,57,82,59,95,59,105,57,116,56,129,56]
const sideR=[52,81,55,81,58,84,60,85,65,82,70,82,77,84,83,84,90,82,97,84,107,88,117,90,129,90]
for(let y=52;y<=129;y++){
 const l=edge(y,...sideL), r=edge(y,...sideR)
 for(let x=l;x<=r;x++){
  const i=idx(x,y),p=F[i]
  let v=3
  if(y<=59)v=1
  if(y>59&&y<76)v=x<77?4:3
  if(y>=77&&y<=83)v=2
  if(x>=r-4||x<=l+1)v--
  if(y>85&&x>=edge(y,85,75,94,73,114,80,129,79))v=2
  if(y>85&&x>=r-3)v=1
  if(y>=72&&y<126&&x>=59&&x<=75&&p&&p.r>p.b+9&&p.r<194)
    v=p.l<109?2:p.l<145?3:4
  shirt[i]=y<60?cloth[x%3===0?1:2]:y>=125?cloth[x%3===1?1:2]:wool[Math.max(1,v)]
  if(x===l||x===r||y===129)shirt[i]=wool[0]
 }
}
line(shirt,ink,72,52,81,52)
line(shirt,deep,71,57,73,59,78,59,82,57)
line(shirt,rim,71,58,74,60,78,60,82,58)
line(shirt,wool[1],82,62,80,66,80,71,83,77)
line(shirt,wool[4],81,62,79,66,79,71,81,75)
line(shirt,wool[1],58,80,63,82,70,81,77,82,82,79)
line(shirt,wool[2],61,84,66,83,69,82)
line(shirt,wool[4],61,98,60,106,59,108)
line(shirt,wool[2],62,108,61,120,60,123)
line(shirt,wool[1],83,98,82,103,84,112,86,114)
line(shirt,wool[2],85,112,87,118,87,123)
line(shirt,wool[1],78,115,77,121,76,124)
line(shirt,wool[3],75,103,77,109,78,114)
line(shirt,wool[1],57,124,66,125,77,125,89,124)
line(shirt,cloth[0],57,129,89,129)
stamp(shirt,70,75,['..s..','.sws.','s.w.s','.sws.','..s..','w.s.w'],{s:ivory[4],w:snow})
stamp(shirt,70,102,['...ii','iiivv','ivvva','iaaai','iaii.','ii...'],{i:wool[1],v:violet[3],a:aqua[2]})
line(shirt,wool[2],68,85,67,91,67,93)
line(shirt,wool[2],74,93,75,98)
line(shirt,wool[4],67,118,68,124)
line(shirt,wool[2],65,122,65,124)
const tie=blank()
panel(tie,cloth[2],58,72,[58,69,65,65,72,65],[58,82,65,75,72,66])
line(tie,metal[5],70,60,72,62,78,60)
line(tie,metal[4],70,62,71,65,76,62)
line(tie,metal[6],69,65,68,68)
// Scarf folds fan out from the clasp and taper to two uneven ends.
panel(tie,violet[2],57,74,[57,69,61,65,68,61,72,62,74,65],[57,70,67,65,74,66])
panel(tie,violet[2],57,74,[57,82,63,74,68,69,74,65],[57,84,64,83,69,78,74,67])
line(tie,violet[4],68,60,64,65,62,70,64,72)
line(tie,violet[4],67,72,72,68,80,64)
line(tie,violet[1],71,72,79,68,81,66)
line(tie,aqua[2],67,72,70,67,77,61)
line(tie,aqua[3],69,69,71,66)
panel(tie,violet[2],76,105,[76,64,84,62,94,62,105,64],[76,66,83,66,96,65,105,64])
panel(tie,violet[3],76,97,[76,65,83,65,91,67,97,68],[76,66,85,69,92,69,97,68])
outline(tie,violet[0])
line(tie,violet[1],65,77,65,85,67,93)
line(tie,violet[3],64,80,63,87,63,93)
line(tie,violet[4],66,80,68,87)
stamp(tie,63,74,['.iii.','isssi','iswwi','idddi'],{i:violet[0],s:snow,w:ivory[4],d:ivory[2]})
if(process.argv.includes('--study')){
 sheet('study/vest',[over(body,shirt),over(ears,body,shirt,tie,strandL,strandR,bows)],2,7,{x:39,y:8,w:72,h:146,bg:0x918fabff})
}


// Jacket construction. Keep the rear panel, opening, hardware and armor on
// separate planes. Cover the repaired knit and both wrists at the same anchors.
const back=blank(),coat=blank(),armor=blank(),badge=blank()
panel(back,cloth[1],56,134,[56,71,63,56,81,55,116,52,134,54],[56,81,61,92,75,96,112,97,134,90])
outline(back,ink)
// Lining and bottom seam are visible in gaps at the wrists.
strokes(back,c=>c===cloth[1],[
 [cloth[2],62,64,74,72,89,63],[cloth[2],74,72,74,132],
 [cloth[0],53,129,65,130,88,130,93,129]
])
row(back,134,53,56,ink)
row(back,55,69,82,ink)
row(back,56,68,83,cloth[1])
const zipL=[56,69,61,63,68,59,72,57,77,58,81,59,96,59,106,57,118,57,133,57]
const zipR=[55,82,59,80,67,79,74,78,93,77,118,76,134,77]
for(let y=55;y<=134;y++){
 const left=edge(y,55,69,58,64,62,57,69,54,77,52,83,52,88,53,98,48,102,48,111,43,115,44,117,45,119,44,121,45,123,47,128,47,129,52,131,52,133,52,134,77)
 const right=edge(y,55,82,60,91,66,95,74,97,82,99,86,99,94,103,102,103,109,106,112,106,115,104,118,105,120,105,123,101,128,100,129,100,130,91,132,91,134,91)
 const l=edge(y,...zipL),r=edge(y,...zipR)
 for(let x=left;x<=right;x++){
  const i=idx(x,y),p=F[i]
  if(x>l&&x<r)continue
  let c=p&&p.l<=112&&p.b-p.g<30?coatColor(p):cloth[2]
  if(y<=89&&x<=l&&x>=l-4)c=cloth[x===l-1?3:2]
  if(y<88&&x>=r&&x<=r+5)c=cloth[2]
  if(y<=83&&x>=85)c=cloth[3]
  if(y<=82&&x<58)c=cloth[2]
  if((y>=121&&x<=51)||(y>=123&&x>=92))c=cloth[x%2===0?1:2]
  if(y>=131&&x>=r&&x<92)c=cloth[x%2===0?1:2]
  if(y>=127&&x>=52&&x<=l)c=cloth[2]
  coat[i]=c
 }
}
outline(coat,cloth[0])
strokes(coat,c=>c&&c!==cloth[0],[
 [cloth[1],82,57,88,61,93,73,98,83],
 [cloth[4],84,60,87,62,90,70],
 [cloth[4],85,78,88,81,94,79,97,81],
 [cloth[1],84,65,83,88,85,98,85,113,90,127],
 [cloth[4],86,88,87,102,88,112,94,117],
 [cloth[2],84,97,89,91,93,92,100,97],
 [cloth[4],89,88,98,86,101,89],
 [cloth[2],87,103,90,97,92,93],
 [cloth[4],93,90,96,96,101,102],
 [cloth[1],88,116,92,111,97,111,102,114],
 [cloth[1],48,108,49,104,51,100,52,92],
 [cloth[1],51,102,51,125,52,130],
 [cloth[4],46,108,46,111,49,112],
 [cloth[4],53,75,56,66,61,62],
 [cloth[1],81,104,84,117,86,120],
 [cloth[4],80,104,83,117,86,121],
 [cloth[0],77,130,90,130],
 [cloth[0],91,122,101,122],
 [cloth[4],93,121,99,121,103,120],
 [cloth[0],46,121,51,121]
])
for(let y=66;y<=133;y++){
 for(const [x,d] of [[edge(y,...zipL),-1],[edge(y,...zipR),1]]){
  if(!coat[idx(x,y)])continue
  coat[idx(x,y)]=ink
  coat[idx(x+d,y)]=y%3===0?metal[5]:metal[3]
 }
}
for(const [x,y] of [[57,132],[77,131]]){
 line(coat,ink,x,y-2,x,y+9)
 line(coat,aqua[2],x,y+2,x,y+8)
 row(coat,y,x-1,x+1,silver)
 row(coat,y+8,x-1,x+1,aqua[1])
 coat[idx(x,y+8)]=aqua[3]
}
// Bridge the inside edges of both cuffs where the hand turns inward.
line(coat,cloth[0],46,127,46,128,49,128)
line(coat,cloth[0],100,126,100,129)
stamp(badge,51,88,['...i..','..isi.','.iiii.','.iwwi.','.ivwi.','.ivdi.','.idvi.','.ivwi.','.iwwi.','isssi.','iiiii.'],{i:ink,s:silver,w:snow,d:violet[3],v:violet[1]})
line(badge,rim,54,85,54,88)
// Shoulder plates sit over continuous fabric, including the hidden left sleeve.
panel(armor,metal[3],60,83,[60,86,62,84,71,86,82,90],[60,95,64,97,73,101,76,101,79,99,81,100,83,93])
panel(armor,metal[2],61,84,[61,57,67,54,75,50,80,51,84,52],[61,59,64,59,79,53,84,52])
armor.forEach((c,i)=>{if(c&&F[i])armor[i]=plate(F[i])})
outline(armor,metal[0])
strokes(armor,c=>c&&c!==metal[0],[
 [metal[4],86,62,91,61,95,61],[metal[1],86,63,91,78,98,77],
 [metal[5],85,64,87,70,89,76,91,81],
 [metal[5],89,69,97,67],[metal[1],89,70,98,68],
 [metal[5],92,76,100,74],[metal[0],92,77,99,76],
 [metal[4],92,81,99,79],[metal[0],90,62,94,66],
 [metal[0],94,62,90,66],[metal[5],57,63,53,72,51,75],
 [metal[1],53,70,57,72],[metal[1],51,77,54,78]
])
// Gloves use exactly the hand silhouette. Leave the wrist above the cuff uncovered.
const gloveL=blank(),gloveR=blank()
for(let y=119;y<=140;y++)for(let x=44;x<=103;x++){
 const i=idx(x,y),c=hands[i],left=x<69
 if(!c)continue
 const dst=left?gloveL:gloveR
 dst[i]=y<=125?cloth[1]:violet[Math.max(0,skin.indexOf(c)-2)]
 if(y===123||y===124)dst[i]=violet[2]
}
for(const a of [gloveL,gloveR])outline(a,ink)
strokes(gloveL,Boolean,[[violet[1],49,128,49,134,52,137],[violet[1],52,127,52,132,54,134]])
strokes(gloveR,Boolean,[[violet[1],95,128,95,134,92,138],[violet[1],98,130,98,134,94,138]])
if(process.argv.includes('--study')){
 sheet('study/coat',[over(back,ears,body,shirt,tie,gloveL,gloveR,coat,armor,badge,bows,strandL,strandR),over(back,body,coat)],2,6,{x:39,y:2,w:72,h:150,bg:0x9892abff})
}

// Keep the bare legs intact in body.png. The boot mouth crosses the legs at
// y=151. Below that row the boots replace, rather than obscure, the bare feet.
function boot(left){
 const a=blank()
 const edgeL=left?[148,61,149,59,157,59,162,61,166,63,183,63,198,66,215,67,223,66,228,63,232,57,237,57,238,59]:
  [149,75,151,72,161,72,170,75,182,77,192,79,204,80,215,80,223,79,228,77,233,71,236,69,239,69,240,72]
 const edgeR=left?[148,71,150,73,161,74,168,74,177,75,189,75,204,73,216,73,224,76,234,76,238,68]:
  [149,78,150,85,152,88,160,89,162,86,166,86,179,91,187,90,199,88,206,87,217,87,226,89,234,90,236,89,237,84,239,81,240,77]
 const shaft=left?[162,65,185,67,209,69,218,69,224,67,229,64]:
  [162,78,176,81,189,82,210,82,221,81,229,78]
 const y0=left?148:149, y1=left?238:240
 for(let y=y0;y<=y1;y++){
  const l=edge(y,...edgeL), r=edge(y,...edgeR), lace=edge(y,...shaft)
  for(let x=l;x<=r;x++){
   const i=idx(x,y),p=F[i]
   let c=p&&p.l<133&&p.b>p.r?coatColor(p):cloth[2]
   if(y<162)c=x-l>=6?cloth[3]:cloth[1]
   else if(y<224){
    c=cloth[x>=r-1?1:x>=r-3?2:x>=lace+4&&x<=lace+5?4:3]
    if(x<lace-1)c=cloth[2]
    if(y>205&&x>lace+2)c=cloth[3]
   }
   if(y>=y1-3||left&&y>=232&&x>=71)c=cloth[1]
   a[i]=c
  }
 }
 outline(a,cloth[0])
 const x=left?63:76, y=left?149:150
 strokes(a,Boolean,[
  [cloth[5],x-1,y,x+3,y,x+7,y+1],
  [cloth[1],x+3,y+1,x+5,y+10,x+10,y+9],
  [cloth[4],x+4,y+2,x+6,y+9],
  [ink,x+2,y+13,x+5,y+13,x+11,y+10],
  [cloth[4],x+6,166,x+9,175,x+10,184],
  [cloth[1],x+5,168,x+7,177,x+7,190]
 ])
 stamp(a,x-1,y+1,['.i..','iwi.','idbi','icbi','icbi','icbi','icbi','icbi','icbi','icbi','ibbi','.ii.'],
  {i:ink,w:aqua[3],d:aqua[0],c:aqua[2],b:aqua[1]})
 for(let j=164;j<=227;j++){
  const cx=edge(j,...shaft), phase=(j-164)%4
  for(let k=-2;k<=2;k++){
   const i=idx(cx+k,j)
   if(!a[i]||!a[i+1]||!a[i-1])continue
   const dist=Math.abs(k)
   a[i]=phase===0&&dist===2?metal[4]:dist===Math.abs(phase-2)?cloth[0]:
       dist===0&&phase===3?cloth[4]:cloth[2]
  }
 }
 const toe=left?58:70
 strokes(a,Boolean,[
  [cloth[0],toe,y1-3,toe+8,y1-3,toe+15,y1-6],
  [cloth[5],toe+1,y1-6,toe+5,y1-7,toe+7,y1-7],
  [cloth[4],toe+2,y1-5,toe+7,y1-6],
  [violet[2],toe,y1-1,toe+2,y1-2,toe+5,y1-1]
 ])
 return a
}
const bootL=boot(true),bootR=boot(false)
const slots={hair:'长发',ears:'猫耳',bows:'发饰',shirt:'针织背心',tie:'领巾',coat:'外套',armor:'肩甲',badge:'胸牌',gloves:'手套',boots:'长靴'}
const presets={original:Object.keys(slots),light:['hair','ears','bows'],base:[],casual:['shirt','tie','boots']}
const requires={armor:['coat'],badge:['coat']}
const parts={back,ears,body,shirt,tie,gloveL,gloveR,coat,badge,armor,bootL,bootR,bows,strandL,strandR}
const layers=[
 ['back','外套后片','coat'],['ears','猫耳'],['body','短发基础形态'],['shirt','针织背心'],['tie','领巾'],
 ['gloveL','左手套','gloves'],['gloveR','右手套','gloves'],['coat','外套前片与袖子'],['badge','胸牌'],
 ['armor','肩甲'],['bootL','左靴','boots'],['bootR','右靴','boots'],['bows','发饰'],
 ['strandL','左侧发束','hair'],['strandR','右侧发束','hair']
].map(([id,name,slot=id])=>({id,name,slot,file:'parts/'+id+'.png'}))
layers.find(l=>l.id==='body').clipWhen={boots:151}
function compose(list){
 const a=blank()
 for(const {id,slot,clipWhen} of layers){
  if(slot!=='body'&&!list.includes(slot))continue
  const h=Math.min(N,...list.map(s=>clipWhen?.[s]??N))
  parts[id].forEach((c,i)=>{if(c&&i<N*h)a[i]=c})
 }
 return a
}
const images={}
for(const {id,file} of layers){
 const data=png(parts[id])
 fs.writeFileSync(out+file,data)
 images[id]=data.toString('base64')
}
const data={source,canvas:[N,N],origin:[0,0],footAnchor:[128,241],strip:{file:'sprites.png',frames:Object.keys(presets)},slots,layers,presets,requires,presetNames:{original:'全装',light:'长发基础',base:'短发基础',casual:'针织轻装'}}
fs.writeFileSync(out+'parts.json',JSON.stringify(data,null,2)+'\n')
const page=fs.readFileSync('tools/pixel256_view.html','utf8')
fs.writeFileSync(out+'index.html',page.replace('__ASSETS__',()=>JSON.stringify({...data,images})))
for(const [name,list] of Object.entries(presets))fs.writeFileSync(out+name+'.png',png(compose(list)))
sheet('comparison',Object.values(presets).map(compose),4,3,{bg:0xaba9c1ff})
sheet('outfits',[
 ['coat'],['tie','shirt','gloves'],['coat','hair','boots','badge'],['shirt','coat','armor','gloves'],
 ['tie','gloves','boots'],['ears','shirt','bows'],['shirt','hair','armor','coat','boots'],presets.original
].map(compose),4,2,{bg:0xede8e0ff})

// Transparent strips use the same anchor in every cell. Gallery images are
// magnified crops for review and must not be used as engine textures.
if(process.argv.includes('--study')){
 sheet('study/boots',[bootL,bootR,compose(presets.original)],3,7,{x:53,y:143,w:42,h:105,bg:0xc9b9bfff})
 sheet('study/hands',[body,over(body,shirt,gloveL,gloveR),compose(presets.original)],3,6,{x:41,y:103,w:66,h:44,bg:0xc9b9bfff})
}
const strip=new PNG({width:N*Object.keys(presets).length,height:N})
Object.values(presets).forEach((list,n)=>{
 const a=compose(list)
 a.forEach((c,i)=>strip.data.writeUInt32BE(c,4*((i>>8)*strip.width+n*N+i%N)))
})
fs.writeFileSync(out+'sprites.png',PNG.sync.write(strip))
const trimmed=layers.map(({id})=>{
 const src=parts[id],a=blank()
 let l=N,r=0,t=N,b=0
 src.forEach((c,i)=>{
  if(c){
   const x=i%N-X0,y=i>>8
   l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y)
  }
 })
 const dx=75-Math.round((l+r)/2),dy=59-Math.round((t+b)/2)
 if(id==='body'){
  for(let y=0;y<118;y++)for(let x=38;x<112;x++)a[idx(x,y)]=src[idx(75+2*(x-75),2*y+11)]
  return a
 }
 src.forEach((c,i)=>{if(c)a[i+dx+N*dy]=c})
 return a
})
sheet('parts-sheet',trimmed,5,2,{x:38,w:74,h:118})

