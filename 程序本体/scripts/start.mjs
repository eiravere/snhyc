import {spawn} from 'node:child_process';
import {mkdirSync,openSync,closeSync,readFileSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadRuntimeProfile} from './tunnel-config.mjs';

const root=dirname(dirname(fileURLToPath(import.meta.url))),local=join(process.env.SHINIAN_STATE_DIR||join(root,'.local'));
mkdirSync(local,{recursive:true});
const statePath=join(local,'running.json');
const profile=loadRuntimeProfile();const fixedOrigin=profile.fixedOrigin;
const alive=pid=>{if(!Number.isSafeInteger(pid)||pid<=0)return false;try{process.kill(pid,0);return true;}catch{return false;}};
function readState(){try{return JSON.parse(readFileSync(statePath,'utf8'));}catch{return null;}}
async function healthy(state){
  if(!state||state.status!=='running'||!state.instance||!alive(state.pid)||!alive(state.serverPid))return false;
  if(state.tunnelMode!=='local'&&(fixedOrigin ? state.url!==fixedOrigin||state.tunnelMode!=='portable'||!alive(state.tunnelPid) : state.tunnelMode==='windows-service'||!alive(state.tunnelPid)))return false;
  try{const response=await fetch(`http://127.0.0.1:${state.port||8080}/api/health`,{signal:AbortSignal.timeout(2500)});const result=await response.json();return result.ok&&result.service==='shinian'&&result.instance===state.instance;}catch{return false;}
}
function show(state){
  const url=new URL(state.url);if(state.tunnelMode!=='local'&&(url.protocol!=='https:'||(fixedOrigin ? url.origin!==fixedOrigin : !url.hostname.endsWith('.trycloudflare.com'))))throw new Error('运行记录中的地址无效');
  console.log(`\n服务器正在后台运行\n\n用户端地址：${url.origin}\n主播工作台：${url.origin}/anchor\n管理后台：${url.origin}/admin\n\n复制用户端地址发给参与内测的人。\n可以关闭这个提示窗口，服务器会继续在后台运行。\n停止服务器：双击 gh 文件夹中的“一键停止.cmd”。\n查看当前网址：再次双击“一键启动.cmd”，运行正常时不会重复启动。\n电脑仍需保持开机、联网，不要休眠。\n`);
}
try{
  let state=readState();if(await healthy(state)){show(state);}else{
    const logTag=Date.now(),output=join(local,`server-${logTag}.log`),errors=join(local,`server-${logTag}.error.log`);
    const out=openSync(output,'a'),err=openSync(errors,'a');let child;
    try{child=spawn(process.execPath,[join(root,'scripts','share.mjs')],{cwd:root,env:{...process.env},detached:true,windowsHide:true,stdio:['ignore',out,err]});}finally{closeSync(out);closeSync(err);}
    await new Promise((resolve,reject)=>{child.once('spawn',resolve);child.once('error',reject);});
    const pid=child.pid;child.unref();
    writeFileSync(join(local,'last-start.json'),JSON.stringify({pid,output,errors,startedAt:Date.now()},null,2));
    console.log(fixedOrigin?'正在启动正式域名后台，请稍候…':'正在独立启动后台和临时网址，请稍候…');
    const started=Date.now();let ready=false;
    while(Date.now()-started<110000){
      state=readState();if(state?.pid===pid&&await healthy(state)){show(state);ready=true;break;}
      if(!alive(pid)){
        let message='';try{message=readFileSync(errors,'utf8').trim().split(/\r?\n/).slice(-5).join('\n');}catch{}
        throw new Error(`后台启动未完成。\n${message}\n日志：${errors}`);
      }
      await new Promise(resolve=>setTimeout(resolve,600));
    }
    if(!ready)throw new Error(`等待启动超时，请检查网络。日志：${errors}`);
  }
}catch(error){console.error(error.message);process.exitCode=1;}
