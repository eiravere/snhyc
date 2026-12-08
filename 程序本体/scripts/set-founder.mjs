import {openDatabase,transaction} from '../db.mjs';
import {resolve} from 'node:path';
const username=process.argv[2]?.trim().toLowerCase();if(!username)throw new Error('请明确指定已注册的创始人用户名');
const db=openDatabase(resolve(process.env.DATA_DIR||'data'));
try{
  const user=db.prepare("SELECT id,is_demo,status FROM users WHERE username=?").get(username);
  if(!user||user.is_demo||user.status!=='active')throw new Error('必须指定已启用的真实账号');
  const current=db.prepare('SELECT user_id FROM platform_founder WHERE singleton=1').get();
  if(current&&current.user_id!==user.id)throw new Error('已有创始人，不能覆盖或转移');
  if(!current)transaction(db,()=>{
    db.prepare("UPDATE users SET role='admin' WHERE id=?").run(user.id);
    db.prepare('INSERT INTO platform_founder VALUES (1,?)').run(user.id);
    db.prepare('DELETE FROM sessions WHERE user_id=?').run(user.id);
    db.prepare('INSERT INTO admin_audit(actor_id,action,entity,entity_id,summary,created_at) VALUES (?,?,?,?,?,?)').run(user.id,'founder-local','user',user.id,'经账号所有者明确指定，设为唯一创始人',Date.now());
  });
  console.log('已确认 '+username+' 为唯一创始人，请重新登录。');
}finally{db.close();}
