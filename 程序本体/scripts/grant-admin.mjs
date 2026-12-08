import {openDatabase,transaction} from '../db.mjs';
import {resolve} from 'node:path';
import {allPermissions} from '../access.mjs';
const username=process.argv[2]?.trim().toLowerCase();
if(!username)throw new Error('用法：node scripts/grant-admin.mjs 你确认授权的用户名');
const db=openDatabase(resolve(process.env.DATA_DIR||'data'));
try{
  if(db.prepare('SELECT user_id FROM platform_founder WHERE singleton=1').get())throw new Error('平台已有创始人，请由创始人在管理后台分配管理员及权限');
  const user=db.prepare('SELECT id,username,is_demo,status FROM users WHERE username=?').get(username);
  if(!user||user.is_demo||user.status!=='active')throw new Error('账号不存在、为演示账号或已停用；未授予权限');
  transaction(db,()=>{
    db.prepare("UPDATE users SET role='admin' WHERE id=?").run(user.id);
    db.prepare('INSERT OR REPLACE INTO admin_permissions VALUES (?,?)').run(user.id,JSON.stringify(allPermissions));
    db.prepare('DELETE FROM sessions WHERE user_id=?').run(user.id);
    db.prepare('INSERT INTO admin_audit(actor_id,action,entity,entity_id,summary,created_at) VALUES (?,?,?,?,?,?)').run(user.id,'grant-local','user',user.id,'通过服务器本地命令明确授予管理员权限',Date.now());
  });
  console.log(`已授权 ${user.username} 为管理员，请重新登录。普通注册不会授予管理权限。`);
}finally{db.close();}
