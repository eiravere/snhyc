import {openDialog} from './browser.js';
export function businessToday(timestamp=Date.now()) {
  const parts=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(timestamp);
  const get=key=>parts.find(part=>part.type===key).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}
export function validBirthday(value,today=businessToday()) {
  if(value==='')return true;
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const [year,month,day]=value.split('-').map(Number),leap=year%4===0&&(year%100!==0||year%400===0);
  return year>=1&&month>=1&&month<=12&&day>=1&&day<=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31][month-1]&&value<=today;
}
export const themeName=value=>['orange','purple','cyan','rose'].includes(value)?value:'purple';
export function passwordProblem(value) {
  return typeof value==='string'&&value.length>=8&&value.length<=32&&!/[^A-Za-z0-9]/.test(value)&&/[A-Za-z]/.test(value)&&/\d/.test(value)?'':'密码需为8到32位，至少包含1位字母和1位数字';
}
export function showConfirmation({title='请确认',message,confirmText='确认',danger=false}) {
  return new Promise(resolve=>{
    const dialog=document.createElement('dialog');dialog.className='confirmation-dialog';
    const heading=document.createElement('h2');heading.textContent=title;
    const copy=document.createElement('p');copy.textContent=message;
    const actions=document.createElement('div');actions.className='confirmation-actions';
    const cancel=document.createElement('button');cancel.type='button';cancel.className='button outline';cancel.textContent='取消';
    const accept=document.createElement('button');accept.type='button';accept.className='button '+(danger?'danger':'primary');accept.textContent=confirmText;
    let finished=false;const finish=value=>{if(finished)return;finished=true;dialog.close();dialog.remove();resolve(value);};
    cancel.addEventListener('click',()=>finish(false));accept.addEventListener('click',()=>finish(true));
    dialog.addEventListener('cancel',event=>{event.preventDefault();finish(false);});dialog.addEventListener('close',()=>finish(false));
    actions.append(cancel,accept);dialog.append(heading,copy,actions);document.body.append(dialog);openDialog(dialog);cancel.focus();
  });
}
