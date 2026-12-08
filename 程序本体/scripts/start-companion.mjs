import {spawn} from 'node:child_process';
import {mkdirSync,openSync,closeSync,readFileSync,existsSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=dirname(dirname(fileURLToPath(import.meta.url))),directory=join(process.env.DATA_DIR||join(root,'data'),'companion');
mkdirSync(directory,{recursive:true});
const lock=join(directory,'watcher.lock');let alive=false;
try{const pid=Number(readFileSync(lock,'utf8'));if(Number.isSafeInteger(pid)&&pid>0){try{process.kill(pid,0);alive=true;}catch(error){if(error.code==='EPERM')alive=true;}}}catch{}
if(alive){console.log('自动计票已在后台运行，无需重复启动。');}
else if(!existsSync(join(directory,'session.encrypted.json'))){console.error('尚未完成首次连接。请先运行“首次连接计票.cmd”。');process.exitCode=1;}
else{
  const log=openSync(join(directory,'collector.log'),'a');let child;
  try{child=spawn(process.execPath,[join(root,'scripts','companion.mjs'),'--watch'],{cwd:root,detached:true,windowsHide:true,stdio:['ignore',log,log]});}finally{closeSync(log);}
  await new Promise((done,reject)=>{child.once('spawn',done);child.once('error',reject);});
  writeFileSync(join(directory,'process.json'),JSON.stringify({pid:child.pid,startedAt:Date.now(),script:join(root,'scripts','companion.mjs')}));child.unref();
  console.log('自动计票已在后台启动，可以关闭此窗口。数据保存在 data/companion。');
}
