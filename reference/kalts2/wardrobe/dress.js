'use strict';
const $ = id => document.getElementById(id);
let titles, names, context;
const textures = new Map(), images = new Map();
let library, outfit, app, doll, camera, paused = false;

async function resource(path, type) {
  const r = await fetch(path); if (!r.ok) throw Error(`${path} (${r.status})`); return r[type]();
}
async function loadArt(path) {
  const img = new Image(); img.src = new URL(path,context.wardrobe); await img.decode(); images.set(path,img);
}
function compose() {
  for (const {ctx} of textures.values()) ctx.clearRect(0,0,ctx.canvas.width,ctx.canvas.height);
  for (const r of library.regions) {
    const path = r.images[r.group ? outfit[r.group] : 'fixed']; if (!path) continue;
    const image = images.get(path), {ctx} = textures.get(r.page);
    const [x,y] = r.xy, [w,h] = r.size, [dx,dy] = r.offset;
    ctx.save(); ctx.translate(x,y);
    const angle=r.rotation ?? (r.rotated?90:0);
    if(angle===90) ctx.translate(0,w);
    else if(angle===180) ctx.translate(w,h);
    else if(angle===270) ctx.translate(h,0);
    if(angle) ctx.rotate(-angle*Math.PI/180);
    ctx.drawImage(image, dx, r.orig[1]-dy-h, w,h, 0,0,w,h);
    ctx.restore();
  }
  for (const {texture} of textures.values()) texture.update();
}
function dress(choices) {
  outfit = {...choices}; compose();
  for (const key of Object.keys(titles)) $(key).value = outfit[key];
  const preset = Object.keys(library.presets).find(p=>Object.keys(titles).every(k=>library.presets[p][k]===outfit[k]));
  for (const btn of $('presets').children) btn.setAttribute('aria-pressed',String(btn.dataset.id===preset));
  $('status').textContent = '当前搭配：'+(names[preset] || '自由混搭');
}
function controls() {
  for (const [key,title] of Object.entries(titles)) {
    const label=document.createElement('label'), select=document.createElement('select'); select.id=key;
    for (const [v,text] of Object.entries(library.options[key])) select.add(new Option(text,v));
    select.onchange=()=>dress({...outfit,[key]:select.value}); label.append(title,select); $('groups').append(label);
  }
  for(const [key,name] of Object.entries(names)) {
    const b=document.createElement('button'); b.textContent=name; b.dataset.id=key; b.onclick=()=>dress(library.presets[key]); $('presets').append(b);
  }
}
function animate(name) {
  doll.state.clearTracks(); doll.skeleton.setToSetupPose(); doll.state.setAnimation(0,name,true); doll.update(0);
}
function fit() {
  const stage=$('stage'); app.renderer.resize(stage.clientWidth,stage.clientHeight);
  const k=Math.min(stage.clientWidth/camera.width,stage.clientHeight/camera.height)*.78;
  doll.scale.set(k); doll.position.set(stage.clientWidth/2-k*(camera.x+camera.width/2), stage.clientHeight/2-k*(camera.y+camera.height/2));
}
async function init() {
  context=await Platform.select(); const stem=context.stem('front');
  $('heading').textContent=`${context.op.name} · 正面试衣间`; document.title=$('heading').textContent;
  $('workbench').href=context.link('./');
  const [data,atlasText,binary] = await Promise.all([resource(context.wardrobe,'json'), resource(stem+'.atlas','text'),resource(stem+'.skel','arrayBuffer')]);
  library=data;
  titles=Object.fromEntries(Object.keys(data.options).map(k=>[k,data.titles?.[k] || ({hair:'发型',face:'表情',top:'上装',bottom:'下装',gear:'手持物'})[k] || k]));
  names=Object.fromEntries(Object.keys(data.presets).map(k=>[k,data.presetNames?.[k] || ({base:'着装素体',clinic:'标准制服',field:'轻装巡行'})[k] || k]));
  await Promise.all([...new Set(data.regions.flatMap(r=>Object.values(r.images)).filter(Boolean))].map(loadArt));
  for(const block of atlasText.trim().split(/\r?\n\s*\r?\n/)) {
    const [name,size] = block.split(/\r?\n/), dims=size.match(/\d+/g).map(Number);
    const canvas=document.createElement('canvas'); [canvas.width,canvas.height]=dims;
    const ctx=canvas.getContext('2d'); ctx.imageSmoothingEnabled=false;
    textures.set(name.trim(),{ctx,texture:PIXI.BaseTexture.from(canvas,{mipmap:PIXI.MIPMAP_MODES.OFF})});
  }
  app=new PIXI.Application({backgroundAlpha:0,antialias:true,autoDensity:true,resolution:Math.min(devicePixelRatio,2)});
  $('stage').prepend(app.view); outfit={...data.presets[context.op.initialPreset || Object.keys(data.presets)[0]]}; compose();
  doll=Platform.parse(atlasText,binary,name=>textures.get(name).texture,context.views['正面'].skin);
  const skeleton=doll.skeleton.data;
  const allowed=new Set(data.regions.map(r=>r.name));
  for (const entry of skeleton.defaultSkin.getAttachments()) {
    if(entry.attachment.region && !allowed.has(entry.attachment.region.name)) skeleton.defaultSkin.removeAttachment(entry.slotIndex,entry.name);
  }
  app.stage.addChild(doll);
  const motions=skeleton.animations.map(a=>a.name), display={Idle:'待机',Attack_Loop:'攻击循环',Attack:'攻击'};
  $('motion').replaceChildren(...motions.map(n=>new Option(display[n] || n,n)));
  $('motion').value=motions.find(n=>/^idle$/i.test(n)) || motions[0];
  animate($('motion').value); camera=doll.getLocalBounds().clone(); fit();
  new ResizeObserver(fit).observe($('stage'));
  controls(); dress(outfit); $('motion').disabled=$('pause').disabled=false;
  $('motion').onchange=()=>animate($('motion').value);
  $('pause').onclick=()=>{paused=!paused;$('pause').textContent=paused?'继续':'暂停';};
  app.ticker.add(()=>{if(!paused)doll.update(Math.min(app.ticker.deltaMS/1000,.1));});
}
init().catch(err=>{console.error(err);$('status').textContent='载入失败：'+err.message;});
