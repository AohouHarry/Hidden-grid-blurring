'use strict';
// Extension-only entry point. No content script or access to the page's DOM.
(async()=>{
  const token=location.hash.slice(1);
  if(!token)return;
  lock(true);
  try{
    const data=token==='unavailable'?null:await chrome.runtime.sendMessage({capture:token});
    if(!data?.startsWith('data:image/png;base64,'))throw Error();
    const raw=atob(data.slice(data.indexOf(',')+1));
    const bytes=new Uint8Array(raw.length);
    for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
    lock(false);
    await openFile(new Blob([bytes],{type:'image/png'}));
  }catch{
    toast('未能截取当前页，请在普通网页重试，或用系统截图后按 '+pasteKey+' 粘贴',true);
  }finally{
    history.replaceState(null,'',location.pathname);
    lock(false);
  }
})();
