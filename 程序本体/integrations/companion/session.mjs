// Reuse only this Windows user's Douyin Live Studio session. Secrets never enter logs.
import {copyFileSync,readFileSync,writeFileSync,mkdirSync,unlinkSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {createDecipheriv,createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';

const names=new Set(['sessionid','sessionid_ss','sid_tt','sid_guard','uid_tt','uid_tt_ss','passport_csrf_token','passport_csrf_token_default','ttwid','odin_tt']);
export const profileDirectory=()=>join(process.env.APPDATA||'', 'webcast_mate');
const problem=(message,code)=>Object.assign(new Error(message),{code});
function unprotect(bytes){
  if(process.platform!=='win32')throw problem('登录状态只能由原 Windows 用户在本机读取','AUTH_WINDOWS');
  const command="Add-Type -AssemblyName System.Security; $b=[Convert]::FromBase64String([Console]::In.ReadToEnd().Trim()); $v=[Security.Cryptography.ProtectedData]::Unprotect($b,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Out.Write([Convert]::ToBase64String($v))";
  try{return Buffer.from(execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',command],{input:Buffer.from(bytes).toString('base64'),encoding:'utf8',windowsHide:true,timeout:15000,stdio:['pipe','pipe','pipe']}).trim(),'base64');}
  catch{throw problem('Windows 无法解锁此账号的直播伴侣登录状态，请用主播本人的 Windows 账号运行','AUTH_DECRYPT');}
}

export function saveAuthorizedCookie(directory,cookie){
  if(process.platform!=='win32')throw problem('请在主播的 Windows 电脑上连接','AUTH_WINDOWS');
  if(typeof cookie!=='string'||!/(?:^|; )sessionid=/.test(cookie)||/[\r\n]/.test(cookie))throw problem('授权会话格式不正确','AUTH_FORMAT');
  const command="Add-Type -AssemblyName System.Security; $b=[Convert]::FromBase64String([Console]::In.ReadToEnd().Trim()); $v=[Security.Cryptography.ProtectedData]::Protect($b,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Out.Write([Convert]::ToBase64String($v))";
  let protectedCookie;
  try{protectedCookie=execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',command],{input:Buffer.from(cookie).toString('base64'),encoding:'utf8',windowsHide:true,timeout:15000,stdio:['pipe','pipe','pipe']}).trim();}
  catch{throw problem('Windows 无法加密采集器授权状态','AUTH_ENCRYPT');}
  mkdirSync(directory,{recursive:true});
  writeFileSync(join(directory,'session.encrypted.json'),JSON.stringify({version:2,preparedAt:Date.now(),protectedCookie}),{mode:0o600});
}

export function prepareSession(profile,directory){
  mkdirSync(directory,{recursive:true});
  const temporary=join(directory,'cookie-copy-'+process.pid+'-'+Date.now()+'.sqlite');
  let db;
  try{
    copyFileSync(join(profile,'Network','Cookies'),temporary);
    db=new DatabaseSync(temporary,{readOnly:true});
    const rows=db.prepare('SELECT host_key,name,value,encrypted_value,expires_utc FROM cookies').all()
      .filter(r=>names.has(r.name)&&/^(?:\.)?(?:[a-z0-9-]+\.)*(?:douyin\.com|amemv\.com)$/.test(r.host_key))
      .map(r=>({host:r.host_key,name:r.name,plain:r.value||'',encrypted:Buffer.from(r.encrypted_value).toString('base64'),expires:String(r.expires_utc)}));
    if(!rows.some(r=>['sessionid','sid_tt'].includes(r.name)))throw problem('直播伴侣中没有找到可用的主播登录状态，请先正常登录直播伴侣','AUTH_MISSING');
    const localState=JSON.parse(readFileSync(join(profile,'Local State'),'utf8'));
    const key=localState.os_crypt?.encrypted_key;
    if(!key)throw problem('直播伴侣的登录加密格式不受支持','AUTH_FORMAT');
    // DPAPI encrypt even legacy plain cookie values before saving our filtered snapshot.
    if(rows.some(r=>r.plain))throw problem('发现旧版明文登录格式，本采集器不会保存明文登录信息','AUTH_FORMAT');
    const snapshot={version:1,preparedAt:Date.now(),key,rows:rows.map(({plain,...row})=>row)};
    writeFileSync(join(directory,'session.encrypted.json'),JSON.stringify(snapshot),{mode:0o600});
    return {preparedAt:snapshot.preparedAt,cookieCount:rows.length};
  }catch(error){
    if(['EBUSY','EACCES','EPERM','UNKNOWN'].includes(error.code))throw problem('直播伴侣正在锁定登录文件。首次连接需退出直播伴侣后运行 --prepare；之后开启监控即可自动采集','AUTH_LOCKED');
    throw error;
  }finally{db?.close();if(existsSync(temporary))unlinkSync(temporary);}
}

export function sessionCookie(directory,host='webcast.amemv.com'){
  if(host!=='webcast.amemv.com')throw problem('登录信息仅可用于直播伴侣的抖音数据接口','AUTH_HOST');
  const path=join(directory,'session.encrypted.json');
  if(!existsSync(path))throw problem('尚未连接直播伴侣登录状态，请先运行首次连接命令 --prepare','AUTH_REQUIRED');
  const snapshot=JSON.parse(readFileSync(path,'utf8'));
  if(snapshot.version===2&&typeof snapshot.protectedCookie==='string'){
    const bytes=unprotect(Buffer.from(snapshot.protectedCookie,'base64'));
    try{const cookie=bytes.toString('utf8');if(!/(?:^|; )sessionid=/.test(cookie)||/[\r\n]/.test(cookie))throw problem('授权会话格式不正确','AUTH_FORMAT');return cookie;}finally{bytes.fill(0);}
  }
  if(snapshot.version!==1||!Array.isArray(snapshot.rows))throw problem('登录快照格式不正确，请重新连接','AUTH_FORMAT');
  const protectedKey=Buffer.from(snapshot.key,'base64');
  if(protectedKey.subarray(0,5).toString()!=='DPAPI')throw problem('不支持此登录加密版本','AUTH_FORMAT');
  const key=unprotect(protectedKey.subarray(5));
  try{
    const result=[];
    for(const row of snapshot.rows){
      const domain=String(row.host).replace(/^\./,'');
      if(!names.has(row.name)||!(host===domain||host.endsWith('.'+domain)))continue;
      const expiry=BigInt(row.expires||'0');
      if(expiry>0n&&expiry/1000000n-11644473600n<=BigInt(Math.floor(Date.now()/1000)))continue;
      const value=Buffer.from(row.encrypted,'base64'),prefix=value.subarray(0,3).toString();
      let plain;
      if(prefix==='v10'||prefix==='v11'){
        const decipher=createDecipheriv('aes-256-gcm',key,value.subarray(3,15));
        decipher.setAuthTag(value.subarray(-16));
        plain=Buffer.concat([decipher.update(value.subarray(15,-16)),decipher.final()]);
        const digest=createHash('sha256').update(row.host).digest();
        if(plain.length>=32&&plain.subarray(0,32).equals(digest))plain=plain.subarray(32);
      }else if(prefix==='v20')throw problem('此版本采用应用绑定加密，无法由外部采集器读取；需要另行连接主播授权会话','AUTH_APP_BOUND');
      else plain=unprotect(value);
      const text=plain.toString('utf8');
      if(text&&!/[\x00-\x20;\x7f]/.test(text))result.push(row.name+'='+text);
      plain.fill(0);
    }
    if(!result.some(s=>s.startsWith('sessionid=')||s.startsWith('sid_tt=')))throw problem('登录状态没有此抖音数据域名的有效会话，需要重新连接','AUTH_MISSING');
    return result.join('; ');
  }finally{key.fill(0);}
}
