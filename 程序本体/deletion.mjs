import {createHash} from 'node:crypto';
import {transaction} from './db.mjs';
import {accessFor} from './access.mjs';
const fail=(message,status=409)=>Object.assign(new Error(message),{status});
const tables={user:'users',anchor:'anchors',gift:'gifts'};
function plan(db,type,id,session){
  const table=tables[type];if(!table)throw fail('删除类型无效',400);
  const item=db.prepare(`SELECT * FROM ${table} WHERE id=?`).get(id);if(!item)throw fail('记录不存在或已删除',404);
  if(type==='user'){
    const role=accessFor(db,id).role;
    if(role==='founder'||id===session.user_id)throw fail('不能删除创始人或当前登录账号',403);
    if(role==='admin')throw fail('请先由创始人撤销该账号的管理员身份');
  }
  const gifts=type==='anchor'?db.prepare('SELECT id,image FROM gifts WHERE anchor_id=?').all(id):type==='gift'?[item]:[];
  const claims=db.prepare(`SELECT id,user_id,anchor_id,gift_image,status FROM claims WHERE ${{user:'user_id',anchor:'anchor_id',gift:'gift_id'}[type]}=? ORDER BY id`).all(id);
  const messages=type==='gift'?db.prepare('SELECT id FROM messages WHERE claim_id IN (SELECT id FROM claims WHERE gift_id=?) ORDER BY id').all(id):db.prepare(`SELECT id FROM messages WHERE ${type==='user'?'user_id':'anchor_id'}=? ORDER BY id`).all(id);
  const lamps=type==='gift'?[]:db.prepare(`SELECT user_id,anchor_id FROM lamps WHERE ${type==='user'?'user_id':'anchor_id'}=?`).all(id);
  const counts={users:type==='user'?1:0,anchors:type==='anchor'?1:0,gifts:gifts.length,claims:claims.length,messages:messages.length,lamps:lamps.length,pending:claims.filter(c=>c.status!=='received').length};
  const label=type==='user'?item.username:item.name;
  const version=createHash('sha256').update(JSON.stringify({type,item,gifts,claims,messages,lamps})).digest('hex');
  return {type,id,label,counts,version,images:[item.avatar,item.banner,...gifts.map(g=>g.image),...claims.map(c=>c.gift_image)].filter(Boolean),claims,gifts};
}
export function deletionPreview(db,type,id,session){const {images,claims,gifts,...preview}=plan(db,type,id,session);return preview;}
export function deleteData(db,type,id,session,input){
  return transaction(db,()=>{
    const result=plan(db,type,id,session);
    if(input.confirm!==true||input.version!==result.version)throw fail('删除范围已变化或尚未确认，请重新查看并确认');
    const claimField={user:'user_id',anchor:'anchor_id',gift:'gift_id'}[type];
    db.prepare(`DELETE FROM messages WHERE claim_id IN (SELECT id FROM claims WHERE ${claimField}=?)`).run(id);
    for(const claim of result.claims)db.prepare("DELETE FROM admin_audit WHERE entity='claim' AND entity_id=?").run(claim.id);
    db.prepare(`DELETE FROM claims WHERE ${claimField}=?`).run(id);
    if(type==='user'){
      for(const table of ['messages','lamps','bindings','sessions','user_preferences','admin_permissions'])db.prepare(`DELETE FROM ${table} WHERE user_id=?`).run(id);
      db.prepare('DELETE FROM admin_audit WHERE actor_id=?').run(id);
    }
    if(type==='anchor'){
      db.prepare('DELETE FROM messages WHERE anchor_id=?').run(id);
      db.prepare('DELETE FROM lamps WHERE anchor_id=?').run(id);
      db.prepare('DELETE FROM user_preferences WHERE anchor_id=?').run(id);
      db.prepare('DELETE FROM gifts WHERE anchor_id=?').run(id);
    }
    for(const gift of result.gifts)db.prepare("DELETE FROM admin_audit WHERE entity='gift' AND entity_id=?").run(gift.id);
    db.prepare('DELETE FROM admin_audit WHERE entity=? AND entity_id=?').run(type,id);
    db.prepare(`DELETE FROM ${tables[type]} WHERE id=?`).run(id);
    db.prepare("INSERT INTO app_meta VALUES ('deletion_revision','1') ON CONFLICT(key) DO UPDATE SET value=CAST(value AS INTEGER)+1").run();
    db.prepare('INSERT INTO admin_audit(actor_id,action,entity,entity_id,summary,created_at) VALUES (?,?,?,?,?,?)').run(session.user_id,'delete',type,id,`彻底删除 ${result.label}；关联礼物 ${result.counts.gifts}、领取单 ${result.counts.claims}、站内信 ${result.counts.messages}`,Date.now());
    return {ok:true,counts:result.counts,images:result.images};
  });
}
