// Browser helpers are also safe to import from Node; browser APIs are used only on calls.
export async function fetchTimed(url,options={},timeout=50000){
  const controller=typeof AbortController==='function'?new AbortController():null;
  let timer;
  const expired=new Promise((_,reject)=>{timer=setTimeout(()=>{if(controller)controller.abort();const error=new Error('连接超时，请检查网络后重试');error.name='TimeoutError';reject(error);},timeout);});
  try{return await Promise.race([fetch(url,{...options,...(controller?{signal:controller.signal}:{})}),expired]);}finally{clearTimeout(timer);}
}
export function requestKey(){
  const values=new Uint8Array(16);crypto.getRandomValues(values);values[6]=(values[6]&15)|64;values[8]=(values[8]&63)|128;
  return [...values].map(v=>('0'+v.toString(16)).slice(-2)).join('');
}
export function openDialog(dialog){
  if(typeof dialog.showModal==='function'){if(!dialog.open)dialog.showModal();return;}
  if(dialog.hasAttribute('open'))return;
  const previous=document.activeElement,backdrop=document.createElement('div');backdrop.className='dialog-fallback-backdrop';
  dialog.classList.add('dialog-fallback');dialog.setAttribute('role','dialog');dialog.setAttribute('aria-modal','true');
  if(!('open' in dialog))Object.defineProperty(dialog,'open',{configurable:true,get:()=>dialog.hasAttribute('open')});
  const keydown=event=>{
    if(event.key==='Escape'){const cancel=new Event('cancel',{cancelable:true});if(dialog.dispatchEvent(cancel))dialog.close();event.preventDefault();}
    if(event.key==='Tab'){
      const focusable=[...dialog.querySelectorAll('button:not([disabled]),input:not([disabled]),textarea:not([disabled]),select:not([disabled]),a[href]')].filter(n=>n.getClientRects().length);
      const first=focusable[0],last=focusable[focusable.length-1];if(!first){event.preventDefault();return;}
      if(event.shiftKey&&(document.activeElement===first||!dialog.contains(document.activeElement))){last.focus();event.preventDefault();}
      else if(!event.shiftKey&&(document.activeElement===last||!dialog.contains(document.activeElement))){first.focus();event.preventDefault();}
    }
  };
  dialog.close=()=>{if(!dialog.hasAttribute('open'))return;dialog.removeAttribute('open');backdrop.remove();document.removeEventListener('keydown',keydown,true);dialog.dispatchEvent(new Event('close'));if(previous&&previous.isConnected)previous.focus();};
  document.body.append(backdrop);dialog.setAttribute('open','');document.addEventListener('keydown',keydown,true);
  const focus=dialog.querySelector('button,input,textarea,select');if(focus)focus.focus();
}
