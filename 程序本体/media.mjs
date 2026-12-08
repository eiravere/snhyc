import {mkdirSync,writeFileSync,readFileSync,existsSync,unlinkSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';

export function createMediaStore(dataDirectory) {
  const directory=join(dataDirectory,'media');mkdirSync(directory,{recursive:true});
  function put(input,limit=2*1024*1024) {
    if(typeof input!=='string')throw Object.assign(new Error('图片格式无效'),{status:400});
    if(/^\/assets\/(postcard|tote|cup|box|hero|shinian-anniversary)\.(svg|jpg)$/.test(input))return input;
    const saved=input.match(/^\/media\/([a-f0-9]{64})\.(png|jpg|webp)$/);
    if(saved){if(!existsSync(join(directory,`${saved[1]}.${saved[2]}`)))throw Object.assign(new Error('图片不存在，请重新上传'),{status:400});return input;}
    const match=input.match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/);
    if(!match||input.length>Math.ceil(limit*4/3)+100)throw Object.assign(new Error('请上传大小合适的 PNG、JPG 或 WebP 图片'),{status:400});
    const bytes=Buffer.from(match[2],'base64');if(!bytes.length||bytes.length>limit)throw Object.assign(new Error('图片过大'),{status:400});
    const type=bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))?'png':bytes[0]===255&&bytes[1]===216&&bytes[2]===255?'jpeg':bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP'?'webp':'';
    if(type!==match[1])throw Object.assign(new Error('图片内容与格式不符'),{status:400});
    const name=createHash('sha256').update(bytes).digest('hex')+'.'+(type==='jpeg'?'jpg':type),path=join(directory,name);
    try{writeFileSync(path,bytes,{flag:'wx'});}catch(error){if(error.code!=='EEXIST')throw error;}
    return '/media/'+name;
  }
  function migrate(db) {
    db.exec('BEGIN IMMEDIATE');
    try{
      for(const [table,field] of [['users','avatar'],['anchors','banner'],['gifts','image'],['claims','gift_image']]){
        for(const row of db.prepare(`SELECT id,${field} AS image FROM ${table} WHERE ${field} LIKE 'data:image/%'`).all()){
          try{const url=put(row.image);db.prepare(`UPDATE ${table} SET ${field}=? WHERE id=?`).run(url,row.id);}catch(error){console.warn(`旧图片尚未转换：${table} #${row.id}，${error.message}`);}
        }
      }
      db.exec('COMMIT');
    }catch(error){db.exec('ROLLBACK');throw error;}
  }
  function read(url) {
    const match=url.match(/^\/media\/([a-f0-9]{64})\.(png|jpg|webp)$/);if(!match)return null;
    try{return {bytes:readFileSync(join(directory,`${match[1]}.${match[2]}`)),type:match[2]==='jpg'?'image/jpeg':'image/'+match[2],etag:'"'+match[1]+'"'};}catch{return null;}
  }
  function prune(db,urls){
    for(const url of new Set(urls)){
      const match=url.match(/^\/media\/([a-f0-9]{64}\.(?:png|jpg|webp))$/);if(!match)continue;
      if([['users','avatar'],['anchors','banner'],['anchors','avatar'],['gifts','image'],['claims','gift_image']].some(([table,field])=>db.prepare(`SELECT 1 FROM ${table} WHERE ${field}=? LIMIT 1`).get(url)))continue;
      if(db.prepare('SELECT 1 FROM anchors WHERE banners_json LIKE ? LIMIT 1').get('%'+url+'%'))continue;
      try{unlinkSync(join(directory,match[1]));}catch(error){if(error.code!=='ENOENT')console.warn('未引用图片清理失败：'+error.code);}
    }
  }
  return {put,migrate,read,prune};
}
