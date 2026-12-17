'use strict';
const $ = id => document.getElementById(id);
const all = selector => [...document.querySelectorAll(selector)];
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const canvas = $('picture'), ctx = canvas.getContext('2d', {alpha:false});
const viewport = $('viewport'), photo = $('photo'), surface = $('surface');
const coarse = matchMedia('(pointer: coarse)');
const palettes = [
  ['鸢尾紫','6850e6','42348f 5544b9 6854df 806bed 967ff2 ae9bfc c3b8ff dcd5ff'],
  ['石墨灰','353846','1d2029 343744 505466 666a7c 808798 9ca3b4 b2b8c6 d0d4df'],
  ['晴空蓝','4c8bf8','1d428e 245ec3 4182ef 5a95fa 78aafd 95c0ff b1ceff d3e4ff'],
  ['薄荷绿','2cbaa2','126458 178377 2aa68f 40bca4 64cfb5 87dcc5 acebda cdf3e7'],
  ['珊瑚粉','ef779e','92345d c34570 e65e89 ec7da1 f398b1 f8aec3 fac2d5 ffd9e6'],
  ['暖杏橙','f6a258','ab5623 d36a25 e78332 f29b47 f7af67 fbc386 ffd39c ffe7cb']
].map(([name,chip,list])=>({name,chip:'#'+chip,rgb:list.split(' ').map(s=>parseInt(s,16))}));
const solids = ['#16171b','#ffffff','#6850e6','#4c8bf8','#2cbaa2'];
let defaults = {mode:'random', palette:0, color:solids[0], size:12, pad:8};
let source = null, boxes = [], selected = -1, tool = 'box', scale = 1, fitting = true;
let region=null;
let undo = [], redo = [], drag = null, space = false, busy = false;
let toastTimer, frame, lastChange;
function toast(message, error=false) {
  clearTimeout(toastTimer);
  $('toast').classList.toggle('error',error);
  $('toast').textContent=message;
  $('toast').hidden=false;
  toastTimer=setTimeout(()=>{ $('toast').hidden=true; },error?5600:2900);
}
function setPressed(el, yes) {
  el.classList.toggle('active',yes);
  el.setAttribute('aria-pressed',String(yes));
}
if (/Mac|iPhone|iPad/.test(navigator.platform)) all('.mod').forEach(k=>k.textContent='⌘');
if (coarse.matches) $('welcome').textContent='选一张图片，开始打码';
for(let i=0;i<35;i++){
  const rect=document.createElementNS('http://www.w3.org/2000/svg','rect');
  const attrs={x:176+i%5*16,y:54+Math.floor(i/5)*16,width:16.1,height:16.1,
    fill:['#eee0ff','#c7baff','#b29bff','#9477ee','#8066e5','#6549c9','#4f3fb0','#3b328c'][Number('12210230131324334332453465745676657'[i])]};
  for (const k in attrs) rect.setAttribute(k,attrs[k]);
  $('artTiles').append(rect);
}

// Only the dimensions, user settings and independent random bytes enter a mask.
// An existing pattern is shared with its undo snapshots and only extended at the end.
function randomBytes(pattern, n) {
  const prev=pattern.bytes;
  if (!prev || prev.length<n) {
    const data=new Uint8Array(Math.max(n,prev?prev.length*2:128));
    if(prev) data.set(prev);
    for(let i=prev?.length||0;i<data.length;i+=65536) {
      crypto.getRandomValues(data.subarray(i,i+65536));
    }
    pattern.bytes=data;
  }
  return pattern.bytes;
}
function bounds(b) {
  const x=Math.max(0,Math.floor(b.x)-b.pad), y=Math.max(0,Math.floor(b.y)-b.pad);
  const r=Math.min(canvas.width,Math.ceil(b.r)+b.pad), d=Math.min(canvas.height,Math.ceil(b.d)+b.pad);
  return {x,y,r,d,w:r-x,h:d-y};
}
function fillGrid(tile, w, h, palette, pattern) {
  if(tile.width!==w) tile.width=w;
  if(tile.height!==h) tile.height=h;
  const g=tile.getContext('2d'), image=g.createImageData(w,h);
  const random=randomBytes(pattern,w*h), rgb=palettes[palette].rgb;
  for(let i=0;i<w*h;i++){
    const value=rgb[random[i]&7], j=i*4;
    image.data[j]=value>>16;
    image.data[j+1]=(value>>8)&255;
    image.data[j+2]=value&255;
    image.data[j+3]=255;
  }
  g.putImageData(image,0,0);
}
const grid=document.createElement('canvas');
function cover(b) {
  const {x,y,w,h}=bounds(b);
  if(w<1||h<1) throw Error('选区尺寸无效');
  // Overwrite even before drawing the pattern. No feathering, blending or sampling.
  ctx.fillStyle=b.mode==='solid'?b.color:'#16171b';
  ctx.fillRect(x,y,w,h);
  if (b.mode==='solid') return;
  const cols=Math.ceil(w/b.size), rows=Math.ceil(h/b.size);
  fillGrid(grid,cols,rows,b.palette,b.pattern);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x,y,w,h);
  ctx.clip();
  ctx.imageSmoothingEnabled=false;
  ctx.drawImage(grid,x,y,cols*b.size,rows*b.size);
  ctx.restore();
}
function outline() {
  const el=$('outline'), b=boxes[selected];
  el.hidden=!b||tool==='hand'||busy;
  if(el.hidden)return;
  const {x,y,w,h}=bounds(b);
  Object.assign(el.style,{left:x*scale+'px',top:y*scale+'px',width:w*scale+'px',height:h*scale+'px'});
}
function paint() {
  cancelAnimationFrame(frame);
  frame=0;
  if(!source)return;
  ctx.fillStyle='white';
  ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(source,region.x,region.y,region.w,region.h,0,0,region.w,region.h);
  for(const b of boxes)cover(b);
  outline();
}
function schedulePaint() {
  if(!frame)frame=requestAnimationFrame(paint);
}
function buttons() {
  const locked=busy||!!drag;
  $('directShare').disabled=$('save').disabled=$('copy').disabled=locked||!boxes.length;
  $('help').disabled=busy;
  $('undo').disabled=locked||!undo.length;
  $('redo').disabled=locked||!redo.length;
  $('remove').disabled=locked||!boxes[selected];
  $('replace').hidden=$('replaceSep').hidden=$('closeImage').hidden=!source;
  $('dimensions').textContent=source?canvas.width+' × '+canvas.height+' px':'未载入图片';
  $('count').textContent=source?'· '+boxes.length+' 处':'';
  $('board').classList.toggle('busy',busy);
  $('minus').disabled=!source||scale<=minZoom()+.00001;
  $('plus').disabled=!source||scale>=8;
  $('fit').disabled=$('zoomValue').disabled=!source;
  $('zoomValue').textContent=Math.round(scale*100)+'%';
}
function update() {
  buttons();
  settings();
  outline();
  schedulePaint();
}
function snapshot(){return {boxes,selected,defaults,region};}
function resizeCanvas(){
  canvas.width=region?.w||1;
  canvas.height=region?.h||1;
  zoom();
}
function cropTo(c){
  // Intersect each padded selection with the new viewport. Never silently
  // uncover masked pixels, even if only the padded edge survives the crop.
  const next=[];
  for(const b of boxes){
    const a=bounds(b);
    const x=Math.max(c.x,a.x),y=Math.max(c.y,a.y),r=Math.min(c.r,a.r),d=Math.min(c.d,a.d);
    if(x>=r||y>=d)continue;
    if(b.x>=c.x&&b.y>=c.y&&b.r<=c.r&&b.d<=c.d){
      next.push({...b,x:b.x-c.x,y:b.y-c.y,r:b.r-c.x,d:b.d-c.y});
    }else{
      next.push({...b,x:x-c.x,y:y-c.y,r:r-c.x,d:d-c.y,pad:0});
    }
  }
  boxes=next;
  selected=-1;
  region={x:region.x+c.x,y:region.y+c.y,w:c.r-c.x,h:c.d-c.y};
  tool='box';
  resizeCanvas();
  toast('已裁剪，可撤销。拖动框选需要隐藏的信息');
}
function remember(before, mergeKey='') {
  const now=performance.now();
  if(!mergeKey||lastChange?.key!==mergeKey||now-lastChange.time>500) {
    undo.push(before);
    if(undo.length>80)undo.shift();
  }
  lastChange={key:mergeKey,time:now};
  redo=[];
}
function step(from,to){
  if(!from.length||busy||drag)return;
  to.push(snapshot());
  const prior=region;
  ({boxes,selected,defaults,region}=from.pop());
  if(prior!==region)resizeCanvas();
  lastChange=null;
  update();
}
function swapBox(i,b) {
  boxes=boxes.slice();
  boxes[i]=b;
}
function removeBox() {
  if(!boxes[selected]||busy||drag)return;
  remember(snapshot());
  boxes=boxes.filter((b,i)=>i!==selected);
  selected=-1;
  update();
}
$('remove').onclick=removeBox;
$('undo').onclick=()=>step(undo,redo);
$('redo').onclick=()=>step(redo,undo);
// Settings apply to the selected area and become defaults for the next one.
let samplePattern={}, swatchMode;
function change(patch,mergeKey='') {
  if(busy||drag)return;
  const b=boxes[selected], current=b||defaults;
  if(Object.keys(patch).every(key=>patch[key]===current[key]))return;
  if(b) {
    remember(snapshot(),mergeKey+ (mergeKey?selected:''));
    swapBox(selected,{...b,...patch});
  }
  const {pattern,...style}=patch;
  defaults={...defaults,...style};
  update();
}
function settings() {
  const s=boxes[selected]||defaults, random=s.mode==='random', picked=!!boxes[selected];
  $('scope').textContent=picked?'已选区域 '+(selected+1):'新建区域';
  $('scope').classList.toggle('selected',picked);
  setPressed($('random'),random);
  setPressed($('solid'),!random);
  $('sizeSetting').hidden=$('randomize').hidden=!random;
  $('solidValue').hidden=random;
  $('solidValue').textContent=s.color.toUpperCase();
  document.querySelector('.solidSample').style.background=s.color;
  $('size').value=s.size;
  $('size').style.setProperty('--pos',(s.size-4)/36*100+'%');
  $('sizeVal').textContent=s.size+' px';
  $('colorsLabel').textContent=random?'色块配色':'填充颜色';
  $('noteTitle').textContent=random?'色块与原图无关':'纯色完全覆盖';
  $('noteText').textContent=(random?'随机生成颜色，完全覆盖选区。':'用不透明纯色替换选区内的像素。')+'建议多框一些，或用整行遮盖隐藏字数。';
  all('[data-pad]').forEach(el=>setPressed(el,+el.dataset.pad===s.pad));
  fillGrid($('sample'),12,5,s.palette,random&&picked?s.pattern:samplePattern);
  if(swatchMode!==s.mode){
    swatchMode=s.mode;
    $('colors').replaceChildren();
    const list=random?palettes.map(p=>p.chip):solids;
    list.forEach((color,i)=>{
      const swatch=document.createElement('button');
      swatch.className='swatch'+(color==='#ffffff'?' light':'');
      swatch.style.backgroundColor=color;
      swatch.title=random?palettes[i].name:color;
      swatch.setAttribute('aria-label',swatch.title);
      swatch.innerHTML='<svg class="icon" aria-hidden="true"><use href="#i-check"/></svg>';
      swatch.onclick=()=>change(random?{palette:i}:{color});
      $('colors').append(swatch);
    });
    if(!random){
      $('colors').insertAdjacentHTML('beforeend','<label id="customColor" title="自定义颜色"><svg class="icon"><use href="#i-plus"/></svg><input aria-label="自定义颜色" id="colorPicker" type="color"></label>');
      $('colorPicker').oninput=e=>change({color:e.target.value},'color');
    }
  }
  if(!random){
    $('customColor').classList.toggle('chosen',!solids.includes(s.color));
    $('colorPicker').value=s.color;
  }
  all('.swatch').forEach((el,i)=>{
    const on=random?s.palette===i:s.color===solids[i];
    el.classList.toggle('chosen',on);
    el.setAttribute('aria-pressed',String(on));
    el.firstChild.style.visibility=on?'visible':'hidden';
  });
  all('[data-tool]').forEach(el=>setPressed(el,el.dataset.tool===tool));
}
$('random').onclick=()=>change({mode:'random'});
$('solid').onclick=()=>change({mode:'solid'});
$('randomize').onclick=()=>{samplePattern={};change({pattern:{}});};
$('size').oninput=e=>change({size:+e.target.value},'size');
all('[data-pad]').forEach(el=>el.onclick=()=>change({pad:+el.dataset.pad}));
all('[data-tool]').forEach(el=>el.onclick=()=>{
  if(busy||drag)return;
  tool=el.dataset.tool;
  selected=-1;
  update();
  cursor();
  if(source&&tool==='row')toast('上下拖动，遮盖图片全宽');
  if(source&&tool==='crop')toast('框住要保留的画面，松开裁剪。按 Esc 取消');
  if(source&&tool==='hand'&&fitting)toast('可先用 ＋ 放大，再拖动图片');
});
$('help').onclick=()=>$('guide').showModal();
$('dismiss').onclick=()=>$('guide').close();

function fitZoom(){
  return Math.min(1,(viewport.clientWidth-38)/canvas.width,(viewport.clientHeight-38)/canvas.height);
}
function minZoom(){return source?Math.min(.1,fitZoom()):1;}
function zoom(value,center) {
  if(!source||drag||busy)return;
  const old=photo.getBoundingClientRect(), box=viewport.getBoundingClientRect();
  const cx=center?.x??box.left+box.width/2, cy=center?.y??box.top+box.height/2;
  const x=(cx-old.left)/scale, y=(cy-old.top)/scale;
  fitting=!value;
  scale=fitting?fitZoom():clamp(value,minZoom(),8);
  const w=canvas.width*scale, h=canvas.height*scale;
  photo.style.width=w+'px';
  photo.style.height=h+'px';
  surface.style.width=w+36+'px';
  surface.style.height=h+36+'px';
  const next=photo.getBoundingClientRect();
  viewport.scrollLeft+=next.left+x*scale-cx;
  viewport.scrollTop+=next.top+y*scale-cy;
  buttons();
  outline();
}
$('fit').onclick=()=>zoom();
$('zoomValue').onclick=()=>zoom(1);
$('minus').onclick=()=>zoom(scale/1.35);
$('plus').onclick=()=>zoom(scale*1.35);
viewport.onwheel=e=>{
  if(e.ctrlKey||e.metaKey){
    e.preventDefault();
    zoom(scale*Math.exp(-e.deltaY*.01),{x:e.clientX,y:e.clientY});
  }
};
new ResizeObserver(()=>{if(source&&fitting)zoom();}).observe(viewport);
function position(e) {
  const rect=photo.getBoundingClientRect();
  return {x:(e.clientX-rect.left)*canvas.width/rect.width,y:(e.clientY-rect.top)*canvas.height/rect.height};
}
function hit(p,touch=false) {
  if(tool==='hand'||space)return {kind:'pan'};
  if(tool==='crop')return {kind:'new'};
  const current=boxes[selected];
  if(current) {
    const a=bounds(current);
    const tolerance=(touch?13:7)/scale;
    const dx=Math.min(Math.abs(p.x-a.x),Math.abs(p.x-a.r));
    const dy=Math.min(Math.abs(p.y-a.y),Math.abs(p.y-a.d));
    if(dx<=tolerance&&dy<=tolerance)return {kind:'resize',i:selected,left:p.x<(a.x+a.r)/2,top:p.y<(a.y+a.d)/2};
  }
  for(let i=boxes.length-1;i>=0;i--){
    const a=bounds(boxes[i]);
    if(p.x>=a.x&&p.y>=a.y&&p.x<=a.r&&p.y<=a.d)return {kind:'move',i};
  }
  return {kind:'new'};
}
function cursor(target=hit({x:-Infinity,y:-Infinity})){
  const pan=target.kind==='pan';
  surface.style.cursor=pan?(drag?'grabbing':'grab'):'default';
  photo.style.cursor=pan?'inherit':target.kind==='move'?'move':target.kind==='resize'?
    (target.left===target.top?'nwse-resize':'nesw-resize'):'crosshair';
}
function begin(e){
  if(busy||!source||drag||e.button!==0)return;
  const p=position(e), target=hit(p,e.pointerType!=='mouse');
  if(target.kind==='new'&&e.target!==photo){selected=-1;update();return;}
  document.activeElement?.blur();
  e.preventDefault();
  surface.setPointerCapture(e.pointerId);
  drag={...target,id:e.pointerId,p,startX:e.clientX,startY:e.clientY,
    scrollX:viewport.scrollLeft,scrollY:viewport.scrollTop,before:snapshot(),pattern:{}};
  if(target.kind!=='pan')selected=target.i??-1;
  buttons();
  outline();
  cursor(target);
}
function move(e){
  if(!drag){cursor(hit(position(e)));return;}
  const a=drag;
  if(e.pointerId!==a.id)return;
  const dx=e.clientX-a.startX,dy=e.clientY-a.startY;
  if(a.kind==='pan'){
    viewport.scrollLeft=a.scrollX-dx;
    viewport.scrollTop=a.scrollY-dy;
    return;
  }
  if(!a.changed&&Math.hypot(dx,dy)<2)return;
  const p=position(e), W=canvas.width, H=canvas.height, b=a.before.boxes[a.i];
  if(a.kind==='new'){
    const row=tool==='row';
    const x=row?0:clamp(Math.floor(Math.min(p.x,a.p.x)),0,W-1);
    const y=clamp(Math.floor(Math.min(p.y,a.p.y)),0,H-1);
    const r=row?W:clamp(Math.ceil(Math.max(p.x,a.p.x)),x+1,W);
    const d=clamp(Math.ceil(Math.max(p.y,a.p.y)),y+1,H);
    if(tool==='crop'){
      a.crop={x,y,r,d};
      $('cropLayer').hidden=false;
      Object.assign($('cropFrame').style,{left:x*scale+'px',top:y*scale+'px',
        width:(r-x)*scale+'px',height:(d-y)*scale+'px'});
    }else{
      boxes=[...a.before.boxes,{...defaults,x,y,r,d,row,pattern:a.pattern}];
      selected=boxes.length-1;
    }
  }else if(a.kind==='move'){
    const x=clamp(Math.round(p.x-a.p.x),-b.x,W-b.r);
    const y=clamp(Math.round(p.y-a.p.y),-b.y,H-b.d);
    swapBox(a.i,{...b,x:b.x+x,r:b.r+x,y:b.y+y,d:b.d+y});
  }else{
    const c={...b}, x=p.x-a.p.x,y=p.y-a.p.y;
    if(!b.row){
      if(a.left)c.x=clamp(b.x+Math.floor(x),0,b.r-1);
      else c.r=clamp(b.r+Math.ceil(x),b.x+1,W);
    }
    if(a.top)c.y=clamp(b.y+Math.floor(y),0,b.d-1);
    else c.d=clamp(b.d+Math.ceil(y),b.y+1,H);
    swapBox(a.i,c);
  }
  a.changed=true;
  schedulePaint();
}
function finish(cancel=false){
  if(!drag)return;
  const a=drag;
  drag=null;
  if(surface.hasPointerCapture(a.id))surface.releasePointerCapture(a.id);
  $('cropLayer').hidden=true;
  if(cancel)({boxes,selected}=a.before);
  else if(a.changed){
    if(a.crop){
      if((a.crop.r-a.crop.x)*scale<3||(a.crop.d-a.crop.y)*scale<3){
        toast('裁剪范围太小，请重新框选');update();return;
      }
      cropTo(a.crop);
    }
    remember(a.before);
  }
  cursor();
  update();
}
// A second finger cancels any tentative one-finger edit, including moves.
const contacts=new Map();
let pinch=null;
function touchPair(){
  const [a,b]=contacts.values();
  return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};
}
surface.onpointerdown=e=>{
  if(e.pointerType==='touch'){
    contacts.set(e.pointerId,{x:e.clientX,y:e.clientY});
    surface.setPointerCapture(e.pointerId);
    if(contacts.size>=2){
      finish(true);
      for(const id of contacts.keys())surface.setPointerCapture(id);
      pinch=touchPair();
      return;
    }
  }
  begin(e);
};
surface.onpointermove=e=>{
  if(contacts.has(e.pointerId))contacts.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(pinch&&contacts.size>=2){
    const next=touchPair();
    zoom(scale*next.d/pinch.d,pinch);
    viewport.scrollLeft+=pinch.x-next.x;
    viewport.scrollTop+=pinch.y-next.y;
    pinch=next;
  }else move(e);
};
function endPointer(e,cancel){
  contacts.delete(e.pointerId);
  pinch=contacts.size>=2?touchPair():null;
  if(drag?.id===e.pointerId){
    if(!cancel)move(e);
    finish(cancel);
  }
}
surface.onpointerup=e=>endPointer(e,false);
surface.onpointercancel=e=>endPointer(e,true);
surface.onlostpointercapture=e=>{if(!surface.hasPointerCapture(e.pointerId))endPointer(e,true);};
window.addEventListener('blur',()=>{space=false;pinch=null;contacts.clear();finish(true);cursor();});
function mayDiscard(title,action) {
  if(!source||(!boxes.length&&!redo.length&&!undo.length))return Promise.resolve(true);
  $('confirmTitle').textContent=title;
  $('continueBtn').textContent=action;
  const dialog=$('confirm');
  dialog.returnValue='';
  dialog.showModal();
  return new Promise(resolve=>dialog.addEventListener('close',()=>resolve(dialog.returnValue==='ok'),{once:true}));
}
function load(image,example=false){
  finish(true);
  if(source?.close)source.close();
  source=image;
  selected=-1; boxes=[]; undo=[]; redo=[]; lastChange=null;
  if(tool==='hand'||!image)tool='box';
  scale=1; fitting=true;
  region=image?{x:0,y:0,w:image.width,h:image.height}:null;
  $('empty').hidden=!!image;
  $('viewport').hidden=!image;
  resizeCanvas();
  if(example) {
    boxes=[{...defaults,x:415,y:431,r:748,d:477,pattern:{},row:false}];
    selected=0;
    remember({boxes:[],selected:-1,defaults,region});
  }
  cursor();
  update();
  paint();
}
$('closeImage').onclick=async()=>{
  if(!busy&&await mayDiscard('关闭当前图片？','关闭图片'))load(null);
};
function pick(){if(!busy&&!drag)$('file').click();}
$('empty').onclick=e=>{if(!e.target.closest('button')||e.target.closest('#open'))pick();};
$('replace').onclick=pick;
$('file').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)openFile(f);};
function chunkName(data,i){return String.fromCharCode(...data.subarray(i,i+4));}
const pngHeader=[137,80,78,71,13,10,26,10];
function staticType(data){
  const view=new DataView(data.buffer);
  if(data[0]===255&&data[1]===216&&data[2]===255)return 'image/jpeg';
  const png=pngHeader.every((v,i)=>data[i]===v);
  const webp=chunkName(data,0)==='RIFF'&&chunkName(data,8)==='WEBP';
  if(!png&&!webp)throw Error('请使用 JPG、PNG 或 WebP 静态图片');
  for(let i=png?8:12;i+8<=data.length;){
    const name=chunkName(data,i+(png?4:0));
    const len=view.getUint32(i+(png?0:4),webp);
    if(name==='acTL'||name==='ANIM'||name==='ANMF'||(name==='VP8X'&&(data[i+8]&2)))
      throw Error('暂不支持动图，请先截取需要的静态画面');
    if(name==='IDAT'||name==='VP8 '||name==='VP8L')break;
    i+=len+(png?12:8+len%2);
  }
  return png?'image/png':'image/webp';
}
async function decode(blob){
  if(window.createImageBitmap)return await createImageBitmap(blob);
  const img=new Image(), url=URL.createObjectURL(blob);
  try{img.src=url;await img.decode();return img;}finally{URL.revokeObjectURL(url);}
}
function lock(value){
  busy=value;
  document.querySelector('main').inert=value;
  buttons();
  outline();
}
async function openFile(file){
  if(!file||busy||drag||document.querySelector('dialog[open]'))return;
  lock(true);
  let image;
  try {
    if(file.size>50*1024*1024)throw Error('文件超过 50 MB，请先裁掉无关区域');
    const type=staticType(new Uint8Array(await file.arrayBuffer()));
    image=await decode(file.slice(0,file.size,type));
    const {width:w,height:h}=image;
    if(!w||!h||w*h>32000000||w>16384||h>16384)
      throw Error('图片尺寸超出限制，请分段截图或裁小后重试');
    // Check the device canvas limit before replacing an existing document.
    const probe=document.createElement('canvas');
    probe.width=w;probe.height=h;
    const test=probe.getContext('2d');
    if(test)test.fillRect(w-1,h-1,1,1);
    const ok=test&&test.getImageData(w-1,h-1,1,1).data[3]===255;
    probe.width=probe.height=1;
    if(!ok)throw Error('设备可用画布不足，请裁小图片后重试');
    if(!await mayDiscard('换一张图片？','换图'))return;
    lock(false);
    load(image);
    image=null;
    toast(tool==='crop'?'框住要保留的画面，松开裁剪':coarse.matches?'拖动框选需要隐藏的内容':'拖动框选要隐藏的内容，回车复制打码图');
  }catch(e){
    toast(e.constructor===Error?e.message:'无法打开这张图片，请检查格式或尝试较小的图片',true);
  }finally{
    image?.close?.();
    lock(false);
  }
}
document.addEventListener('paste',e=>{
  const image=[...e.clipboardData.files].find(f=>f.type.startsWith('image/'));
  if(image){e.preventDefault();openFile(image);}
});
// Never poll the clipboard. Only this explicit button invokes the read API.
const pasteKey=/Mac|iPhone|iPad/.test(navigator.platform)?'⌘ V':'Ctrl V';
$('paste').hidden=!navigator.clipboard?.read;
$('paste').onclick=async()=>{
  if(busy||source)return;
  let image;
  lock(true);
  try{
    const items=await navigator.clipboard.read();
    for(const item of items){
      const type=['image/png','image/jpeg','image/webp'].find(t=>item.types.includes(t));
      if(type){image=await item.getType(type);break;}
    }
    if(!image)toast('剪贴板里没有可用的图片，请先复制截图');
  }catch{
    toast(coarse.matches?'无法读取剪贴板，请从相册选择图片':'无法读取剪贴板，请直接按 '+pasteKey+' 粘贴');
  }finally{lock(false);}
  if(image)openFile(image);
};

// Capture a single user-selected frame. The browser prompt owns source choice.
// Stop every track before PNG encoding, including on timeout or cancellation.
async function windowShot(){
  const video=document.createElement('video'), frame=document.createElement('canvas');
  video.muted=true;
  video.playsInline=true;
  const opts={video:true,audio:false,selfBrowserSurface:'exclude',surfaceSwitching:'exclude'};
  if(window.CaptureController)opts.controller=new CaptureController();
  const stream=await navigator.mediaDevices.getDisplayMedia(opts);
  let timer;
  try{
    try{opts.controller?.setFocusBehavior('no-focus-change');}catch{}
    video.srcObject=stream;
    await Promise.race([video.play(),new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(Error('未获取到画面')),6000);
    })]);
    const w=video.videoWidth,h=video.videoHeight;
    if(!w||!h||w*h>32000000||w>16384||h>16384)throw Error('画面尺寸异常');
    frame.width=w;frame.height=h;
    frame.getContext('2d').drawImage(video,0,0);
  }finally{
    stream.getTracks().forEach(track=>track.stop());
    clearTimeout(timer);
    video.srcObject=null;
  }
  const file=await new Promise(resolve=>frame.toBlob(resolve,'image/png'));
  frame.width=frame.height=1;
  if(!file)throw Error('截图失败');
  return file;
}
$('capture').hidden=$('captureSep').hidden=!navigator.mediaDevices?.getDisplayMedia;
$('capture').onclick=async()=>{
  if(source||busy)return;
  let file;
  lock(true);
  try{file=await windowShot();}
  catch(e){
    toast(['NotAllowedError','AbortError'].includes(e.name)?
      '未截取画面，也可使用系统截图后按 '+pasteKey+' 粘贴':'截图失败，请使用系统截图后粘贴',true);
  }finally{lock(false);}
  if(file)openFile(file);
};
if(window.launchQueue?.setConsumer){
  window.launchQueue.setConsumer(async params=>{
    if(!params.files?.length)return;
    if(params.files.length!==1)return toast('一次请选择一张图片');
    try{await openFile(await params.files[0].getFile());}
    catch{toast('无法打开该图片，请将图片拖入窗口',true);}
  });
}
window.ondragover=e=>{
  e.preventDefault();
  if(e.dataTransfer.types.includes('Files')&&!busy)$('dropHint').hidden=false;
};
window.ondragleave=e=>{if(!e.relatedTarget)$('dropHint').hidden=true;};
window.ondrop=e=>{
  e.preventDefault();$('dropHint').hidden=true;
  if(e.dataTransfer.files.length!==1)return toast('一次请拖入一张本地图片');
  openFile(e.dataTransfer.files[0]);
};

function demo(){
  const sheet=document.createElement('canvas');
  sheet.width=1200;sheet.height=750;
  const g=sheet.getContext('2d');
  function rect(x,y,w,h,color,radius=0) {
    g.fillStyle=color;
    if(!radius||!g.roundRect)return g.fillRect(x,y,w,h);
    g.beginPath();g.roundRect(x,y,w,h,radius);g.fill();
  }
  function label(text,x,y,size,color='#202339',weight=500) {
    g.font=weight+' '+size+'px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
    g.fillStyle=color;g.fillText(text,x,y);
  }
  const accent='#654ed9', light='#737a95';
  rect(0,0,1200,750,'#eae9fa');
  rect(68,58,1064,632,'white',32);
  rect(68,58,1064,123,accent,32);rect(68,130,1064,51,accent);
  label('行程确认单',128,135,43,'white',650);
  label('示例数据   /   SAMPLE',785,132,25,'#f0ecff');
  label('上海虹桥',128,293,56,'#202339',650);label('杭州东',861,293,56,'#202339',650);
  label('上海   09:30',137,349,29,light);label('杭州   10:22',864,349,29,light);
  label('G 0123',541,268,35,accent,650);
  rect(448,294,298,3,'#aca0f6');rect(447,288,15,15,accent,8);rect(733,288,15,15,accent,8);
  label('52 分钟',551,344,26,light);
  for(let i=0;i<44;i++)rect(123+i*22,395,12,2,'#d8dbe9');
  const rows=[['乘车人','林小满   138 0000 1234'],['出发日期','2026 年 10 月 18 日'],['车厢座位','05 车   12 A']];
  rows.forEach(([key,value],i)=>{
    label(key,134,466+i*76,30,light);
    label(value,294,466+i*76,33);
  });
  rect(838,448,216,174,'#f4f2ff',22);
  label('二等座',883,522,38,accent,600);label('仅供演示',889,575,28,light);
  return sheet;
}
$('demo').onclick=()=>{if(!busy)load(demo(),true);};
// A new single-frame PNG, with no optional chunks or bytes following IEND.
async function cleanPng(blob) {
  if(!blob)throw Error('PNG 编码失败');
  const data=new Uint8Array(await blob.arrayBuffer()), view=new DataView(data.buffer);
  if(!pngHeader.every((v,i)=>data[i]===v))throw Error('输出格式错误');
  const chunks=[data.subarray(0,8)];
  for(let i=8;i+12<=data.length;){
    const name=chunkName(data,i+4), end=i+view.getUint32(i)+12;
    if(end>data.length)break;
    if(['IHDR','IDAT','IEND'].includes(name))chunks.push(data.subarray(i,end));
    if(name==='IEND')return new Blob(chunks,{type:'image/png'});
    i=end;
  }
  throw Error('PNG 文件不完整');
}
// Verify the actual encoded pixels against a separate, integer-only rendering
// of the intended colors. Last box wins where multiple selections overlap.
async function verify(blob,areas){
  const image=await decode(blob);
  const strip=document.createElement('canvas');
  try{
    const {width:w,height:h}=image;
    if(w!==canvas.width||h!==canvas.height||!areas.length)throw Error('尺寸或选区异常');
    const rows=128;
    strip.width=w;strip.height=rows;
    const g=strip.getContext('2d',{willReadFrequently:true});
    const expected=new Int32Array(w*rows);
    const masks=areas.map(b=>({...b,...bounds(b)}));
    if(masks.some(a=>a.w<1||a.h<1))throw Error('空选区');
    for(let top=0;top<h;top+=rows) {
      const n=Math.min(rows,h-top);
      const touched=masks.filter(a=>a.y<top+n&&a.d>top);
      if(!touched.length)continue;
      expected.fill(-1);
      for(const b of touched){
        const cols=Math.ceil(b.w/b.size),colors=palettes[b.palette].rgb;
        const solid=parseInt(b.color.slice(1),16);
        for(let y=Math.max(top,b.y);y<Math.min(b.d,top+n);y++){
          const off=(y-top)*w;
          if(b.mode==='solid')expected.fill(solid,off+b.x,off+b.r);
          else{
            let id=Math.floor((y-b.y)/b.size)*cols;
            for(let x=b.x;x<b.r;x+=b.size){
              const v=colors[b.pattern.bytes[id++]&7];
              expected.fill(v,off+x,off+Math.min(b.r,x+b.size));
            }
          }
        }
      }
      g.clearRect(0,0,w,n);
      g.drawImage(image,0,top,w,n,0,0,w,n);
      const actual=g.getImageData(0,0,w,n).data;
      for(let i=0;i<w*n;i++){
        if(expected[i]===-1)continue;
        const j=i*4;
        if(actual[j+3]!==255||((actual[j]<<16)|(actual[j+1]<<8)|actual[j+2])!==expected[i])
          throw Error('遮盖像素校验失败');
      }
    }
  }finally{
    image.close?.();
    strip.width=strip.height=1;
  }
}
async function encode(){
  paint();
  const blob=await cleanPng(await new Promise(resolve=>canvas.toBlob(resolve,'image/png')));
  await verify(blob,boxes);
  return blob;
}
const exportName='redacted.png';
let resultURL,shareData;
function payload(blob){
  return {files:[new File([blob],exportName,{type:'image/png'})]};
}
function canSend(data){
  try{return !!(navigator.share&&navigator.canShare?.(data));}catch{return false;}
}
$('directShare').hidden=!canSend(payload(new Blob([new Uint8Array(pngHeader)])));
function download(url){
  const a=document.createElement('a');
  a.href=url;
  a.download=exportName;
  document.body.append(a);
  a.click();
  a.remove();
}
function preview(blob,warning=''){
  resultURL=URL.createObjectURL(blob);
  $('resultImage').src=resultURL;
  shareData=payload(blob);
  $('share').hidden=!canSend(shareData);
  const message=document.querySelector('#result p');
  message.classList.toggle('warn',!!warning);
  message.textContent=warning||'可长按图片保存，或点击下方按钮下载。';
  $('result').showModal();
}
$('download').onclick=()=>download(resultURL);
$('share').onclick=async()=>{
  try{await navigator.share(shareData);}
  catch(e){if(e.name!=='AbortError')document.querySelector('#result p').textContent='系统未能分享图片，请改用下载。';}
};
$('dismissResult').onclick=()=>$('result').close();
$('result').onclose=()=>{
  $('resultImage').removeAttribute('src');
  URL.revokeObjectURL(resultURL); resultURL=shareData=null;
};
async function exportImage(action){
  if(!source||busy||drag||!boxes.length||document.querySelector('dialog[open]'))return;
  const copy=action==='copy';
  lock(true);
  $('save').lastElementChild.textContent='校验中…';
  try{
    const png=encode();
    // Initiate clipboard access within the user gesture, resolve only after verification.
    let write;
    if(copy&&navigator.clipboard?.write&&window.ClipboardItem){
      try{write=navigator.clipboard.write([new ClipboardItem({'image/png':png})]).then(()=>true,()=>false);}
      catch{write=false;}
    }
    const blob=await png;
    if(copy&&await write){
      toast(coarse.matches?'已复制打码图，可返回聊天粘贴':'已复制打码图，切回聊天窗口按 '+pasteKey+' 粘贴');
    }else if(copy){
      preview(blob,'复制未成功，剪贴板中可能仍是原图。请长按或右键复制上方打码图。');
    }else if(action==='share'){
      const data=payload(blob);
      if(!canSend(data))return preview(blob,'系统无法直接分享此图，请保存后再发送。');
      try{await navigator.share(data);}
      catch(e){
        if(e.name!=='AbortError')preview(blob,'未能打开系统分享，请点击下方按钮重试或下载。');
      }
    }else if(coarse.matches||/iPhone|iPad/.test(navigator.userAgent))preview(blob);
    else{
      const url=URL.createObjectURL(blob);
      download(url);
      setTimeout(()=>URL.revokeObjectURL(url),30000);
      toast('已校验 '+boxes.length+' 处遮盖，请检查下载的 PNG');
    }
  }catch(e){
    toast('导出或像素校验失败，已停止输出。请尝试缩小图片或更换浏览器。',true);
  }finally{
    lock(false);
    $('save').lastElementChild.textContent='导出 PNG';
  }
}
$('save').onclick=()=>exportImage('save');
$('copy').onclick=()=>exportImage('copy');
$('directShare').onclick=()=>exportImage('share');
window.addEventListener('keydown',e=>{
  if(busy||document.querySelector('dialog[open]'))return;
  if(e.key==='Escape'){
    if(drag)finish(true);
    else{selected=-1;if(tool==='crop')tool='box';update();cursor();}
    return;
  }
  if(drag)return;
  const mod=e.ctrlKey||e.metaKey, key=e.key.toLowerCase();
  if(mod&&key==='o'){e.preventDefault();pick();return;}
  if(!source)return;
  if(mod&&key==='z'){e.preventDefault();$(e.shiftKey?'redo':'undo').click();return;}
  if(mod&&key==='y'){e.preventDefault();$('redo').click();return;}
  if(mod&&(key==='s'||key==='c')){e.preventDefault();exportImage(key==='c'?'copy':'save');return;}
  if(key==='enter'&&!e.repeat&&!e.target.closest('button,input,a')){
    e.preventDefault();
    if(boxes.length)exportImage('copy');
    else toast('请先框选要打码的内容');
    return;
  }
  if(e.target.tagName==='INPUT')return;
  if(key==='delete'||key==='backspace'){e.preventDefault();removeBox();}
  if(e.code==='Space'&&e.target.tagName!=='BUTTON'){e.preventDefault();space=true;cursor();}
  if(key==='+'||key==='=')$('plus').click();
  if(key==='-')$('minus').click();
  if(key==='0')zoom();
});
window.addEventListener('keyup',e=>{if(e.code==='Space'){space=false;cursor();}});

update();
// The portable file never requests the installable site's optional resources.
if(location.protocol==='https:'||['localhost','127.0.0.1'].includes(location.hostname)){
  $('portable').hidden=false;
  for(const [rel,href] of [['manifest','manifest.webmanifest'],['icon','icon-192.png'],['apple-touch-icon','icon-192.png']]){
    const link=document.createElement('link');link.rel=rel;link.href=href;document.head.append(link);
  }
  if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
}
