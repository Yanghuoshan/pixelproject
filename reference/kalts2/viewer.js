'use strict';
const el = id => document.getElementById(id);
const variant = el('variant'), anim = el('animation'), play = el('play'), stage = el('stage');
const labels = {front:'正面', back:'背面', build:'基建'};
let app, meta, parts, model, bounds, revision = 0, paused = false;

function gallery() {
  const entries = parts[variant.value], term = el('filter').value.trim().toLowerCase();
  const list = entries.filter(entry => entry.name.toLowerCase().includes(term));
  el('parts').replaceChildren(...list.map(entry => {
    const link = document.createElement('a'), img = document.createElement('img'), label = document.createElement('span');
    link.href = entry.file; link.target = '_blank'; link.rel = 'noopener';
    img.src = entry.file; img.loading = 'lazy'; img.alt = ''; label.textContent = entry.name;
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
    const stem = 'source/' + meta.skin['默认'][labels[key]].file;
    const images = Object.fromEntries(await Promise.all([...new Set(parts[key].map(x => x.sheet))].map(async path => [path.split('/').pop(), await PIXI.Assets.load(path)])));
    const [atlasFile, skeletonFile] = await Promise.all(['.atlas','.skel'].map(ext => fetch(stem+ext)));
    if (!atlasFile.ok || !skeletonFile.ok) throw Error('骨骼或图集文件缺失');
    const atlas = new PIXI.spine.TextureAtlas(await atlasFile.text(), (name, done) => done(images[name].baseTexture));
    const parser = new PIXI.spine.SkeletonBinary(new PIXI.spine.AtlasAttachmentLoader(atlas));
    const spineData = parser.readSkeletonData(new Uint8Array(await skeletonFile.arrayBuffer()));
    if (id !== revision) return;
    model = new PIXI.spine.Spine(spineData); model.autoUpdate = false; app.stage.addChild(model);
    const motions = spineData.animations.map(x => x.name);
    anim.replaceChildren(...motions.map(name => new Option(name,name)));
    anim.value = ['Idle','Relax','Default'].find(name => motions.includes(name)) || motions[0];
    selectMotion(); anim.disabled = play.disabled = false;
    el('info').textContent = `Spine ${spineData.version} · ${spineData.bones.length} 根骨骼 · ${motions.length} 个动作 · ${parts[key].length} 个图集区域`;
  } catch (err) { if (id === revision) el('info').textContent = '模型载入失败：' + err.message; }
}

async function init() {
  const json = async path => { const response = await fetch(path); if (!response.ok) throw Error(path+': '+response.status); return response.json(); };
  [meta,parts] = await Promise.all([json('source/meta.json'),json('parts/index.json')]);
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
