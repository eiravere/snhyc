import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {spawn,execFileSync} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {once} from 'node:events';
import {scryptSync} from 'node:crypto';
import {businessToday,validBirthday,themeName} from '../web/shared.js';
import {allPermissions} from '../access.mjs';
import {avatarTarget,copyProfileAvatar} from '../integrations/lamp/avatar.mjs';
import {createMediaStore} from '../media.mjs';
import {openDatabase} from '../db.mjs';
const directory=mkdtempSync(resolve('.local/upgrade-test-')),port=19388,base=`http://127.0.0.1:${port}`;
const picture='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lT8AAAAASUVORK5CYII=';
let child,db,owner,manager,member,clientId=0;
class Client{
  cookie='';csrf='';ip='192.0.2.'+(++clientId);
  async raw(path,input,extra={}){const response=await fetch(base+path,{method:input===undefined?'GET':'POST',headers:{'X-App-Client':'shinian','X-CSRF-Token':this.csrf,'CF-Connecting-IP':this.ip,...(this.cookie?{Cookie:this.cookie}:{}),...(input===undefined?{}:{'Content-Type':'application/json'}),...extra},...(input===undefined?{}:{body:JSON.stringify(input)})});const cookie=response.headers.get('set-cookie');if(cookie)this.cookie=cookie.split(';')[0];return response;}
  async call(path,input,extra){const response=await this.raw(path,input,extra);return {status:response.status,value:await response.json()};}
  async state(anchor){const {value}=await this.call('/api/session'+(anchor===undefined?'':'?anchor='+anchor));this.csrf=value.csrf||'';return value;}
  async login(username,password='averylongtestpassphrase'){const response=await this.call('/api/login',{username,password});assert.equal(response.status,200);return this.state();}
}
before(async()=>{
  child=spawn(process.execPath,['server.mjs'],{cwd:resolve('.'),env:{...process.env,DATA_DIR:directory,PORT:String(port),PUBLIC_ORIGIN:'https://test.invalid'},windowsHide:true,stdio:['ignore','pipe','pipe']});
  await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('测试服务未启动')),10000);child.once('error',reject);child.once('exit',()=>reject(new Error('测试服务退出')));child.stdout.on('data',data=>{if(String(data).includes('已启动')){clearTimeout(timer);resolve();}});});
  db=new DatabaseSync(join(directory,'shinian.sqlite'));
  owner=new Client();manager=new Client();member=new Client();
  for(const [client,username]of [[owner,'founder_owner'],[manager,'delegate_manager'],[member,'ordinary_member']])assert.equal((await client.call('/api/register',{username,password:'averylongtestpassphrase'})).status,200);
  execFileSync(process.execPath,['scripts/set-founder.mjs','founder_owner'],{env:{...process.env,DATA_DIR:directory},windowsHide:true});
  await owner.login('founder_owner');await manager.state();await member.state();
});
after(async()=>{if(child&&child.exitCode===null){const exited=once(child,'exit');child.kill();await exited;}db?.close();if(!resolve(directory).startsWith(resolve('.local')+'\\')&&!resolve(directory).startsWith(resolve('.local')+'/'))throw new Error('不清理工作区外目录');rmSync(directory,{recursive:true,force:true});});

test('创始人可任命、修改权限及撤销管理员；权限在接口逐项生效',async()=>{
  const founder=(await owner.state()).user;assert.equal(founder.role,'founder');assert.equal(founder.permissions.length,allPermissions.length);
  const target=(await manager.state()).user.id;
  assert.equal((await owner.call('/api/admin/administrator/save',{userId:target,permissions:['users.write']})).status,400);
  assert.equal((await owner.call('/api/admin/administrator/save',{userId:target,permissions:['founder.manage']})).status,400);
  assert.equal((await owner.call('/api/admin/administrator/save',{userId:target,permissions:['users.read']})).status,200);
  assert.equal((await manager.call('/api/admin/users')).status,401);
  let state=await manager.login('delegate_manager');assert.equal(state.user.role,'admin');assert.deepEqual(state.user.permissions,['users.read']);
  assert.equal((await manager.call('/api/admin/users')).status,200);
  assert.equal((await manager.call('/api/admin/gifts')).status,403);
  assert.equal((await manager.call('/api/admin/claims')).status,403);
  assert.equal((await manager.call('/api/admin/user/save',{id:(await member.state()).user.id,nickname:'越权修改'})).status,403);
  assert.equal((await manager.call('/api/admin/user?id='+founder.id)).status,403);
  const overview=(await manager.call('/api/admin/overview')).value;assert.equal(overview.counts.gifts,null);assert.equal(overview.counts.pendingShip,null);
  assert.equal((await owner.call('/api/admin/administrator/save',{userId:target,permissions:allPermissions})).status,200);
  await manager.login('delegate_manager');
  for(const route of ['administrators','administrator/candidate?username=ordinary_member'])assert.equal((await manager.call('/api/admin/'+route)).status,403);
  assert.equal((await manager.call('/api/admin/administrator/save',{userId:target,permissions:allPermissions})).status,403);
  assert.equal((await manager.call('/api/admin/administrator/revoke',{userId:founder.id})).status,403);
  assert.equal((await manager.call('/api/admin/user/save',{id:founder.id,nickname:'试图改创始人'})).status,403);
  assert.equal((await manager.call('/api/admin/user/status',{id:founder.id,status:'disabled'})).status,403);
  assert.equal((await owner.call('/api/admin/administrator/revoke',{userId:founder.id})).status,409);
  assert.equal((await owner.call('/api/admin/administrator/revoke',{userId:target})).status,200);
  assert.equal((await manager.call('/api/admin/users')).status,401);
  state=await manager.login('delegate_manager');assert.equal(state.user.role,'user');assert.equal((await manager.call('/api/admin/users')).status,403);
});
test('设置密码限 8–32 位数字字母；旧密码可登录；改密撤销其他会话并保留数据',async()=>{
  const client=new Client();
  for(const password of ['Ab12345','A'.repeat(33),'Abc1234!','abcd efgh','密码Abc12345','Ａbc123456','Abc12345\n','']){
    const rejected=await client.call('/api/register',{username:'invalid_candidate',password});
    assert.equal(rejected.status,400);assert.equal(rejected.value.error,'密码设置不规范，请重新设置');
  }
  for(const [index,password] of ['12345678','abcdefgh','ABCDEFGH','Ab12'.repeat(8)].entries())assert.equal((await new Client().call('/api/register',{username:'valid_candidate_'+index,password})).status,200);
  db.prepare('INSERT INTO users(username,password_hash,nickname,created_at) VALUES (?,?,?,?)').run('legacy_member','salt:'+scryptSync('12345678','salt',64).toString('hex'),'旧账号',Date.now());
  const a=new Client(),b=new Client();await a.login('legacy_member','12345678');await b.login('legacy_member','12345678');
  await a.call('/api/profile',{nickname:'旧账号',address:'保留的测试地址'});
  const invalidChange=await a.call('/api/password',{currentPassword:'12345678',newPassword:'Abc1234!'});assert.equal(invalidChange.status,400);assert.equal(invalidChange.value.error,'密码设置不规范，请重新设置');
  assert.equal((await a.call('/api/password',{currentPassword:'wrong',newPassword:'abrandnewsafepassphrase'})).status,400);
  assert.equal((await a.call('/api/password',{currentPassword:'12345678',newPassword:'abrandnewsafepassphrase'})).status,200);
  assert.equal((await a.state()).user.address,'保留的测试地址');assert.equal((await b.call('/api/state')).status,401);
  assert.equal((await b.call('/api/login',{username:'legacy_member',password:'12345678'})).status,401);
  await b.login('legacy_member','abrandnewsafepassphrase');
});
test('管理登录错误文案和状态一致，不透露普通账号或不存在账号身份',async()=>{
  const client=new Client();
  const ordinary=await client.call('/api/admin/login',{username:'ordinary_member',password:'averylongtestpassphrase'});
  const missing=await client.call('/api/admin/login',{username:'not_exist_account',password:'averylongtestpassphrase'});
  const incorrect=await client.call('/api/admin/login',{username:'founder_owner',password:'incorrect-long-passphrase'});
  assert.equal(ordinary.status,401);assert.deepEqual(ordinary,missing);assert.deepEqual(missing,incorrect);
});
test('生日按北京时间并严格校验日历；主播偏好按账号保存，不接受乱码参数',async()=>{
  assert.equal(businessToday(Date.parse('2026-12-05T16:01:00Z')),'2026-12-06');
  assert.equal(validBirthday('2024-02-29','2026-12-06'),true);assert.equal(validBirthday('2026-02-31','2026-12-06'),false);assert.equal(validBirthday('2026-12-07','2026-12-06'),false);
  assert.equal(themeName('purple" onmouseover="x'),'purple');
  assert.equal((await member.call('/api/profile',{nickname:'测试',birthday:'2026-02-31'})).status,400);
  assert.equal((await owner.call('/api/admin/user/save',{id:(await member.state()).user.id,nickname:'测试',birthday:'2026-02-31'})).status,400);
  await member.call('/api/preference',{anchorId:2});assert.equal((await member.state()).anchorId,2);assert.equal((await manager.state()).anchorId,1);
  const another=new Client();await another.login('ordinary_member');assert.equal((await another.state()).anchorId,2);
  assert.equal((await member.call('/api/session?anchor=abc')).status,400);
});
test('图片从数据迁移为受控地址，支持缓存，API 不重复携带 base64',async()=>{
  const id=(await member.state()).user.id;db.prepare('UPDATE users SET avatar=? WHERE id=?').run(picture,id);
  const store=createMediaStore(directory);store.migrate(db);
  const user=(await member.state()).user;assert.match(user.avatar,/^\/media\/[a-f0-9]{64}\.png$/);assert.equal(typeof user.is_demo,'boolean');
  const image=await member.raw(user.avatar);assert.equal(image.status,200);assert.match(image.headers.get('cache-control'),/private.*immutable/);const etag=image.headers.get('etag');await image.arrayBuffer();
  assert.equal((await member.raw(user.avatar,undefined,{'If-None-Match':etag})).status,304);
  const outsider=new Client();assert.equal((await outsider.raw(user.avatar)).status,401);
  assert.equal((await member.call('/api/avatar',{image:'data:image/png;base64,ZmFrZQ=='})).status,400);
  assert.ok(!JSON.stringify(await member.state()).includes('data:image/'));
});
test('状态轮询返回变化分组及新消息，未变时 304；历史消息按当前账号分页',async()=>{
  const state=await member.state(2),id=state.user.id;
  for(let index=0;index<65;index++)db.prepare("INSERT INTO messages(user_id,anchor_id,sender,content,created_at) VALUES (?,2,'anchor',?,?)").run(id,'消息 '+index,Date.now());
  const bootstrap=await member.state(2);assert.equal(bootstrap.messages.length,50);assert.equal(bootstrap.hasOlderMessages,true);
  const older=(await member.call('/api/messages?anchor=2&before='+bootstrap.messages[0].id)).value;assert.equal(older.items.length,15);assert.equal(older.hasOlder,false);
  const first=await member.raw('/api/updates?anchor=2&after='+bootstrap.messages.at(-1).id);const tag=first.headers.get('etag'),snapshot=await first.json();assert.ok(snapshot.patch.user);
  const v=Buffer.from(JSON.stringify(snapshot.versions)).toString('base64url'),path='/api/updates?anchor=2&after='+bootstrap.messages.at(-1).id+'&v='+v;
  assert.equal((await member.raw(path,undefined,{'If-None-Match':tag})).status,304);
  await member.call('/api/message',{anchorId:2,content:'最新消息'});
  const changed=(await member.call(path,undefined,{'If-None-Match':tag})).value;assert.equal(changed.patch.user,undefined);assert.equal(changed.patch.gifts,undefined);assert.equal(changed.messages.length,1);assert.equal(changed.messages[0].content,'最新消息');
  assert.equal((await manager.call('/api/messages?anchor=2&before=999999')).value.items.length,0);
});
test('抖音头像只接受允许的 CDN，每次重定向复核来源，下载失败不伪造结果',async()=>{
  assert.equal(avatarTarget('https://p3.douyinpic.com/avatar.png').hostname,'p3.douyinpic.com');
  for(const url of ['http://p3.douyinpic.com/a','https://douyinpic.com.evil.invalid/a','https://127.0.0.1/a','https://user@p3.douyinpic.com/a'])assert.throws(()=>avatarTarget(url));
  const store=createMediaStore(directory);
  const saved=await copyProfileAvatar('https://p3.douyinpic.com/a',store.put,{fetcher:async()=>new Response(Buffer.from(picture.split(',')[1],'base64'),{headers:{'content-type':'image/png'}})});assert.match(saved,/^\/media\//);
  await assert.rejects(copyProfileAvatar('https://p3.douyinpic.com/a',store.put,{fetcher:async()=>new Response(null,{status:302,headers:{location:'https://127.0.0.1/a'}})}));
  assert.equal(await copyProfileAvatar('',store.put),'');
});

async function deletionFixture(){
  const client=new Client(),username='delete_fixture_'+clientId;
  assert.equal((await client.call('/api/register',{username,password:'Fixture123456'})).status,200);
  const userId=(await client.state()).user.id;
  const anchorId=Number(db.prepare("INSERT INTO anchors(name,is_demo) VALUES ('删除测试主播',1)").run().lastInsertRowid);
  const gifts=[],claims=[];
  for(let index=0;index<2;index++){
    const gift=Number(db.prepare('INSERT INTO gifts(anchor_id,name,description,level,image) VALUES (?,?,?,?,?)').run(anchorId,'删除测试礼物'+index,'测试',1,'/assets/cup.svg').lastInsertRowid);gifts.push(gift);
    const claim=Number(db.prepare("INSERT INTO claims(user_id,gift_id,anchor_id,gift_name,gift_image,address_snapshot,status,request_key,created_at) VALUES (?,?,?,?,?,?,'pending_ship',?,?)").run(userId,gift,anchorId,'删除测试礼物'+index,'/assets/cup.svg','测试地址','fixture'+index,Date.now()).lastInsertRowid);claims.push(claim);
    db.prepare("INSERT INTO messages(user_id,anchor_id,sender,content,created_at,claim_id) VALUES (?,?,'system','领取通知',?,?)").run(userId,anchorId,Date.now(),claim);
  }
  db.prepare("INSERT INTO messages(user_id,anchor_id,sender,content,created_at) VALUES (?,?,'user','保留独立聊天',?)").run(userId,anchorId,Date.now());
  db.prepare("INSERT INTO lamps VALUES (?,?,'fixture',8,?,'demo','{}')").run(userId,anchorId,Date.now());
  db.prepare("INSERT INTO bindings VALUES (?,'fixture','','测试','https://www.douyin.com/user/fixture',?)").run(userId,Date.now());
  db.prepare('INSERT INTO user_preferences VALUES (?,?)').run(userId,anchorId);
  return {client,userId,anchorId,gifts,claims};
}
async function remove(client,type,id){const preview=await client.call('/api/admin/'+type+'/delete-preview?id='+id);assert.equal(preview.status,200);return client.call('/api/admin/'+type+'/delete',{id,confirm:true,version:preview.value.version});}

test('删除需独立授权，创始人和管理账号受保护；删除确认防止范围变化',async()=>{
  const fixture=await deletionFixture();
  assert.equal((await member.call('/api/admin/user/delete-preview?id='+fixture.userId)).status,403);
  const managerId=(await manager.state()).user.id;
  assert.equal((await owner.call('/api/admin/administrator/save',{userId:managerId,permissions:['users.delete']})).status,400);
  await owner.call('/api/admin/administrator/save',{userId:managerId,permissions:['users.read']});await manager.login('delegate_manager');
  assert.equal((await manager.call('/api/admin/user/delete-preview?id='+fixture.userId)).status,403);
  await owner.call('/api/admin/administrator/save',{userId:managerId,permissions:['users.read','users.delete']});await manager.login('delegate_manager');
  assert.equal((await manager.call('/api/admin/user/delete-preview?id='+(await owner.state()).user.id)).status,403);
  assert.equal((await owner.call('/api/admin/user/delete-preview?id='+managerId)).status,409);
  const preview=(await owner.call('/api/admin/gift/delete-preview?id='+fixture.gifts[0])).value;
  assert.equal((await owner.call('/api/admin/gift/delete',{id:fixture.gifts[0],version:preview.version})).status,409);
  db.prepare("UPDATE claims SET status='pending_receive' WHERE id=?").run(fixture.claims[0]);
  assert.equal((await owner.call('/api/admin/gift/delete',{id:fixture.gifts[0],confirm:true,version:preview.version})).status,409);
  assert.ok(db.prepare('SELECT id FROM gifts WHERE id=?').get(fixture.gifts[0]));
  assert.equal((await remove(manager,'user',fixture.userId)).status,200);
  assert.equal((await fixture.client.call('/api/state')).status,401);
  for(const table of ['claims','messages','bindings','lamps','user_preferences','sessions'])assert.equal(db.prepare(`SELECT count(*) AS n FROM ${table} WHERE user_id=?`).get(fixture.userId).n,0);
  assert.ok(db.prepare('SELECT id FROM anchors WHERE id=?').get(fixture.anchorId));
});

test('礼物删除仅清理关联领取通知，其他礼物和独立聊天不受影响',async()=>{
  const fixture=await deletionFixture(),preview=(await owner.call('/api/admin/gift/delete-preview?id='+fixture.gifts[0])).value;
  const media=createMediaStore(directory),uniqueImage=media.put('data:image/png;base64,'+Buffer.concat([Buffer.from(picture.split(',')[1],'base64'),Buffer.from('fixture'+fixture.userId)]).toString('base64'));
  for(const giftId of fixture.gifts)db.prepare('UPDATE gifts SET image=? WHERE id=?').run(uniqueImage,giftId);
  assert.equal(preview.counts.claims,1);assert.equal(preview.counts.messages,1);assert.equal(preview.counts.pending,1);
  assert.equal((await remove(owner,'gift',fixture.gifts[0])).status,200);
  assert.equal(db.prepare('SELECT id FROM claims WHERE id=?').get(fixture.claims[0]),undefined);
  assert.equal(db.prepare('SELECT count(*) AS n FROM messages WHERE claim_id=?').get(fixture.claims[0]).n,0);
  assert.ok(db.prepare('SELECT id FROM claims WHERE id=?').get(fixture.claims[1]));
  assert.equal(db.prepare('SELECT count(*) AS n FROM messages WHERE user_id=?').get(fixture.userId).n,2);
  assert.equal((await fixture.client.state(fixture.anchorId)).gifts.length,1);
  assert.ok(media.read(uniqueImage));
  assert.equal((await remove(owner,'gift',fixture.gifts[1])).status,200);assert.equal(media.read(uniqueImage),null);
  assert.equal((await owner.call('/api/admin/gift/delete',{id:fixture.gifts[0],confirm:true,version:preview.version})).status,404);
});

test('旧领取和发货站内信补建关联，普通聊天不因提及单号而被关联',()=>{
  const path=join(directory,'legacy-message-migration');let legacy=openDatabase(path);
  const userId=Number(legacy.prepare("INSERT INTO users(username,password_hash,nickname,created_at) VALUES ('migration','disabled','测试',1)").run().lastInsertRowid);
  const claimId=Number(legacy.prepare("INSERT INTO claims(user_id,gift_id,anchor_id,gift_name,gift_image,address_snapshot,status,request_key,created_at) VALUES (?,1,1,'礼物','/assets/cup.svg','测试','pending_ship','migration',1)").run(userId).lastInsertRowid);
  legacy.exec('ALTER TABLE messages DROP COLUMN claim_id');
  const insert=legacy.prepare('INSERT INTO messages(user_id,anchor_id,sender,content,created_at) VALUES (?,1,?,?,1)');
  insert.run(userId,'system',`测试领取了「礼物」，领取单 #${claimId}。请主播安排发货，具体时间由主播决定。`);
  insert.run(userId,'system',`领取单 #${claimId}「礼物」已确认发货。收到礼物后，请在领取记录中点击确认收货。`);
  insert.run(userId,'user',`领取单 #${claimId}「礼物」聊天中的单号`);
  legacy.close();legacy=openDatabase(path);
  try{assert.deepEqual(legacy.prepare('SELECT claim_id FROM messages ORDER BY id').all().map(m=>m.claim_id),[claimId,claimId,null]);}finally{legacy.close();}
});

test('删除主播清空关联资料与偏好；删除全部主播后重新打开数据库不生成演示数据',async()=>{
  const fixture=await deletionFixture();
  assert.equal((await remove(owner,'anchor',fixture.anchorId)).status,200);
  for(const table of ['claims','messages','gifts','lamps','user_preferences'])assert.equal(db.prepare(`SELECT count(*) AS n FROM ${table} WHERE anchor_id=?`).get(fixture.anchorId).n,0);
  assert.ok(db.prepare('SELECT id FROM users WHERE id=?').get(fixture.userId));
  for(const anchor of db.prepare('SELECT id FROM anchors').all())assert.equal((await remove(owner,'anchor',anchor.id)).status,200);
  const reopened=openDatabase(directory);try{assert.equal(reopened.prepare('SELECT count(*) AS n FROM anchors').get().n,0);}finally{reopened.close();}
  assert.equal((await member.state()).anchor.id,0);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  assert.ok(db.prepare("SELECT id FROM admin_audit WHERE action='delete'").get());
});
