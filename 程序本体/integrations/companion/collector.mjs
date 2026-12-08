import {readFileSync,mkdirSync,writeFileSync,renameSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';

export const RANK_ENDPOINT='https://webcast.amemv.com/webcast/data/api/v1/component/lego/webcast_api/data/room/detail/room_stats_top_list';
const fail=(message,code)=>Object.assign(new Error(message),{code});
const digits=v=>typeof v==='string'&&/^\d{1,25}$/.test(v);
export const chinaDate=timestamp=>new Date(timestamp+28800000).toISOString().slice(0,10);

export function readCompanionRoom(profile){
  const raw=JSON.parse(readFileSync(join(profile,'WBStore','roomStore.json'),'utf8')).roomStore;
  const room=raw?.settings;
  if(!digits(room?.id_str))throw fail('尚未找到直播伴侣的当前场次','ROOM_MISSING');
  const startedAt=Number(room.create_time)*1000;
  if(!Number.isSafeInteger(startedAt)||startedAt<=0)throw fail('缺少可靠的开播时间','ROOM_FORMAT');
  const owner=room.owner?.id_str||(typeof room.owner_user_id==='string'?room.owner_user_id:'');
  return {roomId:room.id_str,anchorId:owner,title:String(room.title||''),startedAt,
    endedAt:Number(room.finish_time)>0?Number(room.finish_time)*1000:null,
    ended:raw.status===4||room.status===4,status:raw.status};
}

// The native response may wrap the actual JSON inside data.data.
export function normalizeRankResponse(input){
  let payload=input;
  for(let depth=0;depth<6;depth++){
    if(typeof payload==='string'){try{payload=JSON.parse(payload);}catch{throw fail('榜单接口返回了非 JSON 数据','RESPONSE_FORMAT');}}
    if(!payload||typeof payload!=='object')break;
    if(payload.status_code!=null&&payload.status_code!==0){
      if([20003,8].includes(Number(payload.status_code)))throw fail('主播登录状态已失效，请重新连接；本次没有保存榜单','AUTH_EXPIRED');
      throw fail('抖音拒绝返回榜单，状态码 '+payload.status_code,'UPSTREAM_REJECTED');
    }
    if(payload.code!=null&&Number(payload.code)!==0)throw fail('抖音榜单业务状态码 '+payload.code,'UPSTREAM_REJECTED');
    if(Array.isArray(payload.series))return normalizeRows(payload);
    payload=payload.data;
  }
  throw fail('榜单接口格式发生变化，缺少 series 列表；没有保存为成功数据','RESPONSE_FORMAT');
}

function normalizeRows(payload){
  const total=typeof payload.total==='string'?Number(payload.total):payload.total;
  if(!Number.isSafeInteger(total)||total<0)throw fail('缺少可核对的榜单总人数','TOTAL_MISSING');
  const rows=[],seen=new Set();
  let unavailable=0;
  for(const row of payload.series){
    const uid=typeof row.userID==='string'?row.userID:row.user?.id_str;
    const value=typeof row.value==='string'?row.value:typeof row.value==='number'&&Number.isSafeInteger(row.value)?String(row.value):null;
    if(!digits(uid)||value===null||!/^\d+$/.test(value)){unavailable++;continue;}
    if(seen.has(uid))throw fail('榜单返回重复账号，无法确认完整性','DUPLICATE_USER');
    seen.add(uid);
    rows.push({uid,secUid:String(row.secUid||row.user?.sec_uid||''),nickname:String(row.nickname||row.user?.nickname||''),contribution:BigInt(value).toString()});
  }
  if(rows.length>total)throw fail('榜单人数与列表不一致','TOTAL_MISMATCH');
  const complete=unavailable===0&&rows.length===total;
  return {total,received:payload.series.length,unavailable,complete,rows,
    completeness:complete?'count-matched':'partial',
    note:complete?'返回条目数与接口总人数一致；尚需与主播页面核对统计口径':'列表少于总人数或存在无法识别的账号／数值，不作为完整榜单'};
}

export async function fetchRank(room,cookie,fetcher=fetch){
  const url=new URL(RANK_ENDPOINT);
  url.searchParams.set('rankType','3');url.searchParams.set('roomID',room.roomId);
  const response=await fetcher(url,{headers:{'x-sub-web-id':'1116','Cookie':cookie,'Accept':'application/json'},redirect:'error',signal:AbortSignal.timeout(20000)});
  if(!response.ok)throw fail('榜单接口 HTTP '+response.status,'HTTP_ERROR');
  const body=await response.text();
  if(body.length>8*1024*1024)throw fail('榜单响应超过大小限制','RESPONSE_SIZE');
  let data;try{data=JSON.parse(body);}catch{throw fail('抖音返回非 JSON 响应，可能需要重新登录','RESPONSE_FORMAT');}
  return normalizeRankResponse(data);
}

export function saveCapture(directory,room,rank,capturedAt=Date.now()){
  mkdirSync(directory,{recursive:true});
  if(!digits(room.roomId))throw fail('场次编号格式错误','ROOM_FORMAT');
  const record={version:1,source:'douyin-live-studio-end-rank',rankType:3,metric:'点赞送礼',
    room,capturedAt,date:chinaDate(room.startedAt),...rank};
  const digest=createHash('sha256').update(JSON.stringify({room:room.roomId,total:rank.total,rows:rank.rows,complete:rank.complete})).digest('hex');
  const path=join(directory,room.roomId+'.json');
  let old;try{old=JSON.parse(readFileSync(path,'utf8'));}catch{}
  if(old?.digest===digest)return {changed:false,record:old};
  // A later incomplete response must not erase a previously count-matched result.
  if(old?.complete&&!record.complete)return {changed:false,record:old,warning:'本次不完整响应已忽略，保留此前人数匹配的记录'};
  record.digest=digest;
  const temporary=path+'.'+process.pid+'.tmp';
  writeFileSync(temporary,JSON.stringify(record,null,2),{mode:0o600});renameSync(temporary,path);
  return {changed:true,record};
}

export function summarize(directory,from,to,{allowPartial=false}={}){
  for(const value of [from,to])if(!/^\d{4}-\d{2}-\d{2}$/.test(value)||Number.isNaN(Date.parse(value+'T00:00:00+08:00'))||chinaDate(Date.parse(value+'T00:00:00+08:00'))!==value)throw fail('日期应为有效的 YYYY-MM-DD','DATE_FORMAT');
  if(from>to)throw fail('开始日期不能晚于结束日期','DATE_FORMAT');
  const sessions=readdirSync(directory).filter(n=>/^\d+\.json$/.test(n)).map(n=>JSON.parse(readFileSync(join(directory,n),'utf8'))).filter(r=>r.date>=from&&r.date<=to);
  const partial=sessions.filter(s=>!s.complete);
  if(partial.length&&!allowPartial)throw fail(`所选日期有 ${partial.length} 场榜单不完整。修复后再汇总，或明确使用 --allow-partial 导出部分数据`,'INCOMPLETE');
  const viewers=new Map();
  for(const s of sessions)for(const row of s.rows){
    // Keep different streamers' viewers separate, even when their UID is identical.
    const key=s.room.anchorId+':'+row.uid;
    const item=viewers.get(key)||{anchorId:s.room.anchorId,uid:row.uid,nickname:row.nickname,contribution:0n,sessions:0};
    item.nickname=row.nickname||item.nickname;item.contribution+=BigInt(row.contribution);item.sessions++;viewers.set(key,item);
  }
  const rows=[...viewers.values()].sort((a,b)=>a.contribution===b.contribution?a.uid.localeCompare(b.uid):a.contribution>b.contribution?-1:1).map(r=>({...r,contribution:r.contribution.toString()}));
  return {from,to,sessionCount:sessions.length,partialCount:partial.length,rows,sessions};
}

const cell=value=>{let text=String(value??'');if(/^[\s]*[=+@\-\t\r]/.test(text))text="'"+text;return '"'+text.replaceAll('"','""')+'"';};
export function reportCsv(report){
  const rows=[['主播账号ID','观众账号ID','昵称','累计贡献度（点赞送礼）','场次数','数据范围'],...report.rows.map(r=>[r.anchorId,r.uid,r.nickname,r.contribution,r.sessions,report.partialCount?'包含不完整场次':'接口人数匹配'])];
  return '\ufeff'+rows.map(row=>row.map(cell).join(',')).join('\r\n');
}
