import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync,existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {normalizeRankResponse,readCompanionRoom,saveCapture,summarize,reportCsv,fetchRank} from '../integrations/companion/collector.mjs';
import {prepareSession,sessionCookie} from '../integrations/companion/session.mjs';

const first={userID:'9999999999999999999',nickname:'完整昵称不会被省略',secUid:'MS4wTest',value:'9007199254740993'};
const room={roomId:'7716428862644620073',anchorId:'1234567890123456789',title:'测试直播',startedAt:Date.parse('2026-12-07T23:50:00+08:00'),ended:true};
function temporary(run){const base=resolve('.local');mkdirSync(base,{recursive:true});const dir=mkdtempSync(join(base,'companion-test-'));try{return run(dir);}finally{assert.ok(resolve(dir).startsWith(base+'\\')||resolve(dir).startsWith(base+'/'));rmSync(dir,{recursive:true,force:true});}}

test('原生嵌套响应提取完整昵称与64位数值，重复用户不被悄悄合并',()=>{
  const rank=normalizeRankResponse({status_code:0,data:{data:JSON.stringify({code:0,data:{total:1,series:[first]}})}});
  assert.equal(rank.complete,true);assert.equal(rank.rows[0].uid,first.userID);assert.equal(rank.rows[0].contribution,first.value);assert.equal(rank.rows[0].nickname,first.nickname);
  assert.throws(()=>normalizeRankResponse({total:2,series:[first,first]}),{code:'DUPLICATE_USER'});
});
test('未登录、接口变更、隐藏账号、不精确数值均不能伪装成完整榜单',()=>{
  assert.throws(()=>normalizeRankResponse({status_code:20003,data:{message:'Please login first'}}),{code:'AUTH_EXPIRED'});
  assert.throws(()=>normalizeRankResponse({code:0,data:{}}),{code:'RESPONSE_FORMAT'});
  assert.throws(()=>normalizeRankResponse({series:[]}),{code:'TOTAL_MISSING'});
  const partial=normalizeRankResponse({total:2,series:[first,{value:'1',nickname:'匿名'}]});assert.equal(partial.complete,false);assert.equal(partial.unavailable,1);
  const imprecise=normalizeRankResponse({total:1,series:[{...first,value:9007199254740993}]});assert.equal(imprecise.complete,false);
  assert.equal(normalizeRankResponse({total:0,series:[]}).complete,true);
});
test('本机场次读取使用字符串ID与下播状态，不依赖点击或屏幕坐标',()=>temporary(dir=>{
  mkdirSync(join(dir,'WBStore'));writeFileSync(join(dir,'WBStore','roomStore.json'),JSON.stringify({roomStore:{status:4,settings:{id_str:room.roomId,owner_user_id:room.anchorId,create_time:Math.floor(room.startedAt/1000)}}}));
  const current=readCompanionRoom(dir);assert.equal(current.ended,true);assert.equal(current.roomId,room.roomId);assert.equal(current.startedAt,room.startedAt);
}));
test('同场轮询覆盖不累加，重启重读不重复，后续不完整响应不会抹除已有数据',()=>temporary(dir=>{
  const rank=normalizeRankResponse({total:1,series:[first]});
  assert.equal(saveCapture(dir,room,rank).changed,true);assert.equal(saveCapture(dir,room,rank).changed,false);
  const partial=normalizeRankResponse({total:2,series:[first]});assert.equal(saveCapture(dir,room,partial).changed,false);
  const changed=normalizeRankResponse({total:1,series:[{...first,value:'10'}]});assert.equal(saveCapture(dir,room,changed).changed,true);
  const report=summarize(dir,'2026-12-07','2026-12-07');assert.equal(report.sessionCount,1);assert.equal(report.rows[0].contribution,'10');
}));
test('按北京时间开播日期汇总、跨午夜不拆场，跨主播隔离且保留大整数精度',()=>temporary(dir=>{
  const rank=normalizeRankResponse({total:1,series:[first]});saveCapture(dir,room,rank);
  saveCapture(dir,{...room,roomId:'7716428862644620074',startedAt:room.startedAt+60000},rank);
  saveCapture(dir,{...room,roomId:'7716428862644620075',anchorId:'another'},rank);
  const report=summarize(dir,'2026-12-07','2026-12-07');assert.equal(report.rows.length,2);assert.equal(report.rows[0].contribution,'18014398509481986');assert.equal(report.rows[0].sessions,2);
  assert.equal(summarize(dir,'2026-12-08','2026-12-08').sessionCount,0);
  assert.throws(()=>summarize(dir,'2026-02-30','2026-12-07'),{code:'DATE_FORMAT'});
}));
test('不完整场次默认阻止正式汇总，显式允许时导出标明部分数据并防止CSV公式执行',()=>temporary(dir=>{
  saveCapture(dir,room,normalizeRankResponse({total:2,series:[{...first,nickname:'=1+1'}]}));
  assert.throws(()=>summarize(dir,'2026-12-07','2026-12-07'),{code:'INCOMPLETE'});
  const report=summarize(dir,'2026-12-07','2026-12-07',{allowPartial:true}),csv=reportCsv(report);
  assert.equal(report.partialCount,1);assert.ok(csv.includes("'=1+1"));assert.ok(csv.includes('包含不完整场次'));
}));
test('网络调用仅访问已定位的只读榜单，拒绝跳转，登录失败不保存',async()=>{
  await assert.rejects(fetchRank(room,'secret',async(url,options)=>{
    assert.equal(url.hostname,'webcast.amemv.com');assert.equal(url.searchParams.get('roomID'),room.roomId);assert.equal(url.searchParams.get('rankType'),'3');assert.equal(options.redirect,'error');
    return new Response(JSON.stringify({status_code:20003}),{status:200});
  }),{code:'AUTH_EXPIRED'});
});
test('缺少授权时明确失败，首次连接临时文件失败后不残留',()=>temporary(dir=>{
  assert.throws(()=>sessionCookie(dir),{code:'AUTH_REQUIRED'});
  assert.throws(()=>sessionCookie(dir,'other.example'),{code:'AUTH_HOST'});
  assert.throws(()=>prepareSession(join(dir,'missing'),dir));assert.equal(existsSync(join(dir,'session.encrypted.json')),false);
}));
