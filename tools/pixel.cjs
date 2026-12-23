const fs=require('node:fs'),{PNG}=require('pngjs')
process.chdir(__dirname+'/..')
const source='imgtask_7fb61905f9cb4b9082c03f4351d52491-0.png',out='wardrobe-128/'
const raw=PNG.sync.read(fs.readFileSync(source))
if(raw.width!==1024||raw.height!==768)throw Error('Unexpected source dimensions')
fs.mkdirSync(out+'parts',{recursive:true})
const blank=()=>new Uint32Array(128*128),at=(x,y)=>128*y+x
function png(a){
 const im=new PNG({width:128,height:128})
 a.forEach((v,i)=>im.data.writeUInt32BE(v,i*4))
 return PNG.sync.write(im)
}
function sheet(list,name,cols,scale){
 const im=new PNG({width:cols*44*scale,height:Math.ceil(list.length/cols)*128*scale})
 list.forEach((a,k)=>a.forEach((v,i)=>{
 const x=i%128-42,y=i>>7
 if(x<0||x>=44)return
 for(let u=0;u<scale;u++)for(let w=0;w<scale;w++)
 im.data.writeUInt32BE(v||((x>>2^y>>2)&1?0x454250ff:0x393744ff),4*((Math.floor(k/cols)*128*scale+y*scale+w)*im.width+(k%cols*44+x)*scale+u))
 }))
 fs.writeFileSync(out+name+'.png',PNG.sync.write(im))
}
function down(dx){
 const a=blank()
 for(let x=44;x<84;x++)for(let y=0;y<128;y++){
 const colors=[]
 for(let u=-3;u<3;u++)for(let v=0;v<6;v++){
 const n=4*((6*y+v)*1024+224+6*(x-64)+dx+u)
 const rgb=[...raw.data.subarray(n,n+3)]
 if(Math.min(...rgb)<235||y>=34&&y<=39&&x>=57&&x<=66)colors.push(rgb)
 }
 if(colors.length<14)continue
 colors.sort((a,b)=>a[0]-b[0])
 const c=colors[Math.floor(colors.length*.35)]
 a[at(x,y)]=((c[0]<<24)|(c[1]<<16)|(c[2]<<8)|255)>>>0
 }
 return a
}
const full=down(0),mid=down(291),base=down(574)
sheet([full,mid,base],'reference',3,5)


// Each item is registered to the same low-resolution grid.
const parts={},layer=id=>parts[id]??=blank()
const ink=0x32293fff,shadow=0x534267ff
function span(a,y,l,r,c,border=ink){
 for(let x=l;x<=r;x++)a[at(x,y)]=x===l||x===r?border:c
}
function ramp(y,keys){
 for(let i=2;i<keys.length;i+=2)if(y<=keys[i])return Math.round(keys[i-1]+(keys[i+1]-keys[i-1])*(y-keys[i-2])/(keys[i]-keys[i-2]))
 return keys.at(-1)
}
parts.body=base.slice()
const shirt=layer('shirt'),tie=layer('tie'),coat=layer('coat'),gloves=layer('gloves')
for(let y=26;y<=64;y++){
 const l=ramp(y,[26,62,29,61,31,57,37,56,43,57,49,57,58,55,64,55])
 const r=ramp(y,[26,65,29,66,32,70,39,69,46,68,55,71,61,72,64,72])
 span(shirt,y,l,r,y<=29?ink:y>=63?0x49434bff:0x998b7bff)
 for(let x=l+1;x<r;x++){
 const i=at(x,y),c=full[i]
 if(y<38)shirt[i]=x<61||x>65?0x604887ff:0x373346ff
 else if(y<63)shirt[i]=x<=l+1||x>=r-2?0x746859ff:x===65||x===69?0x897968ff:0x9b8e7cff
 if(x>=57&&x<=64&&c&&(c>>>24)>102&&y>=37&&y<=63&&(c>>>24)>=(c>>>8&255))shirt[i]=c
 }
 if(y>=31&&y<=37)span(tie,y,61-(37-y),62+(37-y),0x74459cff,shadow)
 if(y>=38&&y<=52)span(tie,y,y<48?59:59,y<46?62:61,0x782e97ff,shadow)
}
for(let y=0;y<128;y++)for(let x=44;x<84;x++){
 const i=at(x,y),f=full[i],m=mid[i]
 if(y>=30&&y<=52&&x>=57&&x<=65&&f&&(f>>>8&255)>(f>>>16&255)+14&&tie[i])tie[i]=f
 if(y>=4&&y<=12&&x>=56&&x<=68){
 const edge=[10,11,12,11,10,10,9,9,9,9,10,11,12][x-56]
 if(y<=edge&&m)layer('ears')[i]=m
 }
 if(m&&y>=7&&y<=27&&(x<=55||x>=70)){
 if(y<=24)layer('bows')[i]=m
 }
 if(y>=21&&y<=46){
 const left=ramp(y,[21,60,28,59,36,56,39,54,46,55])
 const right=ramp(y,[21,67,33,67,40,68,46,66])
 if(m&&(m>>>24)<148&&(m>>>8&255)>(m>>>16&255)+6&&(Math.abs(x-left)<=1||Math.abs(x-right)<=1))
 layer(x<62?'strandL':'strandR')[i]=m
 }
 if(!f)continue
 if(y>=74&&(f>>>24)<175){
 const boundary=ramp(y,[74,63,81,64,90,65,108,65,114,64,120,61])
 layer(x<boundary?'bootL':'bootR')[i]=f
 }
 if(y>=28&&y<=70){
 const l=ramp(y,[28,61,32,57,38,56,52,55,66,55,70,55])
 const r=ramp(y,[28,66,39,66,52,65,66,65,70,65])
 if(y>=64&&(x<=53||x>=73)){gloves[i]=f;continue}
 if((x<l||x>=r)&&(f>>>24)<175&&!(y>=68&&x>56&&x<73))coat[i]=f
 }
}
// Finish concealed surfaces in the sprite grid.
for(let y=63;y<=69;y++){
 for(const [l,r] of [[50,53],[73,76]]){
 for(let x=l;x<=r;x++){
 const i=at(x,y)
 if(!gloves[i]&&(base[i]||y<=65))gloves[i]=x===l||x===r?ink:0x682885ff
 }
 }
}
span(tie,37,60,62,0xf7e6ffff,0xdac5e6ff)
for(let y=75;y<=80;y++)for(let x=62;x<=64;x++)if(x<=63)layer('bootL')[at(x,y)] ||= shadow
// Back panel sits behind the body. Complete both lapels, cuffs and boot overlap.
const back=layer('back'),armor=layer('armor')
for(let y=28;y<=66;y++){
 const l=ramp(y,[28,60,33,54,49,54,66,53]),r=ramp(y,[28,67,33,71,49,71,66,72])
 span(back,y,l,r,y===66?ink:0x403848ff)
 if(y>=33&&y<=63){
 const edge=ramp(y,[33,56,41,56,54,55,63,55])
 for(let x=edge-2;x<=56;x++)coat[at(x,y)] ||= x===edge?0x655f67ff:0x403947ff
 }
 if(y>=30&&y<=42){
 for(let x=69;x<=78;x++){
 const i=at(x,y)
 if(coat[i]&&x>=ramp(y,[30,69,38,71,42,72])&&y<=41){
 armor[i]=coat[i]
 coat[i]=x===77||!coat[i+1]?ink:x<73?0x403944ff:0x504956ff
 }
 }
 }
}
for(let y=30;y<=37;y++){
 const l=ramp(y,[30,60,33,57,37,56]),r=ramp(y,[30,67,33,70,37,70])
 span(shirt,y,l,r,0x918575ff)
 for(let x=l+1;x<r;x++){
 const i=at(x,y)
 if(x>=60&&x<=65&&y<36)shirt[i]=0x4f4451ff
 if(x===r-1)shirt[i]=0x716353ff
 }
}
for(let y=38;y<=61;y++){
 const r=ramp(y,[38,70,46,68,55,71,61,72])
 for(let x=65;x<r;x++){
 const i=at(x,y)
 shirt[i]=x>=r-2?0x776858ff:x===67&&y>48?0x887867ff:0x998b7bff
 }
}
for(let y=75;y<=80;y++){
 for(let x=58;x<=70;x++){
 const a=layer(x<64?'bootL':'bootR')
 a[at(x,y)] ||= x===58||x===70?ink:0x403947ff
 }
}
for(let y=114;y<=118;y++){
 span(layer('bootL'),y,55,64,y===118?ink:0x38303fff)
 for(let x=55;x<=61;x++)if(full[at(x,y)])layer('bootL')[at(x,y)]=full[at(x,y)]
}
for(let y=23;y<=44;y++){
 const x=ramp(y,[23,67,34,67,39,68,44,67])
 layer('strandR')[at(x,y)] ||= shadow
 layer('strandL')[at(ramp(y,[23,60,29,59,36,56,39,55,44,55]),y)] ||= shadow
}
for(let y=44;y<=52;y++)coat[at(56,y)]=0x514956ff
const slots={hair:'长发',ears:'猫耳',bows:'发饰',shirt:'内搭',tie:'领巾',coat:'外套',armor:'肩甲',gloves:'手套',boots:'长靴'}
const presets={original:Object.keys(slots),light:['hair','ears','bows'],base:[],casual:['shirt','tie','boots']}
const order={back:'coat',body:'body',ears:'ears',shirt:'shirt',tie:'tie',gloves:'gloves',coat:'coat',armor:'armor',strandL:'hair',strandR:'hair',bows:'bows',bootL:'boots',bootR:'boots'}
function compose(list){
 const a=blank()
 for(const [id,s] of Object.entries(order)){
 if(s!=='body'&&!list.includes(s))continue
 parts[id].forEach((c,i)=>{if(c&&!(id==='body'&&list.includes('boots')&&i>=75*128))a[i]=c})
 }
 return a
}
const before=compose(presets.original)
const masks=Object.values(parts).map(a=>a.map(v=>v&255))
require('./pixel_detail.cjs')(parts)
sheet([before,compose(presets.original)],'detail-check',2,7)
sheet(Object.values(presets).map(compose),'comparison',4,5)
sheet(Object.keys(order).map(k=>parts[k]),'parts-sheet',6,3)


const images={},layers=[]
for(const [id,slot] of Object.entries(order)){
 const file='parts/'+id+'.png',buf=png(parts[id])
 fs.writeFileSync(out+file,buf)
 images[id]=buf.toString('base64')
 layers.push({id,slot,file})
}
const data={source,canvas:[128,128],slots,layers,presets,requires:{armor:['coat']},exclusive:[],clipWhenEquipped:{boots:{body:[0,0,128,75]}}}
fs.writeFileSync(out+'parts.json',JSON.stringify(data,null,2))
const html=fs.readFileSync('tools/pixel_view.html','utf8').replace('__ASSETS__',()=>JSON.stringify({...data,images}))
fs.writeFileSync(out+'index.html',html)
for(const [name,list] of Object.entries(presets))fs.writeFileSync(out+name+'.png',png(compose(list)))
// Exercise the viewer's draw function against a software canvas.
const assert=require('node:assert/strict')
const script=html.split('<script>')[1].split('</script>')[0]
new Function(script)
const draw=new Function('data','ctx','active','sprites','inputs','document',script.slice(script.indexOf('function draw'),script.indexOf('function toggle'))+';draw()')
const sprites=new Map()
for(const [id,b64] of Object.entries(images)){
 const p=PNG.sync.read(Buffer.from(b64,'base64'))
 assert.equal(p.width,128);assert.equal(p.height,128)
 assert(p.data.some(Boolean))
 sprites.set(id,p.data)
}
let tested=0
for(let n=0;n<2**Object.keys(slots).length;n++){
 const list=Object.keys(slots).filter((s,i)=>n&(1<<i))
 if(list.includes('armor')&&!list.includes('coat'))continue
 const a=blank()
 draw(data,{clearRect(){},drawImage(p,x,y,w,h){
 for(let i=0;i<w*h;i++)if(p[i*4+3])a[i]=p.readUInt32BE(i*4)
 }},new Set(list),sprites,new Map(),{getElementById:()=>({})})
 assert.deepEqual(a,compose(list));tested++
}
assert.deepEqual(compose([]),parts.body);assert.deepEqual(Object.values(parts).map(a=>a.map(v=>v&255)),masks)
console.log(layers.length,'layers',tested,'combinations verified')

