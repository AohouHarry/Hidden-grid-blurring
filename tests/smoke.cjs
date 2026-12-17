// Optional developer tests. Requires Node 22+ and Playwright, never shipped to the browser.
const { chromium } = require('playwright');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { resolve } = require('node:path');
const { crc32 } = require('node:zlib');
const { createServer } = require('node:http');
const { readFileSync } = require('node:fs');

const root = resolve(__dirname, '..');
const entry = pathToFileURL(resolve(root, 'index.html')).href;
let browser;
before(async () => {
  browser = await chromium.launch({
    channel:process.env.BROWSER_CHANNEL || undefined,
    chromiumSandbox:true
  });
});
after(async () => browser?.close());

async function open(t, {touch=false, fixed=false, url=entry}={}) {
  const page = await browser.newPage({
    viewport: touch ? {width:360,height:800} : {width:1250,height:800},
    hasTouch:touch, isMobile:touch
  });
  t.after(() => page.close());
  page.setDefaultTimeout(10000);
  const failures=[];
  page.on('pageerror',err=>failures.push(err.message));
  t.after(()=>assert.deepEqual(failures,[]));
  if(fixed){
    // Only in the isolated test browser. Two sessions receive exactly the same random stream.
    await page.addInitScript(()=>{
      let counter=0;
      crypto.getRandomValues=data=>{
        for(let i=0;i<data.length;i++)data[i]=counter++%256;
        return data;
      };
    });
  }
  const network=[];
  page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url());});
  if(url===entry)t.after(()=>assert.deepEqual(network,[]));
  await page.goto(url);
  return page;
}
async function fixture(page, secret, mime='image/png'){
  const bytes=await page.evaluate(({secret,mime})=>{
    const el=document.createElement('canvas');
    el.width=360; el.height=220;
    const g=el.getContext('2d');
    g.fillStyle='#f0f8ff';g.fillRect(1,1,359,219);
    g.fillStyle=secret;g.fillRect(80,60,180,70);
    return el.toDataURL(mime).split(',')[1];
  },{secret,mime});
  const buffer=Buffer.from(bytes,'base64');
  if(mime!=='image/png')return buffer;
  const text=Buffer.from('tEXtComment\x00private fixture '+secret);
  const chunk=Buffer.alloc(text.length+8);
  chunk.writeUInt32BE(text.length-4);
  text.copy(chunk,4);
  chunk.writeUInt32BE(crc32(text),text.length+4);
  return Buffer.concat([buffer.subarray(0,33),chunk,buffer.subarray(33)]);
}
async function add(page,color,mime='image/png'){
  const buffer=await fixture(page,color,mime);
  await page.setInputFiles('#file',{name:'private-'+color+'.'+mime.split('/')[1],mimeType:mime,buffer});
  await page.locator('#photo').waitFor();
  assert.ok(await page.isDisabled('#save'));
}
async function drag(page,x1,y1,x2,y2){
  const r=await page.locator('#photo').boundingBox();
  await page.mouse.move(r.x+x1,r.y+y1);
  await page.mouse.down();
  await page.mouse.move(r.x+x2,r.y+y2,{steps:4});
  await page.mouse.up();
}
async function save(page){
  const [d]=await Promise.all([page.waitForEvent('download'),page.click('#save')]);
  assert.equal(d.suggestedFilename(),'redacted.png');
  const bytes=readFileSync(await d.path());
  const names=[];
  let off=8;
  for(;off<bytes.length;off+=bytes.readUInt32BE(off)+12){
    const name=bytes.toString('ascii',off+4,off+8);
    names.push(name);
    assert.ok(['IHDR','IDAT','IEND'].includes(name));
  }
  assert.equal(bytes.length,off);
  assert.equal(names.at(-1),'IEND');
  assert.ok(!bytes.includes('private fixture'));
  return bytes;
}
async function pixels(page,bytes){
  const raw=await page.evaluate(async b64=>{
    const img=new Image();
    img.src='data:image/png;base64,'+b64;
    await img.decode();
    const el=document.createElement('canvas');el.width=img.width;el.height=img.height;
    const g=el.getContext('2d');g.drawImage(img,0,0);
    const data=g.getImageData(0,0,el.width,el.height).data;
    let s='';
    for(let i=0;i<data.length;i+=8192)s+=String.fromCharCode(...data.subarray(i,i+8192));
    return btoa(s);
  },bytes.toString('base64'));
  return Buffer.from(raw,'base64');
}
test('replacing only the secret and metadata leaves the entire PNG unchanged with a fixed random stream', async t=>{
  const results=[];
  for(const secret of ['#000000','#ff0000']){
    const p=await open(t,{fixed:true});
    await add(p,secret);
    await drag(p,261,131,79,59);
    const bytes=await save(p);
    results.push(bytes);
    const pix=await pixels(p,bytes);
    assert.equal(pix.length,360*220*4);
    const preset=new Set(['42348f','5544b9','6854df','806bed','967ff2','ae9bfc','c3b8ff','dcd5ff']);
    for(let y=0;y<220;y++)for(let x=0;x<360;x++){
      const i=(y*360+x)*4;
      const rgb=pix.toString('hex',i,i+3);
      assert.equal(pix[i+3],255);
      if(x>=71&&x<269&&y>=51&&y<139)assert.ok(preset.has(rgb),'unexpected pixel '+x+','+y);
      else assert.equal(rgb,x&&y?'f0f8ff':'ffffff');
    }
  }
  assert.ok(results[0].equals(results[1]));
});
test('fresh randomness, undo, redo, solid, overlapping full row and delete',async t=>{
  const p=await open(t);
  await add(p,'#2999aa');
  await drag(p,79,59,261,131);
  const a=await save(p);
  await p.click('#randomize');
  const b=await save(p);
  assert.ok(!a.equals(b));
  await p.click('#undo'); assert.ok(a.equals(await save(p)));
  await p.click('#redo'); assert.ok(b.equals(await save(p)));
  await p.click('[data-tool=row]');
  await p.click('#solid');
  await p.click('[data-pad="0"]');
  await drag(p,20,100,24,160);
  assert.match(await p.textContent('#count'),/2/);
  const data=await pixels(p,await save(p));
  for(let y=100;y<160;y++)for(let x=0;x<360;x++)assert.equal(data.readUInt32BE((y*360+x)*4),0x16171bff);
  await p.click('#remove');assert.ok(b.equals(await save(p)));
  await p.click('#undo');assert.match(await p.textContent('#count'),/2/);
  await p.click('#closeImage');await p.click('#continueBtn');
  await p.waitForSelector('#empty');
  assert.ok(await p.isDisabled('#save'));
  assert.ok(await p.isDisabled('#undo'));
});
test('fail closed if a single covered pixel in the output is wrong',async t=>{
  const p=await open(t);
  await p.click('#demo');
  let downloaded=false;
  p.on('download',()=>{downloaded=true;});
  await p.evaluate(()=>{
    const orig=HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob=function(...args){
      this.getContext('2d').clearRect(420,440,1,1);
      return orig.apply(this,args);
    };
  });
  await p.click('#save');
  await p.waitForSelector('#toast.error');
  assert.equal(downloaded,false);
});
test('static JPEG and WebP, resize, move, copy fallback and invalid input',async t=>{
  for(const mime of ['image/jpeg','image/webp']){
    const p=await open(t);
    await p.setInputFiles('#file',{name:'bad.png',mimeType:'image/png',buffer:Buffer.from('<svg></svg>')});
    await p.waitForSelector('#toast.error');
    assert.ok(await p.isDisabled('#save'));
    await add(p,'#def123',mime);
    await drag(p,60,50,160,90);
    await drag(p,168,98,280,135);
    await drag(p,110,70,120,80);
    const b=await p.locator('#outline').boundingBox();
    assert.ok(b.width>222);
    await save(p);
    await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:undefined}));
    await p.click('#copy');
    await p.waitForSelector('#result[open]');
    assert.equal(await p.locator('#resultImage').evaluate(img=>img.naturalWidth),360);
  }
});
test('touch drawing and pinch do not leave a stray selection, mobile save preview',async t=>{
  const p=await open(t,{touch:true});
  await add(p,'#123456');
  const r=await p.locator('#photo').boundingBox();
  const session=await p.context().newCDPSession(p);
  const send=(type,points)=>session.send('Input.dispatchTouchEvent',{type,touchPoints:points.map(([x,y],id)=>({x:r.x+x,y:r.y+y,id}))});
  await send('touchStart',[[30,40]]);
  await send('touchMove',[[210,125]]);
  await send('touchEnd',[]);
  await p.waitForFunction(()=>document.querySelector('#count').textContent.includes('1'));
  const before=await p.textContent('#zoomValue');
  await send('touchStart',[[115,90],[170,90]]);
  await send('touchMove',[[65,90],[220,90]]);
  await send('touchEnd',[]);
  assert.ok(parseInt(await p.textContent('#zoomValue'))>parseInt(before));
  assert.match(await p.textContent('#count'),/1/);
  await p.tap('#save');
  await p.waitForSelector('#result[open]');
  assert.ok(await p.isVisible('#download'));
});
test('offline restart under a project subdirectory, only static assets cached',async t=>{
  const types={'index.html':'text/html','sw.js':'text/javascript','manifest.webmanifest':'application/manifest+json','icon-192.png':'image/png','icon-512.png':'image/png'};
  const server=createServer((req,res)=>{
    const file=req.url.slice('/yinge/'.length)||'index.html';
    if(!req.url.startsWith('/yinge/')||!Object.hasOwn(types,file)){res.writeHead(404);res.end();return;}
    res.writeHead(200,{'Content-Type':types[file]});
    res.end(readFileSync(resolve(root,file)));
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const p=await open(t,{url:'http://127.0.0.1:'+server.address().port+'/yinge/'});
  await p.waitForFunction(()=>navigator.serviceWorker.controller);
  await add(p,'#123456');
  await drag(p,75,50,270,135);
  await save(p);
  const files=await p.evaluate(async()=>{
    const key=(await caches.keys())[0];
    return (await (await caches.open(key)).keys()).map(r=>r.url.split('/').at(-1));
  });
  assert.deepEqual(files.sort(),['icon-192.png','icon-512.png','index.html','manifest.webmanifest']);
  await p.context().setOffline(true);
  await p.reload();
  assert.ok(await p.isVisible('#open'));
  await p.click('#demo');
  await save(p);
});
test('paste, copy and drop exchange only the checked PNG without using the system clipboard',async t=>{
  const p=await open(t);
  const secret=await fixture(p,'#173eea');
  await p.evaluate(b64=>{
    const raw=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));
    const dt=new DataTransfer();
    dt.items.add(new File([raw],'secret.png',{type:'image/png'}));
    document.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt}));
    Object.defineProperty(navigator,'clipboard',{value:{write:async items=>{
      const blob=await items[0].getType('image/png');
      window.copiedPng=Array.from(new Uint8Array(await blob.arrayBuffer()));
    }}});
  },secret.toString('base64'));
  await p.waitForSelector('#photo');
  await drag(p,70,50,280,135);
  const downloaded=await save(p);
  await p.click('#copy');
  await p.waitForFunction(()=>!!window.copiedPng);
  const clipboard=Buffer.from(await p.evaluate(()=>window.copiedPng));
  assert.ok(clipboard.equals(downloaded));
  assert.ok(!clipboard.equals(secret));
  await p.click('#closeImage');
  await p.click('#continueBtn');
  await p.waitForSelector('#empty');
  await p.evaluate(()=>{
    const dt=new DataTransfer();
    dt.items.add(new File([new Uint8Array(window.copiedPng)],'new.png',{type:'image/png'}));
    window.dispatchEvent(new DragEvent('drop',{dataTransfer:dt}));
  });
  await p.waitForSelector('#photo');
  assert.ok(await p.isDisabled('#save'));
});
test('large full-width selection crosses random byte batches and verification strips',async t=>{
  const p=await open(t);
  await p.evaluate(async()=>{
    const el=document.createElement('canvas');
    el.width=1280; el.height=960;
    const blob=await new Promise(done=>el.toBlob(done));
    const dt=new DataTransfer();
    dt.items.add(new File([blob],'large.png',{type:'image/png'}));
    window.dispatchEvent(new DragEvent('drop',{dataTransfer:dt}));
  });
  await p.waitForSelector('#photo');
  await p.click('[data-tool=row]');
  await p.locator('#size').press('Home');
  assert.equal(await p.inputValue('#size'),'4');
  const rect=await p.locator('#photo').boundingBox();
  await drag(p,10,1,30,rect.height-1);
  const a=await save(p);
  await p.click('#randomize');
  const b=await save(p);
  assert.ok(!a.equals(b));
  const bytes=await pixels(p,b);
  assert.equal(bytes.length,1280*960*4);
  for(let i=0;i<bytes.length;i+=4){
    assert.equal(bytes[i+3],255);
    assert.notEqual(bytes.readUInt32BE(i),0xffffffff);
  }
});
test('crop preserves every intersecting covered pixel, including a padding-only edge, and supports undo',async t=>{
  const p=await open(t);
  await add(p,'#000000');
  await p.click('#solid');
  await drag(p,80,60,260,130);
  const original=await save(p);
  await p.click('[data-tool=crop]');
  await drag(p,180,85,310,155);
  assert.equal(await p.textContent('#dimensions'),'130 × 70 px');
  const verify=async (w,h,mw,mh)=>{
    const px=await pixels(p,await save(p));
    assert.equal(px.length,w*h*4);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      assert.equal(px.readUInt32BE((y*w+x)*4),x<mw&&y<mh?0x16171bff:0xf0f8ffff);
    }
  };
  await verify(130,70,88,53);
  await p.click('#undo');
  assert.ok(original.equals(await save(p)));
  await p.click('#redo');
  await verify(130,70,88,53);
  await p.click('#undo');
  await p.click('[data-tool=crop]');
  await drag(p,263,90,300,140);
  await verify(37,50,5,48);
  await p.click('[data-tool=crop]');
  await drag(p,10,10,35,45);
  assert.ok(await p.isDisabled('#save'));
});
test('click-to-paste only reads on request, Enter copies checked PNG and failure warns about stale clipboard',async t=>{
  const p=await open(t);
  const image=await fixture(p,'#000000');
  await p.evaluate(bytes=>{
    window.reads=0;
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
      read:async()=>{
        window.reads++;
        return [new ClipboardItem({'image/png':new Blob([new Uint8Array(bytes)],{type:'image/png'})})];
      },
      write:async items=>{
        if(window.failCopy)throw Error();
        window.sent=Array.from(new Uint8Array(await (await items[0].getType('image/png')).arrayBuffer()));
      }
    }});
  },[...image]);
  assert.equal(await p.evaluate(()=>window.reads),0);
  await p.click('#paste');
  await p.waitForSelector('#photo');
  await drag(p,77,55,269,137);
  await p.keyboard.press('Enter');
  await p.waitForFunction(()=>!!window.sent);
  const png=await save(p);
  assert.ok(png.equals(Buffer.from(await p.evaluate(()=>window.sent))));
  assert.equal(await p.evaluate(()=>window.reads),1);
  await p.evaluate(()=>{window.failCopy=true;});
  await p.click('#copy');
  await p.waitForSelector('#result[open]');
  assert.match(await p.textContent('#result p'),/原图/);
});
test('window capture takes one synthetic frame, stops recording immediately, and never asks for audio',async t=>{
  const p=await open(t);
  await p.evaluate(()=>{
    const el=document.createElement('canvas');
    el.width=640;el.height=480;
    const g=el.getContext('2d');
    Object.defineProperty(navigator.mediaDevices,'getDisplayMedia',{value:async opts=>{
      window.withAudio=opts.audio;
      const stream=el.captureStream(10);
      window.track=stream.getVideoTracks()[0];
      g.fillStyle='#44cc99';g.fillRect(0,0,640,480);
      window.track.requestFrame();
      return stream;
    }});
  });
  await p.click('#capture');
  await p.waitForSelector('#photo');
  assert.equal(await p.evaluate(()=>window.track.readyState),'ended');
  assert.equal(await p.evaluate(()=>window.withAudio),false);
  assert.equal(await p.textContent('#dimensions'),'640 × 480 px');
  assert.deepEqual(await p.evaluate(()=>[...document.querySelector('#picture').getContext('2d').getImageData(14,14,1,1).data].slice(0,3).map(v=>Math.round(v/10))),[7,20,15]);
});
test('installed file handler and mobile share pass only a verified file to the system',async t=>{
  const p=await open(t,{touch:true});
  await p.addInitScript(()=>{
    Object.defineProperty(window,'launchQueue',{value:{setConsumer(fn){window.launchTest=fn;}}});
    Object.defineProperty(navigator,'canShare',{value:data=>data.files[0].type==='image/png'});
    Object.defineProperty(navigator,'share',{value:async data=>{
      window.sharedName=data.files[0].name;
      window.shared=Array.from(new Uint8Array(await data.files[0].arrayBuffer()));
    }});
  });
  await p.reload();
  const raw=await fixture(p,'#345678');
  await p.evaluate(bytes=>window.launchTest({files:[{getFile:async()=>new File([new Uint8Array(bytes)],'secret.png',{type:'image/png'})}]}),[...raw]);
  await p.waitForSelector('#photo');
  assert.ok(await p.isDisabled('#directShare'));
  await drag(p,30,30,240,140);
  await p.tap('#directShare');
  await p.waitForFunction(()=>!!window.shared);
  assert.equal(await p.evaluate(()=>window.sharedName),'redacted.png');
  const shared=Buffer.from(await p.evaluate(()=>window.shared));
  assert.ok(!shared.includes('private fixture'));
  await p.tap('#save');
  await p.waitForSelector('#result[open]');
  const download=p.waitForEvent('download');
  await p.tap('#download');
  assert.ok(shared.equals(readFileSync(await (await download).path())));
});
