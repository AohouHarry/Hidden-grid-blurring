'use strict';

// Screenshot bytes stay in the event worker until the editor consumes them.
// Use a random single-use reference in the fragment, never the PNG or page URL.
const pending = new Map();
const editor = chrome.runtime.getURL('editor.html');

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id:'visible', title:'截取当前网页并打码', contexts:['page','image','selection','link'],
      documentUrlPatterns:['http://*/*','https://*/*']
    });
    chrome.contextMenus.create({id:'empty',title:'打开隐格，粘贴截图或选择图片',contexts:['action']});
  });
});

async function isCurrent(tab) {
  const [current] = await chrome.tabs.query({windowId:tab.windowId,active:true});
  return current?.id===tab.id && current.url===tab.url;
}
async function capture(tab) {
  let token;
  try {
    if (!/^https?:\/\//i.test(tab?.url || '') || !await isCurrent(tab)) throw Error();
    const png = await chrome.tabs.captureVisibleTab(tab.windowId,{format:'png'});
    // Discard a frame if the user switched tabs or the page navigated.
    if (!await isCurrent(tab) || !png.startsWith('data:image/png;base64,')) throw Error();
    token = crypto.randomUUID();
    pending.set(token,{png,windowId:tab.windowId,expires:Date.now()+15000});
    setTimeout(()=>pending.delete(token),15000);
    await chrome.tabs.create({windowId:tab.windowId,openerTabId:tab.id,url:editor+'#'+token});
  } catch {
    if(token) pending.delete(token);
    await chrome.tabs.create({url:editor+'#unavailable'});
  }
}
chrome.runtime.onMessage.addListener((request,sender,reply)=>{
  const token=request?.capture;
  const item=pending.get(token);
  if(!item || sender.id!==chrome.runtime.id || sender.frameId!==0 ||
     sender.url?.split('#')[0]!==editor || sender.tab?.windowId!==item.windowId ||
     Date.now()>item.expires) {
    reply(null);
    return;
  }
  pending.delete(token);
  reply(item.png);
});
chrome.action.onClicked.addListener(capture);
chrome.contextMenus.onClicked.addListener((info,tab)=>{
  if(info.menuItemId==='visible')capture(tab);
  if(info.menuItemId==='empty')chrome.tabs.create({url:editor});
});
chrome.commands.onCommand.addListener(async name=>{
  if(name==='open-editor'){
    const tab=await chrome.tabs.create({url:editor});
    await chrome.windows.update(tab.windowId,{focused:true});
  }
});
