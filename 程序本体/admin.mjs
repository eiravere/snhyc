import {transaction} from './db.mjs';
import {douyinUrl} from './integrations/lamp/douyin.mjs';
import {accessFor,isManager,permissionDefinitions,validatePermissions} from './access.mjs';
import {validBirthday} from './web/shared.js';
import {deletionPreview,deleteData} from './deletion.mjs';

const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const text=(value,max=200)=>{if(typeof value!=='string'||value.trim().length>max)throw fail('内容格式或长度不正确');return value.trim();};
const integer=(value,min=1,max=Number.MAX_SAFE_INTEGER)=>{const result=Number(value);if(!Number.isSafeInteger(result)||result<min||result>max)throw fail('数字填写不正确');return result;};
function image(value,optional=false){
  const content=text(value||'',2800000);if(!content&&optional)return '';
  if(/^\/assets\/(postcard|tote|cup|box|hero)\.svg$/.test(content))return content;
  if(!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(content))throw fail('请上传 PNG、JPG 或 WebP 图片');
  const bytes=Buffer.from(content.split(',')[1],'base64');
  if(bytes.length>2*1024*1024)throw fail('压缩后的图片需小于 2MB');
  const png=bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'));
  const jpg=bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
  const webp=bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP';
  if(!png&&!jpg&&!webp)throw fail('图片文件格式无效');return content;
}
export function handleAdmin({db,session:s,url,input,method,storeImage=image,onDisableUser=()=>{},onDisableAnchor=()=>{},onDeleteMedia=()=>{}}){
  if(!isManager(s)||s.status!=='active')throw fail('没有后台访问权限',403);
  const route=url.pathname.slice('/api/admin'.length);
  const founder=s.role==='founder';
  const deletionRoute=route.match(/^\/(user|anchor|gift)\/(delete-preview|delete)$/);
  if(deletionRoute){
    const [,type,operation]=deletionRoute,key={user:'users.delete',anchor:'anchors.delete',gift:'gifts.delete'}[type];
    if(!founder&&!s.permissions?.includes(key))throw fail('创始人尚未开放删除权限',403);
    const id=integer(operation==='delete-preview'?url.searchParams.get('id'):input?.id);
    if(operation==='delete-preview'&&method==='GET')return deletionPreview(db,type,id,s);
    if(operation==='delete'&&method==='POST'){
      const {images,...result}=deleteData(db,type,id,s,input);
      if(type==='user')onDisableUser(id);if(type==='anchor')onDisableAnchor(id);
      onDeleteMedia(images);
      return result;
    }
    throw fail('请求方法不支持',405);
  }
  const required={
    '/users':'users.read','/user':'users.read','/user/save':'users.write','/user/status':'users.write',
    '/anchors':'anchors.read','/anchor/save':'anchors.write','/anchor/status':'anchors.write',
    '/gifts':'gifts.read','/gift/save':'gifts.write','/gift/status':'gifts.write',
    '/claims':'claims.read','/claim/ship':'claims.ship','/audit':'audit.read'
  }[route];
  if(required&&!founder&&!s.permissions?.includes(required))throw fail('创始人尚未开放这项管理权限',403);
  if(['/administrators','/administrator/candidate','/administrator/save','/administrator/revoke'].includes(route)&&!founder)throw fail('只有创始人可以管理管理员及权限',403);
  const audit=(action,entity,id,summary)=>db.prepare('INSERT INTO admin_audit(actor_id,action,entity,entity_id,summary,created_at) VALUES (?,?,?,?,?,?)').run(s.user_id,action,entity,id,summary,Date.now());
  const row=(table,id)=>{const value=db.prepare(`SELECT * FROM ${table} WHERE id=?`).get(integer(id));if(!value)throw fail('记录不存在',404);return value;};
  const protectAccount=target=>{const access=accessFor(db,target.id);if(!founder&&(access.role==='founder'||(access.role==='admin'&&target.id!==s.user_id)))throw fail('管理员不能访问或修改创始人及其他管理账号的资料',403);return access;};
  const page=integer(url.searchParams.get('page')||1,1,100000),limit=40,offset=(page-1)*limit;
  const search=text(url.searchParams.get('search')||'',100),like=`%${search}%`;
  if(method==='GET'){
    if(route==='/administrator/candidate'){
      const username=text(url.searchParams.get('username')||'',32).toLowerCase();
      const user=db.prepare('SELECT id,username,nickname,status,is_demo FROM users WHERE username=?').get(username);
      if(!user)throw fail('账号不存在，请先让对方注册普通账号',404);
      return {...user,...accessFor(db,user.id)};
    }
    if(route==='/administrators')return {
      definitions:permissionDefinitions,
      items:db.prepare("SELECT id,username,nickname,status,created_at FROM users WHERE role='admin' ORDER BY id").all().map(user=>({...user,...accessFor(db,user.id)}))
    };
    if(route==='/overview')return {
      counts:{users:(founder||s.permissions.includes('users.read'))?db.prepare('SELECT count(*) AS n FROM users WHERE is_demo=0').get().n:null,demos:(founder||s.permissions.includes('users.read'))?db.prepare('SELECT count(*) AS n FROM users WHERE is_demo=1').get().n:null,
        anchors:founder||s.permissions.includes('anchors.read')?db.prepare('SELECT count(*) AS n FROM anchors WHERE active=1').get().n:null,gifts:founder||s.permissions.includes('gifts.read')?db.prepare('SELECT count(*) AS n FROM gifts WHERE active=1').get().n:null,
        pendingShip:founder||s.permissions.includes('claims.read')?db.prepare("SELECT count(*) AS n FROM claims WHERE status='pending_ship'").get().n:null,pendingReceive:founder||s.permissions.includes('claims.read')?db.prepare("SELECT count(*) AS n FROM claims WHERE status='pending_receive'").get().n:null,
        received:founder||s.permissions.includes('claims.read')?db.prepare("SELECT count(*) AS n FROM claims WHERE status='received'").get().n:null},
      recent:founder||s.permissions.includes('audit.read')?db.prepare('SELECT a.*,u.username FROM admin_audit a JOIN users u ON u.id=a.actor_id ORDER BY a.id DESC LIMIT 8').all():[]
    };
    if(route==='/users'){
      const includeDemos=url.searchParams.get('demos')==='1';
      const where="WHERE (username LIKE ? OR nickname LIKE ?) AND (?=1 OR is_demo=0)";
      return {items:db.prepare(`SELECT id,username,nickname,status,is_demo,created_at FROM users ${where} ORDER BY id DESC LIMIT ? OFFSET ?`).all(like,like,Number(includeDemos),limit,offset).map(user=>({...user,...accessFor(db,user.id)})),total:db.prepare(`SELECT count(*) AS n FROM users ${where}`).get(like,like,Number(includeDemos)).n,page};
    }
    if(route==='/user'){
      const userId=integer(url.searchParams.get('id'));
      const user=db.prepare('SELECT id,username,nickname,gender,birthday,bio,address,email,phone,role,status,is_demo,created_at FROM users WHERE id=?').get(userId);
      if(!user)throw fail('用户不存在',404);
      protectAccount(user);Object.assign(user,accessFor(db,user.id));
      return {user,binding:db.prepare('SELECT sec_uid,nickname,profile_url,verified_at FROM bindings WHERE user_id=?').get(userId)||null,
        lamps:db.prepare('SELECT l.anchor_id,l.level,l.updated_at,l.source,a.name AS anchor_name FROM lamps l JOIN anchors a ON a.id=l.anchor_id WHERE l.user_id=?').all(userId),claimCount:db.prepare('SELECT count(*) AS n FROM claims WHERE user_id=?').get(userId).n};
    }
    if(route==='/anchors')return {items:db.prepare('SELECT * FROM anchors WHERE name LIKE ? ORDER BY id DESC').all(like)};
    if(route==='/gifts'){
      const anchor=Number(url.searchParams.get('anchor')||0);
      return {items:db.prepare('SELECT g.*,a.name AS anchor_name,a.is_demo FROM gifts g JOIN anchors a ON a.id=g.anchor_id WHERE (g.name LIKE ? OR a.name LIKE ?) AND (?=0 OR g.anchor_id=?) ORDER BY g.id DESC LIMIT 300').all(like,like,anchor,anchor),anchors:db.prepare('SELECT id,name,is_demo,active FROM anchors ORDER BY is_demo,id').all()};
    }
    if(route==='/claims'){
      const status=text(url.searchParams.get('status')||'',30);
      if(!['','pending_review','needs_info','preparing','pending_ship','pending_receive','received','cancelled','rejected','abnormal'].includes(status))throw fail('状态无效');
      const where="WHERE (?='' OR COALESCE(NULLIF(c.workflow,''),c.status)=?) AND (u.username LIKE ? OR u.nickname LIKE ? OR c.gift_name LIKE ? OR a.name LIKE ?)";
      const args=[status,status,like,like,like,like];
      return {items:db.prepare(`SELECT c.*,u.username,u.nickname,u.is_demo,a.name AS anchor_name FROM claims c JOIN users u ON u.id=c.user_id JOIN anchors a ON a.id=c.anchor_id ${where} ORDER BY c.id DESC LIMIT ? OFFSET ?`).all(...args,limit,offset).map(c=>({...c,status:c.workflow||c.status})),total:db.prepare(`SELECT count(*) AS n FROM claims c JOIN users u ON u.id=c.user_id JOIN anchors a ON a.id=c.anchor_id ${where}`).get(...args).n,page};
    }
    if(route==='/audit')return {items:db.prepare('SELECT a.*,u.username FROM admin_audit a JOIN users u ON u.id=a.actor_id ORDER BY a.id DESC LIMIT ? OFFSET ?').all(limit,offset),total:db.prepare('SELECT count(*) AS n FROM admin_audit').get().n,page};
    throw fail('管理接口不存在',404);
  }
  if(method!=='POST')throw fail('请求方法不支持',405);
  if(route==='/administrator/save'){
    const target=row('users',input.userId),access=accessFor(db,target.id);
    if(access.role==='founder')throw fail('创始人的身份和权限不能修改',409);
    if(target.is_demo||target.status!=='active')throw fail('只能授权已启用的真实账号');
    const permissions=validatePermissions(input.permissions);
    transaction(db,()=>{db.prepare("UPDATE users SET role='admin' WHERE id=?").run(target.id);db.prepare('INSERT OR REPLACE INTO admin_permissions VALUES (?,?)').run(target.id,JSON.stringify(permissions));db.prepare('DELETE FROM sessions WHERE user_id=?').run(target.id);audit(access.role==='admin'?'permissions':'appoint','user',target.id,`创始人为 ${target.username} 设置管理员权限：${permissions.join(', ')||'无业务权限'}`);});
    return {ok:true};
  }
  if(route==='/administrator/revoke'){
    const target=row('users',input.userId),access=accessFor(db,target.id);
    if(access.role==='founder')throw fail('不能撤销创始人',409);if(access.role!=='admin')throw fail('该账号不是管理员',409);
    transaction(db,()=>{db.prepare("UPDATE users SET role='user' WHERE id=?").run(target.id);db.prepare('DELETE FROM admin_permissions WHERE user_id=?').run(target.id);db.prepare('DELETE FROM sessions WHERE user_id=?').run(target.id);audit('revoke','user',target.id,`创始人撤销 ${target.username} 的管理员身份，保留普通账号及数据`);});
    return {ok:true};
  }
  if('role' in input||'is_admin' in input||'password' in input||'password_hash' in input)throw fail('网页管理接口不支持分配权限或修改密码',403);
  if(route==='/user/save'){
    const user=row('users',input.id),nickname=text(input.nickname,40),gender=text(input.gender||'',10),birthday=text(input.birthday||'',10),email=text(input.email||'',160),phone=text(input.phone||'',32);
    if(!nickname)throw fail('昵称不能为空');
    protectAccount(user);
    if(!['','男','女','不透露'].includes(gender))throw fail('性别选项无效');
    if(!validBirthday(birthday))throw fail('请填写真实且不晚于今天的生日');
    if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw fail('邮箱格式无效');
    if(phone&&!/^[+\d\s()-]{5,32}$/.test(phone))throw fail('电话格式无效');
    transaction(db,()=>{db.prepare('UPDATE users SET nickname=?,gender=?,birthday=?,bio=?,address=?,email=?,phone=? WHERE id=?').run(nickname,gender,birthday,text(input.bio||'',200),text(input.address||'',500),email,phone,user.id);audit('edit','user',user.id,`修改账号 ${user.username} 的资料`);});
    return {ok:true};
  }
  if(route==='/user/status'){
    const user=row('users',input.id),status=input.status;
    const targetAccess=protectAccount(user);
    if(!['active','disabled'].includes(status))throw fail('状态无效');
    if(['admin','founder'].includes(targetAccess.role)&&status==='disabled')throw fail('请先撤销管理员身份；创始人不能停用',409);
    transaction(db,()=>{db.prepare('UPDATE users SET status=? WHERE id=?').run(status,user.id);db.prepare('DELETE FROM sessions WHERE user_id=?').run(user.id);audit(status==='active'?'enable':'disable','user',user.id,`${status==='active'?'启用':'停用'}账号 ${user.username}`);});
    if(status==='disabled')onDisableUser(user.id);return {ok:true};
  }
  if(route==='/anchor/save'){
    const old=input.id?row('anchors',input.id):null,name=text(input.name,80),intro=text(input.intro||'',200),live=text(input.live_url||'',2000),banner=input.banner?storeImage(input.banner):'';
    if(!name)throw fail('主播名称不能为空');if(live)douyinUrl(live);
    const demo=old?old.is_demo:Number(input.is_demo===true);
    if(!old&&!demo&&!live)throw fail('真实主播需填写抖音直播间链接');
    const active=input.active===false?0:1;
    const id=transaction(db,()=>{let id=old?.id;if(old)db.prepare('UPDATE anchors SET name=?,intro=?,live_url=?,banner=?,active=? WHERE id=?').run(name,intro,live,banner,active,id);else id=Number(db.prepare('INSERT INTO anchors(name,intro,live_url,banner,is_demo,active) VALUES (?,?,?,?,?,?)').run(name,intro,live,banner,demo,active).lastInsertRowid);audit(old?'edit':'create','anchor',id,`${old?'修改':'添加'}主播 ${name}`);return id;});
    if(!active)onDisableAnchor(id);return {ok:true,id};
  }
  if(route==='/anchor/status'){
    const anchor=row('anchors',input.id),active=input.active===true?1:0;
    transaction(db,()=>{db.prepare('UPDATE anchors SET active=? WHERE id=?').run(active,anchor.id);audit(active?'enable':'disable','anchor',anchor.id,`${active?'启用':'停用'}主播 ${anchor.name}`);});
    if(!active)onDisableAnchor(anchor.id);return {ok:true};
  }
  if(route==='/gift/save'){
    const old=input.id?row('gifts',input.id):null,anchor=row('anchors',input.anchor_id),name=text(input.name,80),description=text(input.description,1000),picture=storeImage(input.image),level=integer(input.level,1,100),max=integer(input.max_claims,1,10000),active=input.active===false?0:1;
    if(!name||!description)throw fail('请填写礼物名称和简介');
    if(old&&old.anchor_id!==anchor.id)throw fail('已有礼物不能更换归属主播，请添加新礼物');
    const id=transaction(db,()=>{let id=old?.id;if(old)db.prepare('UPDATE gifts SET name=?,description=?,image=?,level=?,max_claims=?,active=? WHERE id=?').run(name,description,picture,level,max,active,id);else id=Number(db.prepare('INSERT INTO gifts(anchor_id,name,description,level,image,max_claims,active) VALUES (?,?,?,?,?,?,?)').run(anchor.id,name,description,level,picture,max,active).lastInsertRowid);audit(old?'edit':'create','gift',id,`${old?'修改':'添加'}${anchor.name}的礼物「${name}」`);return id;});
    return {ok:true,id};
  }
  if(route==='/gift/status'){
    const gift=row('gifts',input.id),active=input.active===true?1:0;
    transaction(db,()=>{db.prepare('UPDATE gifts SET active=? WHERE id=?').run(active,gift.id);audit(active?'publish':'unpublish','gift',gift.id,`${active?'上架':'下架'}礼物「${gift.name}」`);});return {ok:true};
  }
  if(route==='/claim/ship'){
    const claim=row('claims',input.id);
    if(claim.status!=='pending_ship'||claim.workflow)throw fail('仅审核通过且待发货的领取单可确认发货',409);
    transaction(db,()=>{
      const result=db.prepare("UPDATE claims SET status='pending_receive',shipped_at=? WHERE id=? AND status='pending_ship'").run(Date.now(),claim.id);if(!result.changes)throw fail('领取单状态已变化，请刷新',409);
      db.prepare("INSERT INTO messages(user_id,anchor_id,sender,content,created_at,claim_id) VALUES (?,?,'system',?,?,?)").run(claim.user_id,claim.anchor_id,`领取单 #${claim.id}「${claim.gift_name}」已确认发货。收到礼物后，请在领取记录中点击确认收货。`,Date.now(),claim.id);
      audit('ship','claim',claim.id,`平台确认领取单 #${claim.id} 已发货`);
    });return {ok:true};
  }
  throw fail('管理接口不存在',404);
}
