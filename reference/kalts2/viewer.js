'use strict';
const el = id => document.getElementById(id);
const variant = el('variant'), anim = el('animation'), play = el('play'), stage = el('stage');
let context, app, parts, model, bounds, revision = 0, paused = false;

function gallery() {
  const entries = parts[context.variantKey(variant.value)], term = el('filter').value.trim().toLowerCase();
  const list = entries.filter(entry => entry.name.toLowerCase().includes(term));
  el('parts').replaceChildren(...list.map(entry => {
    const link = document.createElement('a'), img = document.createElement('img'), label = document.createElement('span');
    link.href = new URL(entry.file,context.root); link.target = '_blank'; link.rel = 'noopener';
    img.src = link.href; img.loading = 'lazy'; img.alt = ''; label.textContent = entry.name;
    link.append(img,label); return link;
  }));
  el('count').textContent = `${list.length} / ${entries.length} 件`;
}

function fit() {
  if (!bounds || !model) return;
  const {width:w,height:h} = app.screen;
  const k = Math.min(w / Math.max(1,bounds.width), h / Math.max(1,bounds.height)) * .77;
  model.scale.set(k); model.position.set(w/2-(bounds.x+bounds.width/2)*k,h/2-(bounds.y+bounds.height/2)*k);
}

function selectMotion() {
  if (!model) return;
  model.skeleton.setToSetupPose(); model.state.clearTracks();
  model.state.setAnimation(0, anim.value, true); model.update(0);
  const b = model.getLocalBounds();
  if (b.width > 0 && b.height > 0 && Number.isFinite(b.width+b.height)) bounds = b.clone();
  fit();
}

async function load() {
  const id = ++revision, key = variant.value;
  gallery(); anim.disabled = play.disabled = true; anim.replaceChildren();
  if (model) { model.destroy({children:true,texture:false,baseTexture:false}); model = null; }
  paused = false; play.textContent = '暂停'; bounds = null; el('info').textContent = '正在加载本地骨骼…';
  try {
    if (!app) throw Error('需要启用 WebGL 才能播放动画，透明部件仍可浏览');
    const stem = context.stem(key), entries = parts[context.variantKey(key)];
    const images = Object.fromEntries(await Promise.all([...new Set(entries.map(x=>x.sheet))].map(async path=>[path.split('/').pop(),await PIXI.Assets.load(new URL(path,context.root).href)])));
    const [atlasFile,skeletonFile] = await Promise.all(['.atlas','.skel'].map(ext=>fetch(stem+ext)));
    if (!atlasFile.ok || !skeletonFile.ok) throw Error('骨骼或图集文件缺失');
    const [text,bin] = await Promise.all([atlasFile.text(),skeletonFile.arrayBuffer()]);
    if (id !== revision) return;
    model = Platform.parse(text,bin,name=>images[name].baseTexture,context.views[Platform.labels[key]].skin);
    const spineData=model.skeleton.data; app.stage.addChild(model);
    const motions = spineData.animations.map(x => x.name);
    anim.replaceChildren(...motions.map(name => new Option(name,name)));
    anim.value = ['Idle','Relax','Default'].find(name => motions.includes(name)) || motions[0];
    selectMotion(); anim.disabled = play.disabled = false;
    el('info').textContent = `Spine ${spineData.version} · ${spineData.bones.length} 根骨骼 · ${motions.length} 个动作 · ${entries.length} 个图集区域`;
  } catch (err) { if (id === revision) el('info').textContent = '模型载入失败：' + err.message; }
}

async function init() {
  context=await Platform.select();
  parts=await Platform.json(new URL('parts/index.json',context.root));
  el('heading').textContent=context.op.name+' · 模型拆件台'; document.title=el('heading').textContent;
  el('source').href='https://prts.wiki/w/'+encodeURIComponent(context.op.name)+'#干员模型';
  el('wardrobe').href=context.link('wardrobe/');
  variant.replaceChildren(...Object.entries(Platform.labels).filter(([,label])=>context.views[label]).map(([key,label])=>new Option(label,key)));
  try {
    app = new PIXI.Application({backgroundAlpha:0,antialias:true,autoDensity:true,resolution:Math.min(devicePixelRatio,2)});
    stage.append(app.view);
    new ResizeObserver(() => {app.renderer.resize(stage.clientWidth,stage.clientHeight); fit();}).observe(stage);
    app.ticker.add(() => { if (model && !paused) model.update(Math.min(app.ticker.deltaMS/1000,.1)); });
  } catch (err) { console.error(err); }
  variant.onchange = load; anim.onchange = selectMotion; el('filter').oninput = gallery;
  play.onclick = () => {paused = !paused; play.textContent = paused ? '继续' : '暂停';};
  await load();
}
init().catch(err => {el('info').textContent = '读取失败，请通过本地 HTTP 服务打开：' + err.message;});
