// Contrast operates on opaque neighbors only. Keep coverage and registration intact.
module.exports=function enhance(parts){
 const offsets=[-128,-1,1,128]
 const rgb=v=>[v>>>24,v>>>16&255,v>>>8&255]
 const clamp=v=>Math.min(255,Math.max(0,Math.round(v)))
 for(const [id,a] of Object.entries(parts)){
  const src=a.slice()
  src.forEach((v,i)=>{
   if(!v)return
   const neighbors=offsets.map(d=>src[i+d]).filter(Boolean).map(rgb)
   const c=rgb(v),light=c[0]>176
   const rim=neighbors.length<4 && !['tie','strandL','strandR','armor'].includes(id)
   const out=c.map((n,k)=>{
    const avg=neighbors.reduce((s,p)=>s+p[k],0)/(neighbors.length||1)
    const detail=Math.max(-18,Math.min(24,(n-avg)*.68))
    const tone=n+detail+(light?0:(n-77)*.19)
    const edge=light?[115,66,82]:[26,17,41]
    return clamp(rim?tone*.33+edge[k]*.67:tone)
   })
   a[i]=(out[0]<<24)|(out[1]<<16)|(out[2]<<8)|255
  })
 }
 // One-pixel accents reconstructed from the original at this specific pose.
 const dot=(id,x,y,c)=>{
  const a=parts[id],i=y*128+x
  if(a[i])a[i]=(c<<8)|255
 }
 const dark=0x241a37,gleam=0xa692ea
 function row(id,x,y,colors){colors.forEach((c,j)=>dot(id,x+j,y,c))}
 row('body',59,19,[dark,0xf3c4bd,0xffdbce,0xfbd1c2,dark,dark,dark])
 row('body',59,20,[0x8162c9,0xffede1,0xffe4d0,0xffe7d4,0xfff9fe,0x553893,0xfbf4ff])
 row('body',63,21,[0xffdbcd,0x9871e1,0xf8c3bf])
 dot('body',61,23,0xb96d75)
 for(const x of [58,61,64,67,70]){
  for(let y=12;y<=18;y++)dot('body',x+(y<14?Math.sign(63-x):0),y,0x392953)
  if(x<70)dot('body',x+1,x===67?16:15,x===58?0x836eb8:gleam)
 }
 for(const [x,y] of [[57,8],[58,9],[67,7],[67,8]])dot('ears',x,y,0xff99ca)
 for(let y=32;y<62;y++){
  if(y%3===0)dot('coat',56,y,0x94888f)
  dot('coat',66,y,y%3===0?0x9e939f:dark)
 }
 row('tie',60,37,[0xcbafde,0xfff3ff,0xd6bce9])
 for(let y=39;y<48;y++)dot('tie',60,y,0x9950ce)
 for(const [x,y] of [[63,39],[62,40],[64,40],[63,41]])dot('shirt',x,y,0xffefdb)
 for(let y=32;y<=38;y+=3)row('armor',71,y,[0x998da2,0x766e81,0x777282,0x928b99,0xb3acb6])
 for(const [id,x] of [['bootL',60],['bootR',67]]){
  for(let y=76;y<=80;y++)dot(id,x,y,y===76?0xb9ffff:0x1dc4ef)
  for(let y=82;y<112;y++){
   const col=x+(y>86?1:0)
   row(id,col-1,y,y%3===0?[0x594e69,dark,0x584d64]:y%3===1?[dark,0x413651,dark]:[0x372e45,dark,0x372e45])
  }
 }
}

