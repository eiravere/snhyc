import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import http from 'node:http';
import { makeCode, checkBioProof, passiveLampRecord } from '../integrations/lamp/verification.mjs';

const directory = mkdtempSync(resolve('.local/app-test-'));
const port=19386, base=`http://127.0.0.1:${port}`;
let child, db;
class Client {
  cookie='';csrf='';
  async call(path,input,headers={}) {
    const response=await fetch(base+path,{method:input===undefined?'GET':'POST',headers:{'X-App-Client':'shinian','X-CSRF-Token':this.csrf,...(this.cookie?{Cookie:this.cookie}:{}),...(input===undefined?{}:{'Content-Type':'application/json'}),...headers},...(input===undefined?{}:{body:JSON.stringify(input)})});
    const cookie=response.headers.get('set-cookie');if(cookie)this.cookie=cookie.split(';')[0];
    const value=await response.json();return {status:response.status,value};
  }
  async state(anchor=1){const result=await this.call(`/api/session?anchor=${anchor}`);this.csrf=result.value.csrf||'';return result.value;}
}
before(async()=>{
  child=spawn(process.execPath,['server.mjs'],{cwd:resolve('.'),env:{...process.env,DATA_DIR:directory,PORT:String(port),PUBLIC_ORIGIN:''},windowsHide:true,stdio:['ignore','pipe','pipe']});
  await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('测试服务未启动')),10000);child.once('error',reject);child.once('exit',()=>reject(new Error('测试服务提前退出')));child.stdout.on('data',chunk=>{if(String(chunk).includes('已启动')){clearTimeout(timer);resolve();}});});
  db=new DatabaseSync(join(directory,'shinian.sqlite'));
});
after(async()=>{
  if(child&&child.exitCode===null){const exited=once(child,'exit');child.kill();await exited;}
  db?.close();
  if(!resolve(directory).startsWith(resolve('.local')+'\\')&&!resolve(directory).startsWith(resolve('.local')+'/'))throw new Error('拒绝清理项目外目录');
  rmSync(directory,{recursive:true,force:true});
});
test('用户账号隔离、密码哈希、重新登录和联系方式保存',async()=>{
  const a=new Client(),b=new Client();
  assert.equal((await a.call('/api/register',{username:'test_fan_a',password:'testonlypassword'})).status,200);
  assert.equal((await b.call('/api/register',{username:'test_fan_b',password:'anothertestpassword'})).status,200);
  const initial=await a.state();await b.state();assert.equal(initial.binding,null);assert.equal(initial.lamp,null);
  const encoded=db.prepare('SELECT password_hash FROM users WHERE username=?').get('test_fan_a').password_hash;
  assert.ok(!encoded.includes('testonlypassword'));assert.match(encoded,/^[a-f0-9]+:[a-f0-9]+$/);
  assert.equal((await a.call('/api/profile',{nickname:'资料保存测试',gender:'不透露',birthday:'2000-01-01',bio:'测试签名',address:'仅用于自动检查的地址'})).status,200);
  assert.equal((await a.call('/api/contact',{email:'test@example.com',phone:''})).status,200);
  assert.equal((await b.state()).user.address,'');
  await a.call('/api/logout',{});
  assert.equal((await a.call('/api/login',{username:'test_fan_a',password:'incorrect-test-password'})).status,401);
  assert.equal((await a.call('/api/login',{username:'test_fan_a',password:'testonlypassword'})).status,200);
  assert.equal((await a.state()).user.nickname,'资料保存测试');
  assert.equal((await a.state()).user.email,'test@example.com');
});
test('服务端拒绝跨站、CSRF 错配、非法主机和未登录读取',async()=>{
  const client=new Client();assert.equal((await client.call('/api/state')).status,401);
  await client.call('/api/demo',{});await client.state();
  assert.equal((await client.call('/api/contact',{email:'',phone:''},{'X-CSRF-Token':'invalid'})).status,403);
  assert.equal((await client.call('/api/demo',{}, {Origin:'https://untrusted.invalid'})).status,403);
  const wrongHost=await new Promise((resolve,reject)=>{const request=http.get(base+'/api/session',{headers:{Host:'untrusted.invalid'}},response=>{response.resume();response.once('end',()=>resolve(response.statusCode));});request.once('error',reject);});
  assert.equal(wrongHost,403);
});
test('领取校验地址、等级、主播设置次数；重试不重复创建记录或提醒',async()=>{
  const a=new Client(),b=new Client();await a.call('/api/demo',{});await b.call('/api/demo',{});const snapshot=await a.state();await b.state();
  const key=randomUUID();
  const missing=await a.call('/api/claim',{giftId:1,requestKey:key});assert.equal(missing.status,409);assert.equal(missing.value.code,'ADDRESS_REQUIRED');
  await a.call('/api/profile',{nickname:'领取测试',address:'测试地址 A'});
  assert.equal((await a.call('/api/claim',{giftId:3,requestKey:randomUUID()})).status,409);
  assert.equal((await a.call('/api/claim',{giftId:1,requestKey:key})).status,200);
  assert.equal((await a.call('/api/claim',{giftId:1,requestKey:key})).status,200);
  let current=await a.state();assert.equal(current.gifts[0].claims.length,1);assert.equal(current.messages.length,1);assert.equal(current.gifts[0].status,'pending_ship');
  await a.call('/api/profile',{nickname:'领取测试',address:'测试地址 B'});
  assert.equal((await a.state()).gifts[0].claims[0].address_snapshot,'测试地址 A');
  assert.equal((await a.call('/api/claim',{giftId:1,requestKey:randomUUID()})).status,200);
  assert.equal((await a.call('/api/claim',{giftId:1,requestKey:randomUUID()})).status,409);
  current=await a.state();assert.equal(current.gifts[0].claims.length,2);assert.equal(current.messages.length,2);
  assert.equal((await b.state()).gifts[0].claims.length,0);
  assert.equal((await a.state(2)).gifts[0].claims.length,0);
  assert.equal(db.prepare('SELECT count(*) AS n FROM claims WHERE user_id=?').get(snapshot.user.id).n,2);
});
test('仅本人可以对待收货记录确认；消息无需邮箱，主播之间会话分开',async()=>{
  const a=new Client(),b=new Client();await a.call('/api/demo',{});await b.call('/api/demo',{});let current=await a.state();await b.state();
  await a.call('/api/profile',{nickname:'收货测试',address:'测试地址'});await a.call('/api/claim',{giftId:2,requestKey:randomUUID()});
  current=await a.state();const claimId=current.gifts.find(g=>g.id===2).claims[0].id;
  assert.equal((await a.call('/api/receive',{claimId})).status,409);
  // The future broadcaster side owns this transition. Only the isolated test DB
  // is changed here; the public user API exposes no shipping control.
  db.prepare("UPDATE claims SET status='pending_receive',shipped_at=? WHERE id=?").run(Date.now(),claimId);
  assert.equal((await b.call('/api/receive',{claimId})).status,409);
  assert.equal((await a.call('/api/receive',{claimId})).status,200);
  assert.equal((await a.state()).gifts.find(g=>g.id===2).status,'received');
  assert.equal((await a.call('/api/message',{anchorId:1,content:'无邮箱也能发站内信'})).status,200);
  assert.equal((await a.state()).user.email,'');
  assert.equal((await a.state()).messages.at(-1).content,'无邮箱也能发站内信');
  assert.equal((await a.state(2)).messages.length,0);
  assert.equal((await b.state()).messages.length,0);
});
test('随机码互不相同、过期及跨账号简介不能通过；模糊徽章不能形成灯牌记录',()=>{
  const codes=new Set(Array.from({length:100},makeCode));assert.equal(codes.size,100);
  const challenge={mode:'bio',status:'waiting',position:'start',secUid:'MS4wtest',url:'https://www.douyin.com/user/MS4wtest',code:makeCode(),expiresAt:Date.now()+10000};
  assert.equal(checkBioProof({challenge,profile:{secUid:'MS4wother',signature:challenge.code}}).accepted,false);
  assert.equal(checkBioProof({challenge:{...challenge,expiresAt:0},profile:{secUid:challenge.secUid,signature:challenge.code}}).accepted,false);
  assert.equal(checkBioProof({challenge,profile:{secUid:challenge.secUid,signature:'文字'+challenge.code}}).accepted,false);
  const proof=checkBioProof({challenge,profile:{secUid:challenge.secUid,nickname:'本人',signature:challenge.code}});assert.equal(proof.accepted,true);
  assert.equal(passiveLampRecord({binding:proof.binding,event:{user:{secUid:challenge.secUid},anchorConfirmed:false,anchorId:'123',roomId:'456',level:8}}),null);
});
