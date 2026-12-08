import {DatabaseSync,backup} from 'node:sqlite';
import {mkdirSync,cpSync,existsSync,writeFileSync} from 'node:fs';
import {resolve,join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=dirname(dirname(fileURLToPath(import.meta.url))),source=resolve(process.env.DATA_DIR||join(root,'data'));
const destination=join(process.env.SHINIAN_STATE_DIR||join(root,'.local'),'backups','anchor-upgrade-'+new Date().toISOString().replace(/[:.]/g,'-'));
mkdirSync(destination,{recursive:true});const db=new DatabaseSync(join(source,'shinian.sqlite'),{readOnly:true});
try{
  await backup(db,join(destination,'shinian.sqlite'));
  if(existsSync(join(source,'media')))cpSync(join(source,'media'),join(destination,'media'),{recursive:true,errorOnExist:true});
  const counts={};for(const table of ['users','anchors','gifts','claims','messages'])counts[table]=db.prepare(`SELECT count(*) n FROM ${table}`).get().n;
  writeFileSync(join(destination,'backup.json'),JSON.stringify({createdAt:Date.now(),counts},null,2));console.log('数据库与上传图片已备份：'+destination);
}finally{db.close();}
