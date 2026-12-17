// Run only with Playwright's dedicated Chromium and an empty temporary profile.
const {chromium}=require('playwright');
const {resolve}=require('node:path');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createServer}=require('node:http');
const {readFileSync}=require('node:fs');
test('toolbar captures the visible test page once, without network or persistent image storage',async t=>{
  const path=resolve(__dirname,'../extension');
  const manifest=JSON.parse(readFileSync(path+'/manifest.json'));
  assert.deepEqual(manifest.permissions.sort(),['activeTab','contextMenus']);
  assert.ok(!manifest.content_scripts&&!manifest.host_permissions);
  const server=createServer((req,res)=>{
    res.writeHead(200,{'Content-Type':'text/html'});
    res.end('<body style="background:#ec5544"><h1>Sample tab</h1><p>synthetic test content</p></body>');
  });
  await new Promise(done=>server.listen(0,'127.0.0.1',done));
  t.after(()=>server.close());
  const context=await chromium.launchPersistentContext('',{
    channel:'chromium',chromiumSandbox:true,headless:true,viewport:{width:1180,height:760},
    args:['--disable-extensions-except='+path,'--load-extension='+path,'--enable-unsafe-extension-debugging']
  });
  t.after(()=>context.close());
  context.setDefaultTimeout(7000);
  const worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker');
  const id=new URL(worker.url()).hostname;
  const commands=await worker.evaluate(()=>chrome.commands.getAll());
  assert.ok(commands.find(c=>c.name==='_execute_action')?.shortcut);
  const tab=context.pages()[0];
  await tab.goto('http://127.0.0.1:'+server.address().port+'/');
  await tab.bringToFront();
  await tab.screenshot();
  const cdp=await context.browser().newBrowserCDPSession();
  const {targetInfos}=await cdp.send('Target.getTargets',{filter:[{type:'tab'}]});
  const targetInfo=targetInfos.find(target=>target.url===tab.url());
  assert.ok(targetInfo);
  const requests=[];
  context.on('request',req=>{if(req.url().startsWith('http'))requests.push(req.url());});
  const ready=context.waitForEvent('page');
  await cdp.send('Extensions.triggerAction',{id,targetId:targetInfo.targetId});
  const editor=await ready;
  editor.on('pageerror',e=>console.log('editor page error',e.message));
  await editor.waitForSelector('#photo').catch(async err=>{
    console.log('editor',editor.url().split('#')[0],await editor.textContent('#toast'));
    throw err;
  });
  assert.equal(await editor.textContent('#dimensions'),'1180 × 760 px');
  assert.equal(await worker.evaluate(()=>pending.size),0);
  assert.equal(await editor.evaluate(()=>location.hash),'');
  assert.equal(await editor.evaluate(()=>localStorage.length+sessionStorage.length),0);
  assert.deepEqual(await editor.evaluate(()=>[...document.querySelector('#picture').getContext('2d').getImageData(450,450,1,1).data]),[236,85,68,255]);
  const rect=await editor.locator('#photo').boundingBox();
  await editor.mouse.move(rect.x+6,rect.y+6);
  await editor.mouse.down();
  await editor.mouse.move(rect.x+200,rect.y+90);
  await editor.mouse.up();
  const download=editor.waitForEvent('download');
  await editor.click('#save');
  assert.equal((await download).suggestedFilename(),'redacted.png');
  await editor.reload();
  await editor.waitForSelector('#empty');
  assert.ok(await editor.isDisabled('#save'));
  assert.deepEqual(requests,[]);
});
