import {transaction} from './db.mjs';

const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const text=(v,max=200)=>{if(typeof v!=='string'||v.trim().length>max)throw fail('填写内容格式或长度不正确');return v.trim();};
const integer=(v,min=1,max=Number.MAX_SAFE_INTEGER)=>{const n=Number(v);if(!Number.isSafeInteger(n)||n<min||n>max)throw fail('数字填写不正确');return n;};
export const anchorPermissions=['fans.read','fans.write','claims.read','claims.write','addresses.read','messages','gifts.write','profile.write','audit.read','export'];
export const claimStatus=c=>c.workflow||c.status;
export function requireAnchorBinding(binding){
  if(!binding||typeof binding.secUid!=='string'||!binding.secUid)throw fail('请先在用户端绑定抖音账号，再提交本人直播间链接',409);
  return binding;
}
export function assertRoomOwnership(binding,room){
  const matches=room.secUid?binding.secUid===room.secUid:typeof binding.uid==='string'&&binding.uid!==''&&binding.uid===room.anchorId;
  if(!matches)throw fail('该直播间不属于已绑定的抖音账号',403);
}
export const liveClaim="workflow NOT IN ('cancelled','rejected')";
export function claimUsage(db,userId,giftId){
  const identity=db.prepare('SELECT sec_uid FROM bindings WHERE user_id=?').get(userId)?.sec_uid||'';
  return db.prepare(`SELECT count(*) n FROM claims WHERE gift_id=? AND ${liveClaim} AND (user_id=? OR (?<>'' AND identity_snapshot=?))`).get(giftId,userId,identity,identity).n;
}
export function claimView(c){const {internal_note,...row}=c;return {...row,status:claimStatus(c)};}
export function claimEvent(db,c,actor,action,note=''){
  db.prepare('INSERT INTO claim_events(claim_id,actor_id,action,note,created_at) VALUES (?,?,?,?,?)').run(c.id,actor,action,note,Date.now());
}
export function notify(db,c,content){db.prepare("INSERT INTO messages(user_id,anchor_id,sender,content,created_at,claim_id) VALUES (?,?,'system',?,?,?)").run(c.user_id,c.anchor_id,`领取单 #${c.id}「${c.gift_name}」${content}`,Date.now(),c.id);}
export function giftAvailability(db,gift,lamp,user){
  const anchor=db.prepare('SELECT * FROM anchors WHERE id=?').get(gift.anchor_id),t=Date.now();
  const used=db.prepare(`SELECT count(*) AS n FROM claims WHERE gift_id=? AND ${liveClaim}`).get(gift.id).n;
  let unavailable='';
  if(!anchor?.active)unavailable='主播已停用';else if(anchor.paused)unavailable=anchor.pause_reason||'主播暂停新申请';
  else if(db.prepare('SELECT blocked FROM anchor_fans WHERE anchor_id=? AND user_id=?').get(gift.anchor_id,user.id)?.blocked)unavailable='当前账号已暂停领取，请联系主播';
  else if(gift.starts_at&&t<gift.starts_at)unavailable='尚未开放';else if(gift.ends_at&&t>=gift.ends_at)unavailable='已结束';
  else if(gift.stock!==null&&used>=gift.stock)unavailable='已领完';
  else if(gift.kind==='digital'&&!gift.file_id)unavailable='资料尚未上传';
  else if(anchor.verification_ttl&&(!lamp||t-lamp.updated_at>anchor.verification_ttl*3600000))unavailable='请重新验证灯牌';
  const eligible=!!(lamp&&(lamp.source!=='demo'||user.is_demo)&&(gift.exact_level?lamp.level===gift.level:lamp.level>=gift.level));
  return {eligible,unavailable,stock_remaining:gift.stock===null?null:Math.max(0,gift.stock-used)};
}
export function createClaim(db,id,input){
  const key=text(input.requestKey,64);if(!/^[\w-]{16,64}$/.test(key))throw fail('领取请求标识无效');
  return transaction(db,()=>{
    const previous=db.prepare('SELECT * FROM claims WHERE user_id=? AND request_key=?').get(id,key);
    if(previous){if(previous.gift_id!==Number(input.giftId))throw fail('请求标识已用于其他回馈',409);return previous;}
    const gift=db.prepare('SELECT * FROM gifts WHERE id=? AND active=1').get(integer(input.giftId));if(!gift)throw fail('礼物已下架',404);
    const user=db.prepare('SELECT * FROM users WHERE id=?').get(id),lamp=db.prepare('SELECT * FROM lamps WHERE user_id=? AND anchor_id=?').get(id,gift.anchor_id);
    const availability=giftAvailability(db,gift,lamp,user);if(availability.unavailable)throw fail(availability.unavailable,409);if(!availability.eligible)throw fail('灯牌等级尚未达到要求',409);
    if(gift.kind==='physical'&&!user.address.trim())throw Object.assign(fail('请先到个人中心填写收货地址',409),{code:'ADDRESS_REQUIRED'});
    if(claimUsage(db,id,gift.id)>=gift.max_claims)throw fail('已达到主播设置的累计领取上限',409);
    const requirements=text(input.requirements||'',2000);if(gift.kind==='custom'&&!requirements)throw fail('请填写定制要求');
    const digital=gift.kind==='digital',status=digital?'received':'pending_ship',workflow=digital?'':gift.manual_review?'pending_review':'';
    const result=db.prepare('INSERT INTO claims(user_id,gift_id,anchor_id,gift_name,gift_image,address_snapshot,status,request_key,created_at,workflow,kind,level_snapshot,rules_snapshot,file_id,requirements,received_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(id,gift.id,gift.anchor_id,gift.name,gift.image,gift.kind==='physical'?user.address:'',status,key,Date.now(),workflow,gift.kind,lamp.level,JSON.stringify({...gift,claimedLevel:lamp.level}),digital?gift.file_id:null,requirements,digital?Date.now():null);
    const claim=db.prepare('SELECT * FROM claims WHERE id=?').get(Number(result.lastInsertRowid));
    const identity=db.prepare('SELECT sec_uid FROM bindings WHERE user_id=?').get(id)?.sec_uid||'';db.prepare('UPDATE claims SET identity_snapshot=? WHERE id=?').run(identity,claim.id);
    claimEvent(db,claim,id,'提交申请',digital?'电子资料已领取':workflow?'等待主播审核':'等待主播安排发货');
    notify(db,claim,digital?'已领取，可在领取记录中下载资料。':workflow?'已提交，等待主播手动审核。':'已提交，请主播安排发货。');return claim;
  });
}
export function userClaimAction(db,id,path,input){
  return transaction(db,()=>{
    const c=db.prepare('SELECT * FROM claims WHERE id=? AND user_id=?').get(integer(input.claimId),id);if(!c)throw fail('领取单不存在',404);
    const status=claimStatus(c);
    if(path==='/api/claim/edit'){
      if(!['pending_review','needs_info','preparing','pending_ship'].includes(status)||c.status!=='pending_ship')throw fail('发货后不能修改，请通过站内信联系主播',409);
      const address=c.kind==='physical'?text(input.address,500):'',requirements=text(input.requirements??c.requirements,2000);
      if(c.kind==='physical'&&!address)throw fail('请填写收货地址');if(c.kind==='custom'&&!requirements)throw fail('请填写定制要求');
      db.prepare('UPDATE claims SET address_snapshot=?,requirements=?,workflow=?,updated_at=? WHERE id=?').run(address,requirements,status==='needs_info'?'pending_review':c.workflow,Date.now(),c.id);
      claimEvent(db,c,id,'修改领取信息');notify(db,c,'的领取信息已由粉丝更新，请主播核对。');
    }else{
      if(!['pending_review','needs_info','pending_ship'].includes(status)||c.status!=='pending_ship')throw fail('当前阶段请通过站内信联系主播取消',409);
      db.prepare("UPDATE claims SET workflow='cancelled',updated_at=? WHERE id=?").run(Date.now(),c.id);claimEvent(db,c,id,'粉丝取消');notify(db,c,'已取消，库存与领取名额已返还。');
    }return {ok:true};
  });
}

export function ownedAnchors(db,id){return db.prepare('SELECT a.id,a.name,a.active,a.owner_user_id FROM anchors a WHERE a.owner_user_id=? OR EXISTS(SELECT 1 FROM anchor_members m WHERE m.anchor_id=a.id AND m.user_id=?) ORDER BY a.id').all(id,id);}
function access(db,userId,anchorId){
  const anchor=db.prepare('SELECT * FROM anchors WHERE id=? AND active=1').get(anchorId);if(!anchor)throw fail('主播不存在或已停用',404);
  if(anchor.owner_user_id===userId)return {anchor,owner:true,permissions:anchorPermissions};
  const member=db.prepare('SELECT permissions_json FROM anchor_members WHERE anchor_id=? AND user_id=?').get(anchorId,userId);
  if(!member)throw fail('没有该主播的管理权限',403);return {anchor,owner:false,permissions:JSON.parse(member.permissions_json)};
}
export function handleAnchor({db,session:s,url,method,input,storeImage}){
  if(s.is_demo)throw fail('请使用自己的真实账号进入主播端',403);
  const route=url.pathname.slice('/api/anchor'.length),id=integer(input?.anchorId??url.searchParams.get('anchor'));
  const {anchor,owner,permissions}=access(db,s.user_id,id),can=p=>owner||permissions.includes(p),need=p=>{if(!can(p))throw fail('没有此项主播权限',403);};
  const audit=(action,summary)=>db.prepare('INSERT INTO anchor_audit(anchor_id,actor_id,action,summary,created_at) VALUES (?,?,?,?,?)').run(id,s.user_id,action,summary,Date.now());
  const claim=claimId=>{const row=db.prepare('SELECT * FROM claims WHERE id=? AND anchor_id=?').get(integer(claimId),id);if(!row)throw fail('该主播下不存在这张领取单',404);return row;};
  const fan=userId=>{const uid=integer(userId);if(!db.prepare('SELECT 1 FROM lamps WHERE user_id=? AND anchor_id=? UNION SELECT 1 FROM claims WHERE user_id=? AND anchor_id=? UNION SELECT 1 FROM messages WHERE user_id=? AND anchor_id=?').get(uid,id,uid,id,uid,id))throw fail('该用户不属于此主播的粉丝或会话',404);return uid;};
  const search=text(url.searchParams.get('search')||'',100),page=integer(url.searchParams.get('page')||1,1,100000),limit=40,offset=(page-1)*limit,like='%'+search+'%';
  if(method==='GET'){
    if(route==='/state')return {anchor:{...anchor,owner_sec_uid:undefined,owner_uid:undefined},owner,permissions,anchors:ownedAnchors(db,s.user_id)};
    if(route==='/notifications'){
      const pref=db.prepare('SELECT * FROM anchor_notifications WHERE anchor_id=? AND user_id=?').get(id,s.user_id),events=JSON.parse(pref?.events_json||'["new_claim","supplement","message","abnormal"]'),seen=pref?.seen_at||0,items=[];
      if(can('claims.read'))for(const [key,action,label] of [['new_claim','提交申请','收到新申请'],['supplement','修改领取信息','粉丝已更新领取信息'],['abnormal','abnormal','申请有异常待处理']]){
        if(!events.includes(key))continue;for(const row of db.prepare('SELECT e.id,e.created_at,c.id AS claim_id,c.gift_name FROM claim_events e JOIN claims c ON c.id=e.claim_id WHERE c.anchor_id=? AND e.action=? AND e.created_at>? ORDER BY e.id DESC LIMIT 20').all(id,action,seen))items.push({...row,summary:label+' · '+row.gift_name});
      }
      if(can('messages')&&events.includes('message'))for(const row of db.prepare("SELECT id,created_at FROM messages WHERE anchor_id=? AND sender='user' AND created_at>? ORDER BY id DESC LIMIT 20").all(id,seen))items.push({...row,summary:'收到粉丝站内信'});
      return {events,items:items.sort((a,b)=>b.created_at-a.created_at).slice(0,20),serverTime:Date.now()};
    }
    if(route==='/overview'){
      const count=(sql,...args)=>db.prepare(sql).get(...args).n;
      return {fans:can('fans.read')?count('SELECT count(*) n FROM lamps WHERE anchor_id=?',id):null,pending:can('claims.read')?count("SELECT count(*) n FROM claims WHERE anchor_id=? AND status='pending_ship' AND workflow NOT IN ('cancelled','rejected')",id):null,newClaims:can('claims.read')?count('SELECT count(*) n FROM claims WHERE anchor_id=? AND created_at>=?',id,Date.now()-86400000):null,unread:can('messages')?count("SELECT count(*) n FROM messages WHERE anchor_id=? AND sender='user' AND read_at IS NULL",id):null,levels:can('fans.read')?db.prepare('SELECT level,count(*) AS count FROM lamps WHERE anchor_id=? GROUP BY level ORDER BY level DESC').all(id):[]};
    }
    if(route==='/fans'){
      need('fans.read');const level=integer(url.searchParams.get('level')||0,0,100),claimed=url.searchParams.get('claimed')||'';
      const where="WHERE l.anchor_id=? AND (u.nickname LIKE ? OR u.username LIKE ? OR b.nickname LIKE ?) AND (?=0 OR l.level=?) AND (?='' OR EXISTS(SELECT 1 FROM claims c WHERE c.user_id=u.id AND c.anchor_id=l.anchor_id AND c.workflow NOT IN ('cancelled','rejected'))=?)";
      const args=[id,like,like,like,level,level,claimed,Number(claimed==='yes')];
      return {items:db.prepare(`SELECT u.id,u.username,u.nickname,b.nickname AS douyin_name,b.profile_url,l.level,l.updated_at,COALESCE(f.note,'') AS note,COALESCE(f.blocked,0) AS blocked,COALESCE(f.reason,'') AS reason FROM lamps l JOIN users u ON u.id=l.user_id LEFT JOIN bindings b ON b.user_id=u.id LEFT JOIN anchor_fans f ON f.user_id=u.id AND f.anchor_id=l.anchor_id ${where} ORDER BY l.level DESC,l.updated_at DESC LIMIT ? OFFSET ?`).all(...args,limit,offset),total:db.prepare(`SELECT count(*) n FROM lamps l JOIN users u ON u.id=l.user_id LEFT JOIN bindings b ON b.user_id=u.id ${where}`).get(...args).n,page};
    }
    if(route==='/fan'){
      need('fans.read');const uid=fan(url.searchParams.get('user'));
      return {binding:db.prepare('SELECT nickname,profile_url,verified_at FROM bindings WHERE user_id=?').get(uid)||null,lamp:db.prepare('SELECT level,updated_at,source FROM lamps WHERE user_id=? AND anchor_id=?').get(uid,id)||null,claims:db.prepare('SELECT id,gift_name,level_snapshot,status,workflow,created_at FROM claims WHERE user_id=? AND anchor_id=? ORDER BY id DESC LIMIT 100').all(uid,id).map(claimView)};
    }
    if(route==='/gifts'){need('gifts.write');return {items:db.prepare('SELECT * FROM gifts WHERE anchor_id=? ORDER BY id DESC').all(id).map(g=>({...g,...giftAvailability(db,g,null,{id:s.user_id})}))};}
    if(route==='/claims'||route==='/export'){
      need('claims.read');if(route==='/export'){need('export');need('addresses.read');}
      const status=text(url.searchParams.get('status')||'',30),gift=integer(url.searchParams.get('gift')||0,0),level=integer(url.searchParams.get('level')||0,0,100),since=integer(url.searchParams.get('since')||0,0);
      const where="WHERE c.anchor_id=? AND (u.username LIKE ? OR u.nickname LIKE ? OR c.gift_name LIKE ?) AND (?='' OR COALESCE(NULLIF(c.workflow,''),c.status)=?) AND (?=0 OR c.gift_id=?) AND (?=0 OR c.level_snapshot=?) AND c.created_at>=?";
      const args=[id,like,like,like,status,status,gift,gift,level,level,since];
      const total=db.prepare(`SELECT count(*) n FROM claims c JOIN users u ON u.id=c.user_id ${where}`).get(...args).n;
      if(route==='/export'&&total>10000)throw fail('请缩小筛选范围，每次最多导出 10000 条');
      const rows=db.prepare(`SELECT c.*,u.username,u.nickname FROM claims c JOIN users u ON u.id=c.user_id ${where} ORDER BY c.id DESC LIMIT ? OFFSET ?`).all(...args,route==='/export'?10000:limit,route==='/export'?0:offset).map(c=>({...c,status:claimStatus(c),address_snapshot:can('addresses.read')?c.address_snapshot:'',rules_snapshot:JSON.parse(c.rules_snapshot)}));
      if(route==='/export')audit('export',`导出领取清单 ${rows.length} 条`);return {items:rows,total,page};
    }
    if(route==='/claim/events'){
      need('claims.read');const c=claim(url.searchParams.get('claim'));return {items:db.prepare('SELECT action,note,created_at FROM claim_events WHERE claim_id=? ORDER BY id').all(c.id)};
    }
    if(route==='/members'){if(!owner)throw fail('仅主播负责人可管理成员',403);return {items:db.prepare('SELECT m.user_id,u.username,u.nickname,m.permissions_json FROM anchor_members m JOIN users u ON u.id=m.user_id WHERE m.anchor_id=?').all(id),definitions:anchorPermissions};}
    if(route==='/messages'){
      need('messages');const uid=Number(url.searchParams.get('user')||0);
      if(!uid)return {items:db.prepare("SELECT u.id,u.nickname,u.username,max(m.id) AS last_id,sum(CASE WHEN m.sender='user' AND m.read_at IS NULL THEN 1 ELSE 0 END) AS unread FROM messages m JOIN users u ON u.id=m.user_id WHERE m.anchor_id=? AND (u.nickname LIKE ? OR u.username LIKE ?) GROUP BY u.id ORDER BY last_id DESC LIMIT ? OFFSET ?").all(id,like,like,limit,offset),replies:db.prepare('SELECT id,content FROM anchor_replies WHERE anchor_id=?').all(id)};
      fan(uid);const before=integer(url.searchParams.get('before')||Number.MAX_SAFE_INTEGER);return {items:db.prepare('SELECT id,sender,content,created_at FROM messages WHERE user_id=? AND anchor_id=? AND id<? ORDER BY id DESC LIMIT 50').all(uid,id,before).reverse()};
    }
    if(route==='/audit'){need('audit.read');return {items:db.prepare('SELECT a.*,u.username FROM anchor_audit a LEFT JOIN users u ON u.id=a.actor_id WHERE a.anchor_id=? ORDER BY a.id DESC LIMIT ? OFFSET ?').all(id,limit,offset)};}
    if(route==='/verifications'){need('fans.read');return {items:db.prepare('SELECT v.id,v.level,v.result,v.created_at,u.nickname FROM lamp_verifications v LEFT JOIN users u ON u.id=v.user_id WHERE v.anchor_id=? ORDER BY v.id DESC LIMIT ? OFFSET ?').all(id,limit,offset)};}
    if(route==='/statistics'){need('claims.read');return {items:db.prepare("SELECT g.id,g.name,g.stock,count(c.id) AS applications,sum(CASE WHEN c.status='received' AND c.workflow='' THEN 1 ELSE 0 END) AS completed,sum(CASE WHEN c.id IS NOT NULL AND c.workflow NOT IN ('cancelled','rejected') THEN 1 ELSE 0 END) AS occupied FROM gifts g LEFT JOIN claims c ON c.gift_id=g.id WHERE g.anchor_id=? GROUP BY g.id ORDER BY g.id DESC").all(id)};}
    throw fail('主播接口不存在',404);
  }
  if(method!=='POST')throw fail('请求方法不支持',405);
  if(route==='/notifications'){
    const allowed=['new_claim','supplement','message','abnormal'];if(!Array.isArray(input.events)||input.events.some(e=>!allowed.includes(e)))throw fail('提醒事件选项无效');
    db.prepare('INSERT INTO anchor_notifications(anchor_id,user_id,events_json,seen_at) VALUES (?,?,?,?) ON CONFLICT(anchor_id,user_id) DO UPDATE SET events_json=excluded.events_json,seen_at=CASE WHEN ? THEN excluded.seen_at ELSE seen_at END').run(id,s.user_id,JSON.stringify([...new Set(input.events)]),input.markRead?Date.now():0,Number(input.markRead===true));return {ok:true};
  }
  if(route==='/profile'){
    need('profile.write');const name=text(input.name,80),intro=text(input.intro||'',200),announcement=text(input.announcement||'',4000),pauseReason=text(input.pause_reason||'',300),ttl=integer(input.verification_ttl||0,0,87600);
    if(!name)throw fail('请输入主播昵称');if(!Array.isArray(input.banners)||input.banners.length>8)throw fail('最多上传 8 张宣传图');
    const banners=input.banners.map(image=>storeImage(image)),avatar=input.avatar?storeImage(input.avatar,300000):'';
    transaction(db,()=>{db.prepare('UPDATE anchors SET name=?,intro=?,announcement=?,banners_json=?,banner=?,avatar=?,paused=?,pause_reason=?,verification_ttl=? WHERE id=?').run(name,intro,announcement,JSON.stringify(banners),banners[0]||'',avatar,Number(input.paused===true),pauseReason,ttl,id);audit('profile','更新展示资料、公告与领取设置');});return {ok:true};
  }
  if(route==='/member/save'||route==='/member/remove'){
    if(!owner)throw fail('仅主播负责人可管理成员',403);
    const user=db.prepare("SELECT id FROM users WHERE username=? AND is_demo=0 AND status='active'").get(text(input.username,32).toLowerCase());if(!user)throw fail('请先让对方注册并确认账号处于启用状态');if(user.id===anchor.owner_user_id)throw fail('负责人无需添加为管理员');
    transaction(db,()=>{if(route.endsWith('remove'))db.prepare('DELETE FROM anchor_members WHERE anchor_id=? AND user_id=?').run(id,user.id);else{
      const p=input.permissions;if(!Array.isArray(p)||p.some(key=>!anchorPermissions.includes(key)))throw fail('权限选项无效');
      for(const [write,read]of [['fans.write','fans.read'],['claims.write','claims.read'],['addresses.read','claims.read'],['export','addresses.read']])if(p.includes(write)&&!p.includes(read))throw fail('请同时勾选对应的查看权限');
      db.prepare('INSERT OR REPLACE INTO anchor_members VALUES (?,?,?)').run(id,user.id,JSON.stringify([...new Set(p)]));
    }audit('members',`${route.endsWith('remove')?'撤销':'设置'}协助管理员 ${input.username}`);});return {ok:true};
  }
  if(route==='/fan/save'){
    need('fans.write');const uid=fan(input.userId),note=text(input.note||'',2000),reason=text(input.reason||'',500),blocked=Number(input.blocked===true);if(blocked&&!reason)throw fail('请填写暂停领取原因');
    transaction(db,()=>{db.prepare('INSERT OR REPLACE INTO anchor_fans VALUES (?,?,?,?,?)').run(id,uid,note,blocked,reason);audit('fan',`更新粉丝 #${uid} 的备注和领取限制`);});return {ok:true};
  }
  if(route==='/file'||route==='/delivery/file'){
    need(route==='/file'?'gifts.write':'claims.write');const name=text(input.name,150),raw=input.data;
    if(!/\.(png|jpe?g|webp|pdf|zip|txt)$/i.test(name)||typeof raw!=='string'||raw.length>28000000||!/^[A-Za-z0-9+/]+={0,2}$/.test(raw))throw fail('请上传 20MB 以内的图片、PDF、ZIP 或 TXT 文件');
    const bytes=Buffer.from(raw,'base64');if(!bytes.length||bytes.length>20*1024*1024)throw fail('文件大小不符合要求');
    const fileId=transaction(db,()=>{const result=db.prepare('INSERT INTO anchor_files(anchor_id,name,bytes,created_at) VALUES (?,?,?,?)').run(id,name,bytes,Date.now());audit('file',`上传电子资料 ${name}`);return Number(result.lastInsertRowid);});return {ok:true,id:fileId,name};
  }
  if(route==='/gift/save'){
    need('gifts.write');const old=input.id?db.prepare('SELECT * FROM gifts WHERE id=? AND anchor_id=?').get(integer(input.id),id):null;if(input.id&&!old)throw fail('回馈不属于当前主播',404);
    const name=text(input.name,80),description=text(input.description||'',1000),instructions=text(input.instructions||'',4000),kind=input.kind||'physical',level=integer(input.level,1,100),max=integer(input.max_claims??1,1,10000),stock=input.stock===''||input.stock==null?null:integer(input.stock,0,100000000),starts=input.starts_at?integer(input.starts_at):null,ends=input.ends_at?integer(input.ends_at):null;
    if(!name||!['physical','digital','custom'].includes(kind))throw fail('请填写回馈名称与类型');if(starts&&ends&&ends<=starts)throw fail('结束时间必须晚于开始时间');
    if(old&&old.kind!==kind&&db.prepare('SELECT 1 FROM claims WHERE gift_id=? LIMIT 1').get(old.id))throw fail('已有领取记录的回馈不能更改类型，请新建回馈');
    const image=storeImage(input.image||'/assets/box.svg'),fileId=input.file_id?integer(input.file_id):null;
    if(fileId&&!db.prepare('SELECT id FROM anchor_files WHERE id=? AND anchor_id=?').get(fileId,id))throw fail('资料文件不属于该主播');if(kind==='digital'&&!fileId&&input.active!==false)throw fail('电子资料上架前请先上传文件');
    const values=[name,description,level,image,max,Number(input.active!==false),kind,stock,starts,ends,Number(input.exact_level===true),kind==='digital'?0:1,instructions,fileId];
    const giftId=transaction(db,()=>{let giftId=old?.id;if(old)db.prepare('UPDATE gifts SET name=?,description=?,level=?,image=?,max_claims=?,active=?,kind=?,stock=?,starts_at=?,ends_at=?,exact_level=?,manual_review=?,instructions=?,file_id=? WHERE id=? AND anchor_id=?').run(...values,old.id,id);else giftId=Number(db.prepare('INSERT INTO gifts(name,description,level,image,max_claims,active,kind,stock,starts_at,ends_at,exact_level,manual_review,instructions,file_id,anchor_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(...values,id).lastInsertRowid);audit('gift',`${old?'编辑':'创建'}回馈 #${giftId} ${name}，每人累计 ${max} 次`);return giftId;});return {ok:true,id:giftId};
  }
  if(route==='/claim/action'){
    need('claims.write');const ids=input.ids;if(!Array.isArray(ids)||!ids.length||ids.length>100)throw fail('每次选择 1–100 张申请单');const action=text(input.action,30),note=text(input.note||'',2000);
    return transaction(db,()=>{for(const claimId of [...new Set(ids)]){
      const c=claim(claimId),status=claimStatus(c);let workflow=c.workflow,next=c.status;
      if(action==='approve'){if(!['pending_review','needs_info'].includes(status))throw fail('仅待审核或待补充信息的申请可通过',409);workflow='';}
      else if(action==='supplement'){if(!['pending_review','pending_ship','preparing','needs_info'].includes(status)||!note)throw fail('请填写需补充的信息，已发货申请不可退回补充',409);workflow='needs_info';}
      else if(action==='reject'||action==='cancel'){if(c.status!=='pending_ship'||['cancelled','rejected'].includes(status)||!note)throw fail('请填写原因，已发货或已结束申请不可取消或驳回',409);workflow=action==='reject'?'rejected':'cancelled';}
      else if(action==='prepare'){if(status!=='pending_ship')throw fail('审核通过后才能开始制作或备货',409);workflow='preparing';}
      else if(action==='ready'){if(status!=='preparing')throw fail('仅制作中的申请可设为待发货',409);workflow='';}
      else if(action==='ship'){need('addresses.read');if(!['pending_ship','preparing'].includes(status)||c.kind==='digital')throw fail('只有已审核且未发货的申请可发货',409);next='pending_receive';workflow='';}
      else if(action==='abnormal'){if(['cancelled','rejected'].includes(status)||!note)throw fail('请填写异常说明',409);workflow='abnormal';}
      else if(action==='resend'){if(!['pending_receive','received','abnormal'].includes(status))throw fail('当前申请不能补发',409);next='pending_receive';workflow='';}
      else if(action!=='note')throw fail('操作无效');
      const courier=['ship','resend'].includes(action)?text(input.courier||'',80):c.courier,tracking=['ship','resend'].includes(action)?text(input.tracking||'',100):c.tracking;
      if(input.file_id){const fileId=integer(input.file_id);if(c.kind!=='custom'||!['ship','resend'].includes(action)||!db.prepare('SELECT id FROM anchor_files WHERE id=? AND anchor_id=?').get(fileId,id))throw fail('交付文件必须属于当前主播，且仅用于定制内容发放');db.prepare('UPDATE claims SET file_id=? WHERE id=?').run(fileId,c.id);}
      db.prepare('UPDATE claims SET status=?,workflow=?,courier=?,tracking=?,public_note=?,internal_note=?,shipped_at=?,received_at=?,updated_at=? WHERE id=? AND anchor_id=?').run(next,workflow,courier,tracking,note||c.public_note,text(input.internal_note??c.internal_note,2000),['ship','resend'].includes(action)?Date.now():c.shipped_at,action==='resend'?null:c.received_at,Date.now(),c.id,id);
      claimEvent(db,c,s.user_id,action,note);if(action!=='note'||note)notify(db,c,`${{approve:'审核已通过',supplement:'需要补充信息',reject:'已驳回',cancel:'已取消',prepare:'开始制作／备货',ready:'已备妥，等待发货',ship:'已发货，请收到后确认',abnormal:'有异常待处理',resend:'已补发，请收到后确认',note:'的处理说明已更新'}[action]}${note?'：'+note:'。'}${tracking?' 运单号：'+tracking:''}`);audit(action,`处理领取单 #${c.id}`);
    }return {ok:true};});
  }
  if(route==='/message'||route==='/messages/read'){
    need('messages');const uid=fan(input.userId);
    if(route.endsWith('/read')){db.prepare("UPDATE messages SET read_at=? WHERE user_id=? AND anchor_id=? AND sender='user' AND read_at IS NULL").run(Date.now(),uid,id);return {ok:true};}
    const content=text(input.content,2000);if(!content)throw fail('请输入消息内容');db.prepare("INSERT INTO messages(user_id,anchor_id,sender,content,created_at) VALUES (?,?,'anchor',?,?)").run(uid,id,content,Date.now());return {ok:true};
  }
  if(route==='/broadcast'){
    need('messages');const gift=db.prepare('SELECT id FROM gifts WHERE id=? AND anchor_id=?').get(integer(input.giftId),id),content=text(input.content,2000);if(!gift||!content)throw fail('请选择本主播回馈并填写通知');
    return transaction(db,()=>{const users=db.prepare('SELECT DISTINCT user_id FROM claims WHERE gift_id=?').all(gift.id);for(const u of users)db.prepare("INSERT INTO messages(user_id,anchor_id,sender,content,created_at) VALUES (?,?,'anchor',?,?)").run(u.user_id,id,content,Date.now());audit('broadcast',`向回馈 #${gift.id} 的 ${users.length} 位申请人发送通知`);return {ok:true,count:users.length};});
  }
  if(route==='/reply/save'){need('messages');const content=text(input.content,2000);if(!content)throw fail('请输入常用回复');if(db.prepare('SELECT count(*) n FROM anchor_replies WHERE anchor_id=?').get(id).n>=30)throw fail('最多保存 30 条常用回复');db.prepare('INSERT INTO anchor_replies(anchor_id,content) VALUES (?,?)').run(id,content);return {ok:true};}
  if(route==='/reply/remove'){need('messages');db.prepare('DELETE FROM anchor_replies WHERE id=? AND anchor_id=?').run(integer(input.id),id);return {ok:true};}
  throw fail('主播接口不存在',404);
}
