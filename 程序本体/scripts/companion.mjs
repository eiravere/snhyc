import {mkdirSync,writeFileSync,readFileSync,existsSync,readdirSync,unlinkSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {profileDirectory,prepareSession,sessionCookie} from '../integrations/companion/session.mjs';
import {readCompanionRoom,fetchRank,saveCapture,summarize,reportCsv} from '../integrations/companion/collector.mjs';

const root=dirname(dirname(fileURLToPath(import.meta.url)));
const args=process.argv.slice(2),get=(key,fallback)=>{const index=args.indexOf(key);return index<0?fallback:args[index+1];};
const directory=resolve(get('--data-dir',join(process.env.DATA_DIR||join(root,'data'),'companion'))),profile=resolve(get('--profile',profileDirectory()));
const archive=join(directory,'sessions'),queue=join(directory,'pending');mkdirSync(archive,{recursive:true});mkdirSync(queue,{recursive:true});
const log=(message,extra={})=>console.log(JSON.stringify({time:new Date().toISOString(),message,...extra}));
const status=(state,extra={})=>writeFileSync(join(directory,'status.json'),JSON.stringify({state,updatedAt:Date.now(),...extra},null,2));
const help=`直播伴侣榜单自动采集\n首次授权（保留伴侣窗口）：node scripts/companion.mjs --connect\n复用伴侣本机会话（需已退出伴侣）：node scripts/companion.mjs --prepare\n持续监控：node scripts/companion.mjs --watch\n读取本场：node scripts/companion.mjs --once\n日期汇总：node scripts/companion.mjs --from 2026-12-01 --to 2026-12-07\n默认数据目录：data/companion；按开播日期（北京时间）归档，跨午夜不拆场。\n--connect 需要首次登录一次，且仅在真实榜单读取成功后保存加密授权。\n后续 --watch 无需点击榜单、截图或上传。登录到期需重新连接，不会伪造成功数据。`;

function enqueue(room){if(room.ended)writeFileSync(join(queue,room.roomId+'.json'),JSON.stringify(room));}
const pendingRooms=()=>readdirSync(queue).filter(n=>/^\d+\.json$/.test(n)).map(n=>JSON.parse(readFileSync(join(queue,n),'utf8')));
async function capture(room=readCompanionRoom(profile)){
  if(!room.ended){status('watching',{room});return log('正在直播／准备开播，等待下播后自动采集',{roomId:room.roomId,status:room.status});}
  enqueue(room);const cookie=sessionCookie(directory);
  const rank=await fetchRank(room,cookie);
  const saved=saveCapture(archive,room,rank);
  if(rank.complete&&existsSync(join(queue,room.roomId+'.json')))unlinkSync(join(queue,room.roomId+'.json'));
  status(rank.complete?'captured':'partial',{room,total:rank.total,received:rank.received,complete:rank.complete,capturedAt:saved.record.capturedAt,note:rank.note});
  log(saved.changed?'已保存本场榜单':'本场榜单无变化',{roomId:room.roomId,total:rank.total,received:rank.received,complete:rank.complete,...(saved.warning?{warning:saved.warning}:{})});
}

try{
  if(args.includes('--help')||!args.length){console.log(help);}
  else if(args.includes('--connect')){
    const room=readCompanionRoom(profile);enqueue(room);status('authorizing',{room});
    const {connectBrowser}=await import('../integrations/companion/connect.mjs');
    await connectBrowser(directory,room,log);status('ready',{room});
  }else if(args.includes('--prepare')){
    const result=prepareSession(profile,directory);status('ready',result);log('已连接加密登录状态，可以重新打开直播伴侣并启动持续监控',result);
  }else if(args.includes('--from')){
    const from=get('--from'),to=get('--to');
    const report=summarize(archive,from,to,{allowPartial:args.includes('--allow-partial')});
    const pending=pendingRooms().filter(r=>{const date=new Date(r.startedAt+28800000).toISOString().slice(0,10);return date>=from&&date<=to;});
    if(pending.length&&!args.includes('--allow-partial'))throw new Error(`所选日期还有 ${pending.length} 场采集未完成，请先处理采集错误；不会把缺失场次当作零贡献`);
    if(!report.sessionCount)throw new Error('所选日期没有已采集的榜单，不能导出空表冒充统计结果');
    report.partialCount+=pending.filter(p=>!report.sessions.some(s=>s.room.roomId===p.roomId)).length;
    const output=resolve(get('--out',join(directory,`贡献度-${from}-${to}.csv`)));
    writeFileSync(output,reportCsv(report));
    log('日期汇总已导出',{output,sessions:report.sessionCount,viewers:report.rows.length,partial:report.partialCount});
  }else if(args.includes('--once')){await capture();}
  else if(args.includes('--watch')){
    const lock=join(directory,'watcher.lock');
    // Exclusive creation prevents two collectors writing the same archive concurrently.
    try{writeFileSync(lock,String(process.pid),{flag:'wx'});}catch{
      const pid=Number(readFileSync(lock,'utf8'));let alive=false;
      if(Number.isSafeInteger(pid)&&pid>0)try{process.kill(pid,0);alive=true;}catch(error){if(error.code==='EPERM')alive=true;}
      if(alive)throw new Error('此数据目录已有采集器运行');
      writeFileSync(lock,String(process.pid));
    }
    let stopped=false,wake;
    const stop=()=>{stopped=true;wake?.();};process.on('SIGINT',stop);process.on('SIGTERM',stop);
    log('自动监控已启动：每 15 秒检查下播状态，榜单重试最多每 60 秒一次');
    const attempts=new Map();
    try{
      while(!stopped){
        try{
          const room=readCompanionRoom(profile);enqueue(room);
          if(!room.ended)status('watching',{room,pending:pendingRooms().length});
        }catch(error){status('error',{code:error.code||'ERROR',error:error.message});log('采集未完成',{code:error.code||'ERROR',error:error.message});}
        for(const room of pendingRooms()){
          if(stopped)break;
          if(Date.now()-(attempts.get(room.roomId)||0)<60000)continue;
          attempts.set(room.roomId,Date.now());
          try{await capture(room);}catch(error){status('error',{room,code:error.code||'ERROR',error:error.message});log('本场采集未完成，已保留重试队列',{roomId:room.roomId,code:error.code||'ERROR',error:error.message});}
        }
        if(!stopped)await new Promise(done=>{const timer=setTimeout(done,15000);wake=()=>{clearTimeout(timer);done();};});
      }
    }finally{if(existsSync(lock)&&readFileSync(lock,'utf8')===String(process.pid))unlinkSync(lock);status('stopped');}
  }else throw new Error('未知参数，运行 --help 查看用法');
}catch(error){status('error',{code:error.code||'ERROR',error:error.message});log('未完成',{code:error.code||'ERROR',error:error.message});process.exitCode=1;}
