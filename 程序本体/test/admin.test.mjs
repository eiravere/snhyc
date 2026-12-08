import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
import {scryptSync,randomUUID} from 'node:crypto';

const directory=mkdtempSync(resolve('.local/admin-test-')),port=19387,base=`http://127.0.0.1:${port}`;
let child,db,admin,ordinary;
class Client{
  cookie='';csrf='';
  async call(path,input){const res=await fetch(base+path,{method:input===undefined?'GET':'POST',headers:{'X-App-Client':'shinian','X-CSRF-Token':this.csrf,...(this.cookie?{Cookie:this.cookie}:{}),...(input===undefined?{}:{'Content-Type':'application/json'})},...(input===undefined?{}:{body:JSON.stringify(input)})});const cookie=res.headers.get('set-cookie');if(cookie)this.cookie=cookie.split(';')[0];return {status:res.status,value:await res.json()};}
  async state(anchor=1){const {value}=await this.call('/api/session?anchor='+anchor);this.csrf=value.csrf||'';return value;}
}
before(async()=>{
  // Reproduce the old production schema and a pre-existing ordinary "admin".
  const legacy=new DatabaseSync(join(directory,'shinian.sqlite'));
  legacy.exec("CREATE TABLE users(id INTEGER PRIMARY KEY,username TEXT NOT NULL UNIQUE,password_hash TEXT NOT NULL,nickname TEXT NOT NULL DEFAULT '',gender TEXT NOT NULL DEFAULT '',birthday TEXT NOT NULL DEFAULT '',bio TEXT NOT NULL DEFAULT '',address TEXT NOT NULL DEFAULT '',email TEXT NOT NULL DEFAULT '',phone TEXT NOT NULL DEFAULT '',avatar TEXT NOT NULL DEFAULT '',is_demo INTEGER NOT NULL DEFAULT 0,created_at INTEGER NOT NULL)");
  legacy.prepare('INSERT INTO users(username,password_hash,nickname,created_at) VALUES (?,?,?,?)').run('admin','test-salt:'+scryptSync('legacy-test-password','test-salt',64).toString('hex'),'旧普通账号',Date.now());legacy.close();
  child=spawn(process.execPath,['server.mjs'],{cwd:resolve('.'),env:{...process.env,DATA_DIR:directory,PORT:String(port),PUBLIC_ORIGIN:''},windowsHide:true,stdio:['ignore','pipe','pipe']});
  await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('测试后台未启动')),10000);child.once('error',reject);child.once('exit',()=>reject(new Error('测试后台提前退出')));child.stdout.on('data',chunk=>{if(String(chunk).includes('已启动')){clearTimeout(timer);resolve();}});});
  db=new DatabaseSync(join(directory,'shinian.sqlite'));
  admin=new Client();ordinary=new Client();
  assert.equal((await admin.call('/api/register',{username:'test_owner',password:'ownertestpassword'})).status,200);
  execFileSync(process.execPath,['scripts/grant-admin.mjs','test_owner'],{env:{...process.env,DATA_DIR:directory},windowsHide:true});
  assert.equal((await admin.call('/api/admin/login',{username:'test_owner',password:'ownertestpassword'})).status,200);await admin.state();
  await ordinary.call('/api/register',{username:'ordinary_fan',password:'ordinarytestpassword'});await ordinary.state();
});
after(async()=>{if(child&&child.exitCode===null){const exited=once(child,'exit');child.kill();await exited;}db?.close();if(!resolve(directory).startsWith(resolve('.local')+'\\')&&!resolve(directory).startsWith(resolve('.local')+'/'))throw new Error('临时目录超出工作区');rmSync(directory,{recursive:true,force:true});});

test('旧 admin 名称不升级权限；管理员登录只接受明确授权账号',async()=>{
  assert.equal(db.prepare('SELECT role FROM users WHERE username=?').get('admin').role,'user');
  const legacy=new Client();assert.equal((await legacy.call('/api/login',{username:'admin',password:'legacy-test-password'})).status,200);
  assert.equal((await legacy.state()).user.role,'user');
  assert.equal((await legacy.call('/api/admin/overview')).status,403);
  assert.equal((await legacy.call('/api/admin/login',{username:'admin',password:'legacy-test-password'})).status,401);
  assert.equal((await admin.state()).user.role,'admin');
});
test('注册保留名称与伪造角色被拒绝，普通用户无法读写任何管理接口',async()=>{
  const client=new Client();
  assert.equal((await client.call('/api/register',{username:'administrator',password:'notarealpassword'})).status,400);
  assert.equal((await client.call('/api/register',{username:'admin_123',password:'notarealpassword'})).status,400);
  assert.equal((await client.call('/api/register',{username:'role_injection',password:'notarealpassword',role:'admin'})).status,403);
  assert.equal((await ordinary.call('/api/profile',{nickname:'试图提权',role:'admin'})).status,403);
  for(const route of ['overview','users','user?id=1','anchors','gifts','claims','audit'])assert.equal((await ordinary.call('/api/admin/'+route)).status,403);
  for(const route of ['user/save','user/status','anchor/save','anchor/status','gift/save','gift/status','claim/ship'])assert.equal((await ordinary.call('/api/admin/'+route,{id:1,role:'admin'})).status,403);
  assert.equal((await admin.call('/api/admin/user/save',{id:1,role:'admin'})).status,403);
});
test('用户管理不暴露密码；停用会撤销会话，管理员不能在网页中停用',async()=>{
  const list=await admin.call('/api/admin/users');assert.equal(list.status,200);assert.ok(list.value.items.length>=3);
  assert.ok(!JSON.stringify(list.value).includes('password_hash'));
  const state=await ordinary.state(),id=state.user.id;
  const detail=await admin.call('/api/admin/user?id='+id);assert.ok(!JSON.stringify(detail.value).includes('password'));
  assert.equal((await admin.call('/api/admin/user/save',{id,nickname:'已管理的昵称',gender:'不透露',address:'管理端测试地址',email:'sample@example.com',phone:''})).status,200);
  assert.equal((await ordinary.state()).user.nickname,'已管理的昵称');
  assert.equal((await admin.call('/api/admin/user/status',{id,status:'disabled'})).status,200);
  assert.equal((await ordinary.call('/api/state')).status,401);
  assert.equal((await ordinary.call('/api/login',{username:'ordinary_fan',password:'ordinarytestpassword'})).status,401);
  const ownerId=(await admin.state()).user.id;
  assert.equal((await admin.call('/api/admin/user/status',{id:ownerId,status:'disabled'})).status,409);
  await admin.call('/api/admin/user/status',{id,status:'active'});
  await ordinary.call('/api/login',{username:'ordinary_fan',password:'ordinarytestpassword'});await ordinary.state();
});
test('主播礼物管理、图片、下架保留历史、发货提醒与本人确认收货',async()=>{
  const anchorResponse=await admin.call('/api/admin/anchor/save',{name:'测试主播',intro:'仅测试',live_url:'https://live.douyin.com/123456789',banner:'',active:true});
  assert.equal(anchorResponse.status,200);const anchorId=anchorResponse.value.id;
  const picture='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lT8AAAAASUVORK5CYII=';
  assert.equal((await admin.call('/api/admin/anchor/save',{id:anchorId,name:'测试主播',intro:'已更新',live_url:'https://live.douyin.com/123456789',banner:picture,active:true})).status,200);
  const banner=(await ordinary.state(anchorId)).anchor.banner;assert.match(banner,/^\/media\/[a-f0-9]{64}\.png$/);
  const image=await fetch(base+banner,{headers:{Cookie:ordinary.cookie}});assert.equal(image.status,200);assert.equal(Buffer.from(await image.arrayBuffer()).toString('base64'),picture.split(',')[1]);
  const giftResponse=await admin.call('/api/admin/gift/save',{anchor_id:anchorId,name:'管理测试礼物',description:'测试简介',level:5,max_claims:2,image:picture,active:true});
  assert.equal(giftResponse.status,200);const giftId=giftResponse.value.id;
  assert.equal((await admin.call('/api/admin/gift/save',{anchor_id:anchorId,name:'无效礼物',description:'测试',level:0,max_claims:1,image:picture})).status,400);
  const userId=(await ordinary.state()).user.id;
  db.prepare('INSERT OR REPLACE INTO lamps VALUES (?,?,?,?,?,?,?)').run(userId,anchorId,'MS4wfixture',8,Date.now(),'douyin-websocket-passive','{}');
  assert.equal((await ordinary.call('/api/claim',{giftId,requestKey:randomUUID()})).status,200);
  let state=await ordinary.state(anchorId);const claim=state.claims.find(item=>item.gift_id===giftId);assert.ok(claim);
  await admin.call('/api/admin/gift/save',{id:giftId,anchor_id:anchorId,name:'修改后的礼物',description:'更新简介',level:5,max_claims:2,image:picture,active:false});
  state=await ordinary.state(anchorId);assert.equal(state.gifts.length,0);assert.equal(state.claims.find(item=>item.id===claim.id).gift_name,'管理测试礼物');
  assert.equal((await ordinary.call('/api/claim',{giftId,requestKey:randomUUID()})).status,404);
  assert.equal((await admin.call('/api/admin/claim/ship',{id:claim.id})).status,200);
  assert.equal((await admin.call('/api/admin/claim/ship',{id:claim.id})).status,409);
  state=await ordinary.state(anchorId);assert.equal(state.claims.find(item=>item.id===claim.id).status,'pending_receive');assert.match(state.messages.at(-1).content,/已确认发货/);
  assert.equal((await admin.call('/api/receive',{claimId:claim.id})).status,409);
  assert.equal((await ordinary.call('/api/receive',{claimId:claim.id})).status,200);
  assert.equal((await ordinary.state(anchorId)).claims.find(item=>item.id===claim.id).status,'received');
  const audit=await admin.call('/api/admin/audit');assert.ok(audit.value.items.some(item=>item.action==='ship'&&item.entity_id===claim.id));
});
test('主播停用阻止新领取且保留历史；全部停用时用户页面仍有有效空状态',async()=>{
  const all=(await admin.call('/api/admin/anchors')).value.items;
  for(const anchor of all)assert.equal((await admin.call('/api/admin/anchor/status',{id:anchor.id,active:false})).status,200);
  const state=await ordinary.state();assert.equal(state.anchors.length,0);assert.equal(state.anchor.id,0);assert.ok(state.claims.length>0);
  assert.equal((await ordinary.call('/api/lamp/start',{anchorId:all[0].id})).status,400);
});
