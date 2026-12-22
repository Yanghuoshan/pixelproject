'use strict';
const Platform = (() => {
  const base = new URL('.', document.currentScript.src);
  const labels = {front:'正面',back:'背面',build:'基建'};
  async function json(url) {
    const response=await fetch(url); if(!response.ok) throw Error(`无法读取 ${new URL(url,base).pathname}`); return response.json();
  }
  function urlFor(page, char, skin) {
    const url=new URL(page,base); url.searchParams.set('char',char); if(skin) url.searchParams.set('skin',skin); return url.href;
  }
  async function select() {
    const catalog=await json(new URL('operators.json',base)), params=new URLSearchParams(location.search);
    const id=Object.hasOwn(catalog,params.get('char'))?params.get('char'):Object.keys(catalog)[0];
    const op=catalog[id], root=new URL(op.root,base), meta=await json(new URL('source/meta.json',root));
    const skins=Object.keys(meta.skin).sort((a,b)=>(b==='默认')-(a==='默认'));
    const skin=skins.includes(params.get('skin'))?params.get('skin'):skins[0];
    const character=document.getElementById('character'), skinSelect=document.getElementById('skin');
    character.replaceChildren(...Object.entries(catalog).map(([key,o])=>new Option(o.name,key))); character.value=id;
    skinSelect.replaceChildren(...skins.map(s=>new Option(s,s))); skinSelect.value=skin;
    character.onchange=()=>location.assign(urlFor(location.pathname,character.value,''));
    skinSelect.onchange=()=>location.assign(urlFor(location.pathname,id,skinSelect.value));
    const views=meta.skin[skin];
    const variantKey=view=>{const dir=views[labels[view]].file.split('/').slice(0,-1); return dir[0]==='defaultskin'?dir.at(-1):dir.join('/');};
    const stem=view=>new URL('source/'+views[labels[view]].file,root).href;
    const wardrobe=op.wardrobe || `wardrobe/${views['正面'].file.split('/')[0]}/wardrobe.json`;
    return {id,op,root,meta,skin,views,variantKey,stem,wardrobe:new URL(wardrobe,root),link:page=>urlFor(page,id,skin)};
  }
  function parse(atlasText, binary, texture, skin) {
    const atlas=new PIXI.spine.TextureAtlas(atlasText,(name,done)=>done(texture(name)));
    const parser=new PIXI.spine.SkeletonBinary(new PIXI.spine.AtlasAttachmentLoader(atlas));
    const data=parser.readSkeletonData(new Uint8Array(binary));
    const model=new PIXI.spine.Spine(data); model.autoUpdate=false;
    if(skin){model.skeleton.setSkinByName(skin); model.skeleton.setSlotsToSetupPose();}
    return model;
  }
  return {select,labels,json,parse};
})();
