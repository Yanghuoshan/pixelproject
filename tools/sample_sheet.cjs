// Recover sprite cells from an AI progression sheet. All transforms are local.
'use strict'
const fs = require('node:fs')
const { PNG } = require('pngjs')
const N = 256
const blank = () => new Uint32Array(N*N)
const index = (x,y) => y*N+x
function encode(pixels,width=N,height=N) {
  const im = new PNG({width,height})
  pixels.forEach((c,i)=>im.data.writeUInt32BE(c,4*i))
  return PNG.sync.write(im)
}
function save(path,a) { fs.writeFileSync(path,encode(a)) }
function strip(path,items,scale=1,view=[0,0,N,N],bg=0) {
  const [x,y,w,h] = view, width=items.length*w*scale, height=h*scale
  const dst=new Uint32Array(width*height)
  for(let v=0;v<height;v++)for(let u=0;u<width;u++){
    const s=(u/scale)|0,t=(v/scale)|0
    dst[v*width+u]=items[(s/w)|0][index(x+s%w,y+t)]||bg
  }
  fs.writeFileSync(path,encode(dst,width,height))
}
function stack(...layers){
  const out=blank()
  for (const a of layers) a.forEach((c,i)=>{if(c)out[i]=c})
  return out
}
function segment(path){
  const {data,width,height}=PNG.sync.read(fs.readFileSync(path))
  const src=new Uint32Array(width*height)
  for(let i=0;i<src.length;i++){
    const j=4*i,r=data[j],g=data[j+1],b=data[j+2]
    if(data[j+3]<128 || g>r+36&&g>b+28)continue
    src[i]=((r<<24)|(g<<16)|(b<<8)|255)>>>0
  }
  const boxes=[0,1,2].map(k=>{
    const x0=Math.round(k*width/3),x1=Math.round((k+1)*width/3)
    const cols=new Int32Array(width),rows=new Int32Array(height)
    for(let y=0;y<height;y++)for(let x=x0;x<x1;x++)if(src[y*width+x]){cols[x]++;rows[y]++}
    const left=cols.findIndex(n=>n>4), right=cols.findLastIndex(n=>n>4)
    const top=rows.findIndex(n=>n>4), bottom=rows.findLastIndex(n=>n>4)
    if(left<=x0||right>=x1-1||bottom-top<height*.55)
      throw Error('Expected three separated standing poses on chroma green or alpha, check source.png')
    return {left,right,top,bottom}
  })
  return {src,width,height,boxes}
}
module.exports={N,blank,index,encode,save,strip,stack,segment}
