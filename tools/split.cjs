const fs=require('node:fs'), {PNG}=require('pngjs')
process.chdir(__dirname+'/..')
const source='imgtask_7fb61905f9cb4b9082c03f4351d52491-0.png'
const raw=PNG.sync.read(fs.readFileSync(source)), W=256,H=768,out='wardrobe-v2/'
if(raw.width!==1024||raw.height!==768)throw Error('Expected 1024x768')
fs.mkdirSync(out+'parts',{recursive:true})
const sprites={},images={},layers=[]
function put(id,x,y,c){
 if(!sprites[id]) sprites[id]=new PNG({width:W,height:H})
 sprites[id].data.writeUInt32BE(c,4*(y*W+x-96))
}
function line(y,a){
 for(let i=2;i<a.length;i+=2)if(y<=a[i])return a[i-1]+(a[i+1]-a[i-1])*(y-a[i-2])/(a[i]-a[i-2])
 return a.at(-1)
}
// Remove edge-connected whites and enclosed white gaps.
const bg=new Uint8Array(1024*768),queue=[0]
for(let i=0;i<queue.length;i++){
 const n=queue[i]
 if(n<0||n>=bg.length||bg[n])continue
 const k=n*4
 if(Math.min(...raw.data.subarray(k,k+3))<231)continue
 bg[n]=1
 queue.push(n-1,n+1,n-1024,n+1024)
}
// Coordinates are measured in the left figure's frame.
for(let y=0;y<H;y++)for(let x=96;x<352;x++){
 function pixel(dx){
 const c=raw.data.readUInt32BE(4*(y*1024+x+dx))
 return bg[y*1024+x+dx]||Math.min(c>>>24,c>>>16&255,c>>>8&255)>246?0:c
 }
 const b=pixel(574),m=pixel(Math.round(line(y,[0,291,170,291,275,287]))),f=pixel(0)
 if(b&&y<140)put('underHair',x,y,b)
 if(b){
 let id='torso'
 if(y<171)id='short'
 else if(y>=448)id=x<line(y,[448,221,500,228,660,228,721,202])?'legL':'legR'
 else if(y>=235&&y<423&&(x<line(y,[235,176,290,179,326,171,365,169,422,173])||x>line(y,[235,253,280,248,325,264,365,273,422,270])))id=x<210?'armL':'armR'
 put(id,x,y,b)
 }
 if(m){
  if(y<171){
 let ear=y<line(x,[170,64,190,57,203,49,220,46,232,49,245,58,264,76])&&x>=175&&x<264
 let bow=x<line(y,[40,181,70,182,86,171,125,175,139,171])||x>=line(y,[40,259,75,263,91,264,114,269,139,267])
 put(bow&&y<139?'bows':ear?'ears':y>=161?'neck':'long',x,y,m)
 }else if(y<280)put((m>>>24)<150&&(m>>>8&255)>(m>>>16&255)&&(x<207||x>224)?(x<202?'lockL':'lockR'):'upperBody',x,y,m)
 else if(y<448)put('lower',x,y,m)
 }
 if(!f)continue
 if(y>=445){put(x<line(y,[445,216,485,221,526,228,650,229,690,230,719,202])?'bootL':'bootR',x,y,f);continue}
 if(y<161)continue
 if(y>=430){put('thigh',x,y,f);continue}
 let part=x<210?'coatL':'coatR'
 if(y>=382&&(x<156||x>=275))part='gloves'
 else if(y>=389&&x>=174&&x<=269&&!(x>=228&&x<=235)&&!(y<406&&x>=234))part='upperLegs'
 else if(y<390&&x>=line(y,[161,215,185,194,225,175,266,177,387,173])&&x<=line(y,[161,236,185,238,226,234,287,229,391,229]))part='shirt'
 else if(y<279&&x>149&&x<252&&(f>>>8&255)>(f>>>16&255)+15&& (x<193||x>231))part='frontHair'
 put(part,x,y,f)
}

const slots={hair:'长发',ears:'猫耳',bows:'发饰',coat:'整套上装与手套',boots:'长靴'}
const presets={original:Object.keys(slots),light:['hair','ears','bows'],base:[],casual:['hair','boots']}
const order={torso:'base',armL:'base',armR:'base',legL:'bare',legR:'bare',underHair:'hair',short:'short',long:'hair',neck:'light',lockL:'light',lockR:'light',shirt:'coat',coatL:'coat',coatR:'coat',gloves:'coat',upperLegs:'coat',frontHair:'coat',bootL:'boots',bootR:'boots',ears:'ears',bows:'bows'}
order.upperBody='light';order.lower='light';order.thigh='coat'
for(const [id,slot] of Object.entries(order)){
 const file='parts/'+id+'.png',buf=PNG.sync.write(sprites[id])
 fs.writeFileSync(out+file,buf);images[id]=buf.toString('base64');layers.push({id,slot,file})
}
function visible(slot,set){
 const coat=set.has('coat'),hair=set.has('hair')
 return ({base:!hair&&!coat,short:!hair,bare:!set.has('boots'),light:hair&&!coat})[slot]??set.has(slot)
}
const sheet=new PNG({width:W*4,height:H})
for(const [i,[name,list]] of Object.entries(presets).entries()){
 const p=new PNG({width:W,height:H}),set=new Set(list)
 for(const {id,slot} of layers)if(visible(slot,set)){
 const a=sprites[id].data
 for(let j=0;j<a.length;j+=4)if(a[j+3])p.data.writeUInt32BE(a.readUInt32BE(j),j)
 }
 fs.writeFileSync(out+name+'.png',PNG.sync.write(p))
 PNG.bitblt(p,sheet,0,0,W,H,i*W,0)
}
fs.writeFileSync(out+'comparison.png',PNG.sync.write(sheet))
const data={source,canvas:[W,H],slots,layers,presets,requires:{coat:['hair']},exclusive:[],combinations:{}}
for(let n=0;n<32;n++){
 const list=Object.keys(slots).filter((s,i)=>n&(1<<i)),set=new Set(list)
 if(set.has('coat')&&!set.has('hair'))continue
 data.combinations[list.join(',')]=layers.filter(l=>visible(l.slot,set)).map(l=>l.id)
}
fs.writeFileSync(out+'parts.json',JSON.stringify(data,null,2))
const template=fs.readFileSync('tools/split_view.html','utf8')
fs.writeFileSync(out+'index.html',template.replace('__ASSETS__',()=>JSON.stringify({...data,images})))
console.log(layers.length,'layers',Object.keys(data.combinations).length,'combinations')

