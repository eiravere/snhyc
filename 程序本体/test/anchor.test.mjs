import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {assertRoomOwnership,requireAnchorBinding} from '../anchor.mjs';

const directory=mkdtempSync(resolve('.local/anchor-test-')),base='http://127.0.0.1:19389';
let child,db,a,b,helper,fan,other,ids={};
class Client{
  cookie='';csrf='';id=0;
  async raw(path,input,headers={}){const r=await fetch(base+path,{method:input===undefined?'GET':'POST',headers:{'X-App-Client':'shinian','X-CSRF-Token':this.csrf,...(this.cookie?{Cookie:this.cookie}:{}),...(input===undefined?{}:{'Content-Type':'application/json'}),...headers},...(input===undefined?{}:{body:JSON.stringify(input)})});const cookie=r.headers.get('set-cookie');if(cookie)this.cookie=cookie.split(';')[0];return r;}
  async call(path,input,headers){const r=await this.raw(path,input,headers);return {status:r.status,value:await r.json()};}
  async register(name){assert.equal((await this.call('/api/register',{username:name,password:'AnchorTest123'})).status,200);const s=(await this.call('/api/session')).value;this.csrf=s.csrf;this.id=s.user.id;return this;}
  anchor(path,input,anchorId=1){return this.call('/api/anchor/'+path+(input===undefined?'?anchor='+anchorId:''),input===undefined?undefined:{...input,anchorId});}
  claim(giftId,extra={}){return this.call('/api/claim',{giftId,requestKey:randomUUID(),...extra});}
}
before(async()=>{
  child=spawn(process.execPath,['server.mjs'],{cwd:resolve('.'),env:{...process.env,DATA_DIR:directory,PORT:'19389',PUBLIC_ORIGIN:''},windowsHide:true,stdio:['ignore','pipe','pipe']});
  await new Promise((done,reject)=>{const t=setTimeout(()=>reject(new Error('主播测试服务未启动')),10000);child.once('error',reject);child.once('exit',()=>reject(new Error('主播服务提前退出')));child.stdout.on('data',data=>{if(String(data).includes('已启动')){clearTimeout(t);done();}});});
  db=new DatabaseSync(join(directory,'shinian.sqlite'));db.exec('PRAGMA foreign_keys=ON;PRAGMA busy_timeout=5000');
  const clients=[];for(const name of ['anchor_owner_a','anchor_owner_b','anchor_helper','anchor_fan','anchor_other'])clients.push(await new Client().register(name));[a,b,helper,fan,other]=clients;
  db.prepare('UPDATE anchors SET owner_user_id=?,is_demo=0 WHERE id=1').run(a.id);db.prepare('UPDATE anchors SET owner_user_id=?,is_demo=0 WHERE id=2').run(b.id);
  for(const c of [fan,other])db.prepare('INSERT OR REPLACE INTO lamps VALUES (?,?,?,?,?,?,?)').run(c.id,1,'test-only-'+c.id,15,Date.now(),'test-only','{}');
});
after(async()=>{if(child&&child.exitCode===null){const exit=once(child,'exit');child.kill();await exit;}db?.close();const target=resolve(directory);assert.ok(target.startsWith(resolve('.local')+'\\')||target.startsWith(resolve('.local')+'/'));rmSync(target,{recursive:true,force:true});});

test('主播身份归属精确比较字符串账号，不能用昵称或有精度损失的数字冒认',()=>{
  const binding={secUid:'MS4wSELF',uid:'9999999999999999999'};
  assert.doesNotThrow(()=>assertRoomOwnership(binding,{secUid:'MS4wSELF',anchorId:'9999999999999999999'}));
  assert.doesNotThrow(()=>assertRoomOwnership(binding,{secUid:'',anchorId:binding.uid}));
  assert.throws(()=>assertRoomOwnership(binding,{secUid:'MS4wOTHER',anchorId:binding.uid}));
  assert.throws(()=>assertRoomOwnership(binding,{secUid:'',anchorId:9999999999999999999}));
  assert.throws(()=>assertRoomOwnership({secUid:'MS4wSELF',uid:''},{secUid:'',anchorId:''}));
});
test('主播认证复用长期有效的已有绑定，无需重新验证简介，未绑定仍被阻止',async()=>{
  const old={secUid:'MS4wExistingOwner',uid:'1234567890123456789',verifiedAt:Date.UTC(2020,0,1)};
  assert.equal(requireAnchorBinding(old),old);
  assert.doesNotThrow(()=>assertRoomOwnership(requireAnchorBinding(old),{secUid:old.secUid,anchorId:old.uid}));
  assert.throws(()=>requireAnchorBinding(null),{status:409});
  assert.throws(()=>assertRoomOwnership(requireAnchorBinding(old),{secUid:'MS4wAnother',anchorId:'123456789'}),{status:403});
  assert.equal((await helper.anchor('enroll',{live_url:'not-a-link'})).status,409);
  db.prepare('INSERT OR REPLACE INTO bindings VALUES (?,?,?,?,?,?)').run(helper.id,old.secUid,old.uid,'已有绑定','https://www.douyin.com/user/'+old.secUid,old.verifiedAt);
  const response=await helper.anchor('enroll',{live_url:'not-a-link'});assert.notEqual(response.status,409);assert.ok(!JSON.stringify(response.value).includes('重新验证'));
  db.prepare('DELETE FROM bindings WHERE user_id=?').run(helper.id);
});
test('主播权限逐主播隔离；同一小管理员可分别授权，不能升级成平台管理员',async()=>{
  assert.equal((await fan.anchor('overview')).status,403);
  assert.equal((await a.anchor('overview',undefined,2)).status,403);
  assert.equal((await a.anchor('member/save',{username:'anchor_helper',permissions:['fans.read','claims.read']})).status,200);
  assert.equal((await b.anchor('member/save',{username:'anchor_helper',permissions:['messages']},2)).status,200);
  assert.equal((await helper.anchor('fans')).status,200);assert.equal((await helper.anchor('fans',undefined,2)).status,403);
  assert.equal((await helper.anchor('member/save',{username:'anchor_fan',permissions:[]})).status,403);
  assert.equal((await helper.call('/api/admin/users')).status,403);
  assert.equal((await a.anchor('member/save',{username:'anchor_fan',permissions:['addresses.read']})).status,400);
  assert.equal((await a.anchor('profile',{name:'CSRF',banners:[]},1)).status,200);
  assert.equal((await a.call('/api/anchor/profile',{anchorId:1,name:'非法',banners:[]},{'X-CSRF-Token':'bad'})).status,403);
});
test('默认一次、上限可调、累计次数不随时间与升级重置；历史规则保留',async()=>{
  const g=await a.anchor('gift/save',{name:'累计回馈',description:'第一版',level:10,image:'/assets/box.svg'});assert.equal(g.status,200);ids.physical=g.value.id;
  assert.equal(db.prepare('SELECT max_claims FROM gifts WHERE id=?').get(ids.physical).max_claims,1);
  assert.equal((await fan.claim(ids.physical)).status,409);
  await fan.call('/api/profile',{nickname:'真实粉丝',address:'私密地址，不应出现在小管理员响应里'});
  const first=await fan.claim(ids.physical);assert.equal(first.status,200);ids.first=first.value.claimId;
  assert.equal((await fan.claim(ids.physical)).status,409);
  db.prepare('UPDATE claims SET created_at=? WHERE id=?').run(Date.UTC(2000,0,1),ids.first);db.prepare('UPDATE lamps SET level=25 WHERE user_id=? AND anchor_id=1').run(fan.id);
  assert.equal((await fan.claim(ids.physical)).status,409);
  assert.equal((await a.anchor('gift/save',{id:ids.physical,name:'累计回馈新名称',description:'第二版',level:10,max_claims:2,image:'/assets/box.svg'})).status,200);
  assert.equal((await fan.claim(ids.physical)).status,200);assert.equal((await fan.claim(ids.physical)).status,409);
  const c=db.prepare('SELECT * FROM claims WHERE id=?').get(ids.first);assert.equal(c.level_snapshot,15);assert.equal(c.gift_name,'累计回馈');assert.equal(JSON.parse(c.rules_snapshot).description,'第一版');
  assert.equal((await fan.call('/api/session?anchor=1')).value.gifts.find(g=>g.id===ids.physical).remaining,0);
});
test('手动审核、补充、修改地址、发货锁定与确认收货；内部备注保密',async()=>{
  const actions=(action,extra={})=>a.anchor('claim/action',{ids:[ids.first],action,...extra});
  assert.equal((await actions('ship')).status,409);
  assert.equal((await actions('supplement',{note:'请补充门牌号',internal_note:'内部秘密备注'})).status,200);
  assert.equal((await fan.call('/api/claim/edit',{claimId:ids.first,address:'补全后的私密地址'})).status,200);
  assert.equal(db.prepare('SELECT workflow FROM claims WHERE id=?').get(ids.first).workflow,'pending_review');
  assert.equal((await actions('approve')).status,200);
  assert.equal((await fan.call('/api/claim/edit',{claimId:ids.first,address:'待发货仍可修改'})).status,200);
  assert.equal((await actions('ship',{courier:'测试快递',tracking:'TEST123'})).status,200);
  assert.equal((await fan.call('/api/claim/edit',{claimId:ids.first,address:'已发货不可修改'})).status,409);
  assert.equal((await fan.call('/api/claim/cancel',{claimId:ids.first})).status,409);
  assert.equal((await other.call('/api/receive',{claimId:ids.first})).status,409);
  assert.equal((await fan.call('/api/receive',{claimId:ids.first})).status,200);
  const state=await fan.call('/api/session?anchor=1');assert.ok(!JSON.stringify(state.value).includes('内部秘密备注'));
  const limited=await helper.anchor('claims');assert.equal(limited.status,200);assert.ok(!JSON.stringify(limited.value).includes('私密地址'));assert.ok(!JSON.stringify(limited.value).includes('待发货仍可修改'));
  assert.equal((await helper.anchor('export')).status,403);
  assert.equal((await other.call('/api/claim/events?claim='+ids.first)).status,404);
});
test('并发抢最后库存只成功一份；取消返还库存和累计名额，重复请求幂等',async()=>{
  const g=(await a.anchor('gift/save',{name:'最后一份',description:'库存',level:1,stock:1})).value.id;
  await other.call('/api/profile',{nickname:'另一粉丝',address:'测试地址'});
  const attempts=await Promise.all([fan.claim(g),other.claim(g)]);assert.equal(attempts.filter(r=>r.status===200).length,1);assert.equal(attempts.filter(r=>r.status===409).length,1);
  const index=attempts.findIndex(r=>r.status===200),client=[fan,other][index],claimId=attempts[index].value.claimId;
  assert.equal((await client.call('/api/claim/cancel',{claimId})).status,200);
  const requestKey=randomUUID();assert.equal((await client.claim(g,{requestKey})).status,200);assert.equal((await client.claim(g,{requestKey})).status,200);
  assert.equal(db.prepare("SELECT count(*) n FROM claims WHERE gift_id=? AND workflow<>'cancelled'").get(g).n,1);
  assert.equal((await client.claim(ids.physical,{requestKey})).status,409);
});
test('电子资料无需地址，下载需本人已领取；重复下载不耗次数且保留原文件版本',async()=>{
  const file=await a.anchor('file',{name:'壁纸.txt',data:Buffer.from('原始电子资料').toString('base64')});assert.equal(file.status,200);
  const g=(await a.anchor('gift/save',{name:'壁纸',kind:'digital',level:10,file_id:file.value.id})).value.id;
  await other.call('/api/profile',{nickname:'无地址粉丝',address:''});const result=await other.claim(g);assert.equal(result.status,200);const claimId=result.value.claimId;
  const response=await other.raw('/api/download?claim='+claimId);assert.equal(response.status,200);assert.equal(await response.text(),'原始电子资料');assert.match(response.headers.get('content-disposition'),/attachment/);
  assert.equal((await fan.raw('/api/download?claim='+claimId)).status,403);
  const replacement=(await a.anchor('file',{name:'新版.txt',data:Buffer.from('新版本').toString('base64')})).value.id;
  assert.equal((await a.anchor('gift/save',{id:g,name:'壁纸',kind:'digital',level:10,file_id:replacement})).status,200);
  assert.equal(await(await other.raw('/api/download?claim='+claimId)).text(),'原始电子资料');
  assert.equal((await other.claim(g)).status,409);assert.equal(db.prepare('SELECT count(*) n FROM claims WHERE user_id=? AND gift_id=?').get(other.id,g).n,1);
  assert.equal((await b.anchor('gift/save',{name:'盗用资料',kind:'digital',level:1,file_id:file.value.id},2)).status,400);
  assert.equal((await a.anchor('file',{name:'evil.html',data:Buffer.from('<script>bad</script>').toString('base64')})).status,400);
});
test('规则开关、暂停、指定等级、有效期、粉丝限制与跨主播批量操作均服务端校验',async()=>{
  const g=(await a.anchor('gift/save',{name:'仅10级',level:10,exact_level:true})).value.id;assert.equal((await fan.claim(g)).status,409);
  assert.equal((await a.anchor('fan/save',{userId:fan.id,note:'只限本主播',blocked:true,reason:'测试异常'})).status,200);assert.equal((await fan.claim(2)).status,409);
  assert.equal((await a.anchor('fan/save',{userId:fan.id,blocked:false})).status,200);
  assert.equal((await a.anchor('profile',{name:'测试主播',banners:[],paused:true,pause_reason:'制作中'})).status,200);assert.equal((await fan.claim(2)).status,409);
  await a.anchor('profile',{name:'测试主播',banners:[],verification_ttl:1});db.prepare('UPDATE lamps SET updated_at=? WHERE user_id=? AND anchor_id=1').run(Date.now()-7200000,fan.id);assert.equal((await fan.claim(2)).status,409);
  await a.anchor('profile',{name:'测试主播',banners:[],verification_ttl:0});
  const before=db.prepare('SELECT workflow FROM claims WHERE id=?').get(ids.first).workflow;
  assert.equal((await a.anchor('claim/action',{ids:[ids.first,999999],action:'abnormal',note:'原子操作'})).status,404);assert.equal(db.prepare('SELECT workflow FROM claims WHERE id=?').get(ids.first).workflow,before);
  assert.equal((await b.anchor('claim/action',{ids:[ids.first],action:'abnormal',note:'越权'},2)).status,404);
  assert.equal((await a.anchor('member/remove',{username:'anchor_helper'})).status,200);assert.equal((await helper.anchor('claims')).status,403);assert.equal((await helper.anchor('messages',undefined,2)).status,200);
  assert.equal((await b.anchor('message',{userId:fan.id,content:'跨主播会话'},2)).status,404);
  assert.equal(db.prepare('PRAGMA foreign_key_check').all().length,0);
});
test('分享二维码在本地生成，普通用户不能获取主播管理接口',async()=>{
  const qr=await a.raw('/api/anchor/qr?anchor=1');assert.equal(qr.status,200);assert.equal(qr.headers.get('content-type'),'image/png');assert.equal(Buffer.from(await qr.arrayBuffer()).subarray(1,4).toString(),'PNG');
  assert.equal((await fan.raw('/api/anchor/qr?anchor=1')).status,403);
});
test('同一绑定抖音账号换平台账号后仍计入累计领取次数',async()=>{
  const gift=(await a.anchor('gift/save',{name:'绑定账号累计次数',kind:'digital',level:1,file_id:db.prepare('SELECT id FROM anchor_files WHERE anchor_id=1 LIMIT 1').get().id})).value.id;
  const sec='MS4wQuotaIdentity';db.prepare('INSERT OR REPLACE INTO bindings VALUES (?,?,?,?,?,?)').run(fan.id,sec,'','测试身份','https://www.douyin.com/user/'+sec,Date.now());
  const c=await fan.claim(gift);assert.equal(c.status,200);db.prepare('DELETE FROM bindings WHERE user_id=?').run(fan.id);
  db.prepare('INSERT OR REPLACE INTO bindings VALUES (?,?,?,?,?,?)').run(other.id,sec,'','测试身份','https://www.douyin.com/user/'+sec,Date.now());
  assert.equal((await other.claim(gift)).status,409);
  assert.equal((await other.call('/api/session?anchor=1')).value.gifts.find(g=>g.id===gift).remaining,0);
});
test('定制内容可上传并向对应申请交付文件，粉丝接收后确认完成',async()=>{
  const gift=(await a.anchor('gift/save',{name:'定制回馈',kind:'custom',level:1})).value.id;
  const result=await other.claim(gift,{requirements:'定制测试要求'});assert.equal(result.status,200);const claimId=result.value.claimId;
  assert.equal((await a.anchor('claim/action',{ids:[claimId],action:'approve'})).status,200);
  const file=await a.anchor('delivery/file',{name:'定制作品.txt',data:Buffer.from('仅该申请可下载的作品').toString('base64')});assert.equal(file.status,200);
  assert.equal((await a.anchor('claim/action',{ids:[claimId],action:'ship',file_id:file.value.id,note:'定制作品已交付'})).status,200);
  const response=await other.raw('/api/download?claim='+claimId);assert.equal(response.status,200);assert.equal(await response.text(),'仅该申请可下载的作品');assert.equal((await fan.raw('/api/download?claim='+claimId)).status,403);
  assert.equal((await other.call('/api/receive',{claimId})).status,200);
});
