import http from 'node:http';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { randomBytes, createHash, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { openDatabase, transaction } from './db.mjs';
import { handleAdmin } from './admin.mjs';
import {accessFor,isManager} from './access.mjs';
import {passwordProblem} from './password-policy.mjs';
import {businessToday,validBirthday,themeName} from './web/shared.js';
import {createMediaStore} from './media.mjs';
import { Collector, resolveProfileTarget, getProfile } from './integrations/lamp/douyin.mjs';
import { makeCode, checkBioProof, passiveLampRecord } from './integrations/lamp/verification.mjs';
import { stopBrowserReads } from './integrations/lamp/browser-profile.mjs';
import {copyProfileAvatar} from './integrations/lamp/avatar.mjs';
import {ownedAnchors,handleAnchor,createClaim,giftAvailability,claimView,claimEvent,userClaimAction,assertRoomOwnership,claimUsage,requireAnchorBinding} from './anchor.mjs';
import {resolveRoom} from './integrations/lamp/douyin.mjs';
import QRCode from 'qrcode';

const root = dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT || 8080);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('PORT 无效');
const origin = process.env.PUBLIC_ORIGIN || '';
if (origin && (new URL(origin).origin !== origin || !origin.startsWith('https://'))) throw new Error('PUBLIC_ORIGIN 必须为准确 HTTPS 来源');
const dataDir = resolve(process.env.DATA_DIR || join(root, 'data'));
const db = openDatabase(dataDir);
const media=createMediaStore(dataDir);media.migrate(db);
const scryptAsync = promisify(scrypt);
const hash = value => createHash('sha256').update(value).digest('hex');
const token = () => randomBytes(32).toString('hex');
const instanceId = process.env.SHINIAN_INSTANCE_ID || token();
const now = () => Date.now();
const jobs = new Map(), challenges = new Map(), rates = new Map();
let browserBusy = false, passwordsBusy = 0;
const origins = new Set([`http://127.0.0.1:${port}`, `http://localhost:${port}`, ...(origin ? [origin] : [])]);
const hosts = new Set([...origins].map(value => new URL(value).host));
const security = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
  ...(origin?{'Strict-Transport-Security':'max-age=86400'}:{}),
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'" };
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const apiReplacer=(key,value)=>key==='is_demo'?Boolean(value):key==='theme'?themeName(value):value;
const send = (res, status, body) => { res.writeHead(status, { ...security, 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(body,apiReplacer)); };
function text(value, max = 200) { if (typeof value !== 'string' || value.trim().length > max) throw fail('填写内容格式或长度不正确'); return value.trim(); }
async function body(req, limit = 65536) {
  if (!(req.headers['content-type'] || '').startsWith('application/json')) throw fail('请求需要使用 JSON 格式', 415);
  let size = 0; const chunks = [];
  for await (const chunk of req) { size += chunk.length; if (size > limit) throw fail('提交内容太大', 413); chunks.push(chunk); }
  try { const parsed = JSON.parse(Buffer.concat(chunks).toString()); if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object') throw new Error(); return parsed; }
  catch { throw fail('无效 JSON'); }
}
function rate(req, bucket, max = 20) {
  const ip = origin ? (req.headers['cf-connecting-ip'] || req.socket.remoteAddress) : req.socket.remoteAddress;
  const key = `${bucket}:${ip}`; let value = rates.get(key);
  if (!value || value.until < now()) { value = { count: 0, until: now() + 60000 }; rates.set(key, value); }
  if (++value.count > max) throw fail('操作太频繁，请稍后再试', 429);
}
async function passwordHash(password, salt = token().slice(0, 32)) {
  if (passwordsBusy >= 3) throw fail('登录请求繁忙，请稍后再试', 429);
  passwordsBusy++;
  try { return `${salt}:${Buffer.from(await scryptAsync(password, salt, 64)).toString('hex')}`; }
  finally { passwordsBusy--; }
}
function session(req) {
  const value = (req.headers.cookie || '').match(/(?:^|;\s*)sn_session=([a-f0-9]{64})(?:;|$)/)?.[1];
  if (!value) return null;
  const row=db.prepare("SELECT s.*,u.is_demo,u.status FROM sessions s JOIN users u ON u.id=s.user_id WHERE token_hash=? AND expires_at>? AND u.status='active'").get(hash(value), now());
  return row?{...row,...accessFor(db,row.user_id)}:null;
}
function issue(res, userId) {
  const value = token();
  db.prepare('INSERT INTO sessions VALUES (?,?,?,?)').run(hash(value), userId, token(), now() + 7 * 86400000);
  res.setHeader('Set-Cookie', `sn_session=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=604800${origin ? '; Secure' : ''}`);
}
function userView(id) { const row=db.prepare('SELECT id,username,nickname,gender,birthday,bio,address,email,phone,avatar,is_demo,status FROM users WHERE id=?').get(id);return row?{...row,...accessFor(db,id)}:null; }
function bindingView(id) {
  const b = db.prepare('SELECT * FROM bindings WHERE user_id=?').get(id);
  return b ? { secUid: b.sec_uid, uid: b.uid, nickname: b.nickname, url: b.profile_url, verifiedAt: b.verified_at, bindingMethod: 'bio' } : null;
}
function getAnchor(id) { const anchor = db.prepare('SELECT * FROM anchors WHERE id=? AND active=1').get(Number(id)); if (!anchor) throw fail('主播不存在或已停用'); return anchor; }
function anchorParameter(value){if(value===null||value===undefined||value==='')return 0;if(!/^\d+$/.test(String(value))||!Number.isSafeInteger(Number(value)))throw fail('主播参数必须为有效数字');return Number(value);}
function view(id, requestedAnchor,includeMessages=true) {
  const anchors = db.prepare('SELECT id,name,intro,theme,is_demo FROM anchors WHERE active=1 ORDER BY is_demo,id').all();
  const requested=anchorParameter(requestedAnchor),preferred=db.prepare('SELECT anchor_id FROM user_preferences WHERE user_id=?').get(id)?.anchor_id;
  const selected=requested||preferred;
  const anchorId = anchors.some(a => a.id === selected) ? selected : (anchors[0]?.id || 0);
  const anchor = db.prepare('SELECT id,name,intro,banner,avatar,banners_json,live_url,announcement,paused,pause_reason,theme,is_demo FROM anchors WHERE id=?').get(anchorId) || {id:0,name:'暂无主播',intro:'主播空间正在准备中',banner:'',is_demo:0};
  const binding = bindingView(id), user = userView(id);
  const lamp = db.prepare('SELECT * FROM lamps WHERE user_id=? AND anchor_id=?').get(id, anchorId);
  const gifts = db.prepare('SELECT * FROM gifts WHERE anchor_id=? AND active=1 ORDER BY level,id').all(anchorId).map(gift => {
    const claims = db.prepare('SELECT * FROM claims WHERE user_id=? AND gift_id=? ORDER BY id DESC').all(id, gift.id).map(claimView);
    const used=claimUsage(db,id,gift.id);
    const remaining = Math.max(0, gift.max_claims - used);
    const availability=giftAvailability(db,gift,lamp,user);
    return { ...gift, claims, used, remaining, ...availability, status: claims.find(c=>!['cancelled','rejected'].includes(c.status))?.status || (availability.eligible ? 'available' : 'locked') };
  });
  const messageRows=includeMessages?db.prepare('SELECT * FROM messages WHERE user_id=? AND anchor_id=? ORDER BY id DESC LIMIT 51').all(id,anchorId):[];
  const messages=messageRows.slice(0,50).reverse();
  const challenge = challenges.get(id);
  const claims=db.prepare('SELECT c.*,a.name AS anchor_name FROM claims c JOIN anchors a ON a.id=c.anchor_id WHERE c.user_id=? ORDER BY c.id DESC').all(id).map(claimView);
  return { user, anchors, anchorId, anchor, binding, lamp: lamp || null, gifts, claims, messages,hasOlderMessages:messageRows.length>50,
    unread: db.prepare("SELECT count(*) AS n FROM messages WHERE user_id=? AND sender IN ('anchor','system') AND read_at IS NULL").get(id).n,
    challenge: challenge ? { ...challenge, status: challenge.expiresAt < now() && challenge.status === 'waiting' ? 'expired' : challenge.status } : null,
    collector: jobs.get(id)?.collector.publicState() || { state: 'idle', messages: 0, frames: 0 },
    listeningAnchor: jobs.get(id)?.anchorId || null, deletionRevision:db.prepare("SELECT value FROM app_meta WHERE key='deletion_revision'").get()?.value||'0',serverTime: now() };
}
function stateUpdates(req,res,s,url){
  const state=view(s.user_id,url.searchParams.get('anchor'),false),raw=url.searchParams.get('v')||'';
  let previous={};if(raw){if(raw.length>2048)throw fail('状态参数过长');try{previous=JSON.parse(Buffer.from(raw,'base64url').toString());if(!previous||typeof previous!=='object'||Array.isArray(previous))throw new Error();}catch{throw fail('状态参数无效');}}
  const groups={profile:{user:state.user,binding:state.binding},catalog:{anchors:state.anchors,anchor:state.anchor,anchorId:state.anchorId,gifts:state.gifts},activity:{lamp:state.lamp,challenge:state.challenge,collector:state.collector,listeningAnchor:state.listeningAnchor,unread:state.unread},history:{claims:state.claims,deletionRevision:state.deletionRevision}};
  const versions={},patch={};for(const [name,group]of Object.entries(groups)){versions[name]=hash(JSON.stringify(group,apiReplacer));if(previous[name]!==versions[name])Object.assign(patch,group);}
  const after=anchorParameter(url.searchParams.get('after'));
  const messages=db.prepare('SELECT * FROM messages WHERE user_id=? AND anchor_id=? AND id>? ORDER BY id LIMIT 50').all(s.user_id,state.anchorId,after);
  const latest=db.prepare('SELECT max(id) AS id FROM messages WHERE user_id=? AND anchor_id=?').get(s.user_id,state.anchorId).id||0;
  const etag='"'+hash(JSON.stringify({versions,latest,anchor:state.anchorId}))+'"';
  if(!Object.keys(patch).length&&!messages.length&&req.headers['if-none-match']===etag){res.writeHead(304,{...security,ETag:etag});res.end();return;}
  res.setHeader('ETag',etag);send(res,200,{patch,versions,messages,anchorId:state.anchorId,serverTime:now(),hasMoreMessages:messages.length===50&&messages.at(-1).id<latest});
}
const avatars = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const server = http.createServer(async (req, res) => {
  try {
    if (!hosts.has(req.headers.host)) throw fail('不支持此访问地址', 403);
    if (req.headers.origin && !origins.has(req.headers.origin)) throw fail('不允许跨站访问', 403);
    const url = new URL(req.url, `http://127.0.0.1:${port}`), path = url.pathname;
    if(origin&&req.headers.host===new URL(origin).host&&req.headers['x-forwarded-proto']==='http'){
      res.writeHead(308,{...security,Location:origin+url.pathname+url.search});res.end();return;
    }
    if (path === '/api/health') return send(res, 200, { ok: true, service:'shinian', instance:instanceId });
    if(path.startsWith('/media/')){
      if(!session(req))throw fail('请先登录',401);if(!['GET','HEAD'].includes(req.method))throw fail('请求方法不支持',405);
      const file=media.read(path);if(!file)throw fail('图片不存在',404);
      const headers={...security,'Content-Type':file.type,'Cache-Control':'private, max-age=31536000, immutable',ETag:file.etag};
      if(req.headers['if-none-match']===file.etag){res.writeHead(304,headers);res.end();return;}
      res.writeHead(200,headers);res.end(req.method==='HEAD'?'':file.bytes);return;
    }
    if (path.startsWith('/api/')) {
      if (req.headers['sec-fetch-site'] === 'cross-site') throw fail('不允许跨站访问', 403);
      if (req.method !== 'GET' && req.headers['x-app-client'] !== 'shinian') throw fail('无效页面请求', 403);
      const s = session(req);
      if (path === '/api/session' && req.method === 'GET') return send(res, 200, s ? { authenticated: true, csrf: s.csrf, ...view(s.user_id, url.searchParams.get('anchor')) } : { authenticated: false });
      if (['/api/login','/api/admin/login','/api/register','/api/demo'].includes(path) && req.method === 'POST') {
        rate(req, 'auth', 15); const input = await body(req);
        if ('role' in input || 'is_admin' in input || 'isAdmin' in input) throw fail('公开注册不能分配管理员权限',403);
        let id;
        if (path === '/api/demo') {
          id = transaction(db, () => {
            const userId = Number(db.prepare('INSERT INTO users(username,password_hash,nickname,is_demo,created_at) VALUES (?,?,?,1,?)').run(`demo_${token().slice(0,16)}`, 'disabled', '体验用户', now()).lastInsertRowid);
            for (const anchor of db.prepare('SELECT id FROM anchors WHERE is_demo=1').all()) {
              db.prepare('INSERT INTO lamps VALUES (?,?,?,?,?,?,?)').run(userId, anchor.id, 'demo-only', 8, now(), 'demo', '{}');
            }
            return userId;
          });
        } else {
          const username = text(input.username, 32).toLowerCase(), password = input.password;
          if (!/^[a-z0-9_]{3,32}$/.test(username)) throw fail('用户名需为 3–32 位字母、数字或下划线');
          if(path==='/api/register'){const problem=passwordProblem(password);if(problem)throw fail(problem);}
          else if (typeof password !== 'string' || [...password].length < 1 || [...password].length > 128) throw fail('密码格式不正确');
          const existing = db.prepare('SELECT * FROM users WHERE username=?').get(username);
          if (path === '/api/register') {
            const problem=passwordProblem(password,username);if(problem)throw fail(problem);
            if (/^(?:admin(?:istrator)?|root|system|superadmin|support|moderator)(?:[_\d].*)?$/.test(username)) throw fail('该名称为系统保留名称，请使用其他用户名',400);
            if (existing) throw fail('这个用户名已被使用', 409);
            const encoded = await passwordHash(password);
            try { id = Number(db.prepare('INSERT INTO users(username,password_hash,nickname,created_at) VALUES (?,?,?,?)').run(username, encoded, username, now()).lastInsertRowid); }
            catch (e) { if (e.message.includes('UNIQUE')) throw fail('这个用户名已被使用', 409); throw e; }
          } else {
            const expected = existing?.password_hash || 'dummy:00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000';
            const computed = await passwordHash(password, expected.split(':')[0]);
            const left = Buffer.from(expected), right = Buffer.from(computed);
            const allowed=existing&&!existing.is_demo&&left.length===right.length&&timingSafeEqual(left,right)&&existing.status==='active'&&(path!=='/api/admin/login'||isManager({...existing,...accessFor(db,existing.id)}));
            if(!allowed)throw fail(path==='/api/admin/login'?'账号或密码不正确，或没有后台访问权限':'用户名或密码不正确',401);
            id = existing.id;
          }
        }
        if (s) db.prepare('DELETE FROM sessions WHERE token_hash=?').run(s.token_hash);
        issue(res, id); return send(res, 200, { ok: true });
      }
      if (!s) throw fail('请先登录', 401);
      if(path==='/api/download'&&req.method==='GET'){
        const claim=db.prepare("SELECT * FROM claims WHERE id=? AND user_id=? AND status IN ('received','pending_receive') AND workflow=''").get(anchorParameter(url.searchParams.get('claim')),s.user_id);
        if(!claim?.file_id)throw fail('请先领取这份电子资料',403);
        const file=db.prepare('SELECT name,bytes FROM anchor_files WHERE id=? AND anchor_id=?').get(claim.file_id,claim.anchor_id);if(!file)throw fail('资料暂不可用，请通过站内信联系主播补发',404);
        res.writeHead(200,{...security,'Content-Type':'application/octet-stream','Content-Disposition':`attachment; filename="download"; filename*=UTF-8''${encodeURIComponent(file.name)}`,'Content-Length':file.bytes.length});res.end(file.bytes);return;
      }
      if(path==='/api/claim/events'&&req.method==='GET'){
        const claim=db.prepare('SELECT id FROM claims WHERE id=? AND user_id=?').get(anchorParameter(url.searchParams.get('claim')),s.user_id);if(!claim)throw fail('领取单不存在',404);
        return send(res,200,{items:db.prepare('SELECT action,note,created_at FROM claim_events WHERE claim_id=? ORDER BY id').all(claim.id)});
      }
      if(path.startsWith('/api/anchor/')){
        if(s.is_demo)throw fail('请注册或登录真实账号后进入主播端',403);
        if(req.method!=='GET'&&req.headers['x-csrf-token']!==s.csrf)throw fail('页面会话失效，请刷新',403);
        if(req.method!=='GET')rate(req,'anchor',100);
        const input=req.method==='POST'?await body(req,['/api/anchor/file','/api/anchor/delivery/file'].includes(path)?28500000:24000000):undefined;
        if(req.method==='GET'&&path==='/api/anchor/bootstrap')return send(res,200,{anchors:ownedAnchors(db,s.user_id),binding:bindingView(s.user_id)});
        if(req.method==='GET'&&path==='/api/anchor/qr'){
          handleAnchor({db,session:s,url:new URL('/api/anchor/state?'+url.searchParams,url),method:'GET',storeImage:media.put});
          const link=(origin||`http://${req.headers.host}`)+'/?anchor='+anchorParameter(url.searchParams.get('anchor'))+'#home';
          const png=await QRCode.toBuffer(link,{width:520,margin:4,errorCorrectionLevel:'M'});res.writeHead(200,{...security,'Content-Type':'image/png'});res.end(png);return;
        }
        if(req.method==='POST'&&['/api/anchor/enroll','/api/anchor/live'].includes(path)){
          rate(req,'anchor-verify',6);
          const binding=requireAnchorBinding(bindingView(s.user_id));
          const live=text(input.live_url,2000),room=await resolveRoom(live);
          assertRoomOwnership(binding,room);
          if(!session(req)||bindingView(s.user_id)?.secUid!==binding.secUid)throw fail('账号状态已变化，请重新登录验证',409);
          const anchorId=transaction(db,()=>{
            const old=path.endsWith('/live')?db.prepare('SELECT * FROM anchors WHERE id=? AND owner_user_id=?').get(anchorParameter(input.anchorId),s.user_id):db.prepare('SELECT * FROM anchors WHERE owner_sec_uid=? OR live_url=? OR live_url=? ORDER BY owner_user_id DESC LIMIT 1').get(binding.secUid,room.url,live);
            if(path.endsWith('/live')&&!old)throw fail('只有主播负责人可以修改直播间',403);
            if(old&&(old.owner_user_id&&old.owner_user_id!==s.user_id))throw fail('该主播已由另一个平台账号开通，请联系平台处理',409);
            if(old&&!old.active)throw fail('该主播已被平台停用，请联系平台处理',403);
            let id=old?.id;const name=old?.name||text(input.name||binding.nickname||room.nickname,80);if(!name)throw fail('请填写主播昵称');
            if(old)db.prepare('UPDATE anchors SET owner_user_id=?,owner_sec_uid=?,owner_uid=?,live_url=?,is_demo=0 WHERE id=?').run(s.user_id,binding.secUid,room.anchorId,room.url,id);
            else id=Number(db.prepare('INSERT INTO anchors(name,live_url,is_demo,owner_user_id,owner_sec_uid,owner_uid) VALUES (?,?,0,?,?,?)').run(name,room.url,s.user_id,binding.secUid,room.anchorId).lastInsertRowid);
            db.prepare("UPDATE gifts SET manual_review=1 WHERE anchor_id=? AND kind<>'digital'").run(id);
            db.prepare('INSERT INTO anchor_audit(anchor_id,actor_id,action,summary,created_at) VALUES (?,?,?,?,?)').run(id,s.user_id,'verify','复用已绑定的抖音账号并核对直播间归属',now());return id;
          });return send(res,200,{ok:true,id:anchorId});
        }
        if(req.method==='GET'&&path==='/api/anchor/service'){
          handleAnchor({db,session:s,url:new URL('/api/anchor/state?'+url.searchParams,url),method:'GET',storeImage:media.put});
          const id=anchorParameter(url.searchParams.get('anchor'));return send(res,200,{jobs:[...jobs.values()].filter(j=>j.anchorId===id).map(j=>{const c=j.collector.publicState();return {state:c.state,error:c.error,frames:c.frames,messages:c.messages};})});
        }
        return send(res,200,handleAnchor({db,session:s,url,method:req.method,input,storeImage:media.put}));
      }
      if (path.startsWith('/api/admin/')) {
        if (!isManager(s)) throw fail('没有后台访问权限',403);
        if (req.method !== 'GET' && req.headers['x-csrf-token'] !== s.csrf) throw fail('页面会话失效，请刷新',403);
        if (req.method !== 'GET') rate(req,'admin',100);
        const input=req.method==='POST'?await body(req,3000000):undefined;
        const value=handleAdmin({db,session:s,url,input,method:req.method,storeImage:media.put,onDeleteMedia:urls=>media.prune(db,urls),
          onDisableUser(userId){jobs.get(userId)?.collector.stop();jobs.delete(userId);challenges.delete(userId);},
          onDisableAnchor(anchorId){for(const [userId,job] of jobs)if(job.anchorId===anchorId){job.collector.stop();jobs.delete(userId);}}
        });
        return send(res,200,value);
      }
      if (req.method === 'GET' && path === '/api/state') return send(res, 200, view(s.user_id, url.searchParams.get('anchor')));
      if(req.method==='GET'&&path==='/api/updates')return stateUpdates(req,res,s,url);
      if(req.method==='GET'&&path==='/api/messages'){
        const anchor=getAnchor(anchorParameter(url.searchParams.get('anchor'))),before=anchorParameter(url.searchParams.get('before'));
        if(!before)throw fail('请指定历史消息位置');
        const rows=db.prepare('SELECT * FROM messages WHERE user_id=? AND anchor_id=? AND id<? ORDER BY id DESC LIMIT 51').all(s.user_id,anchor.id,before);
        return send(res,200,{items:rows.slice(0,50).reverse(),hasOlder:rows.length>50});
      }
      if (req.method !== 'POST') throw fail('请求方法不支持', 405);
      if (req.headers['x-csrf-token'] !== s.csrf) throw fail('页面会话失效，请刷新', 403);
      const input = await body(req, path === '/api/avatar' ? 450000 : 65536), id = s.user_id;
      if ('role' in input || 'is_admin' in input || 'isAdmin' in input) throw fail('用户接口不能修改权限',403);
      if(['/api/claim/edit','/api/claim/cancel'].includes(path))return send(res,200,userClaimAction(db,id,path,input));
      if (path === '/api/logout') {
        db.prepare('DELETE FROM sessions WHERE token_hash=?').run(s.token_hash);
        res.setHeader('Set-Cookie', `sn_session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${origin ? '; Secure' : ''}`);
      } else if(path==='/api/preference'){
        const anchor=getAnchor(anchorParameter(input.anchorId));db.prepare('INSERT OR REPLACE INTO user_preferences VALUES (?,?)').run(id,anchor.id);
      } else if(path==='/api/password'){
        rate(req,'password-change',5);if(s.is_demo)throw fail('演示账号不能修改密码');
        const problem=passwordProblem(input.newPassword,userView(id).username);if(problem)throw fail(problem);
        if(typeof input.currentPassword!=='string'||input.currentPassword.length>256)throw fail('原密码不正确',400);
        const expected=db.prepare('SELECT password_hash FROM users WHERE id=?').get(id).password_hash;
        const computed=await passwordHash(input.currentPassword,expected.split(':')[0]);
        if(Buffer.byteLength(expected)!==Buffer.byteLength(computed)||!timingSafeEqual(Buffer.from(expected),Buffer.from(computed)))throw fail('原密码不正确',400);
        if(input.newPassword===input.currentPassword)throw fail('新密码不能与原密码相同');
        const encoded=await passwordHash(input.newPassword);
        transaction(db,()=>{const result=db.prepare('UPDATE users SET password_hash=? WHERE id=? AND password_hash=?').run(encoded,id,expected);if(!result.changes)throw fail('密码已被其他操作修改，请重新登录',409);db.prepare('DELETE FROM sessions WHERE user_id=?').run(id);});
        issue(res,id);
      } else if (path === '/api/profile') {
        const nickname = text(input.nickname, 40), gender = text(input.gender || '', 10), birthday = text(input.birthday || '', 10);
        if (!nickname) throw fail('请填写昵称');
        if (!['','男','女','不透露'].includes(gender)) throw fail('性别选项无效');
        if(!validBirthday(birthday))throw fail('请填写真实且不晚于今天的生日');
        db.prepare('UPDATE users SET nickname=?,gender=?,birthday=?,bio=?,address=? WHERE id=?').run(nickname,gender,birthday,text(input.bio || '',200),text(input.address || '',500),id);
      } else if (path === '/api/contact') {
        const email = text(input.email || '', 160), phone = text(input.phone || '', 32);
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw fail('邮箱格式不正确');
        if (phone && !/^[+\d\s()-]{5,32}$/.test(phone)) throw fail('电话号码格式不正确');
        db.prepare('UPDATE users SET email=?,phone=? WHERE id=?').run(email,phone,id);
      } else if (path === '/api/avatar') {
        if (typeof input.image !== 'string' || input.image.length > 400000 || !avatars.test(input.image)) throw fail('请选择小于 300KB 的 PNG、JPG 或 WebP 图片');
        db.prepare('UPDATE users SET avatar=? WHERE id=?').run(media.put(input.image,300000),id);
      } else if (path === '/api/claim') {
        rate(req,'claim',30);
        const claim=createClaim(db,id,input);return send(res,200,{ok:true,claimId:claim.id,digital:claim.kind==='digital'});
      } else if (path === '/api/receive') {
        transaction(db,()=>{const c=db.prepare("SELECT * FROM claims WHERE id=? AND user_id=? AND status='pending_receive' AND workflow=''").get(Number(input.claimId),id);if(!c)throw fail('这笔礼物还不能确认收货',409);db.prepare("UPDATE claims SET status='received',received_at=? WHERE id=?").run(now(),c.id);claimEvent(db,c,id,'粉丝确认收货');});
      } else if (path === '/api/message') {
        rate(req,'message',30); const anchor = getAnchor(input.anchorId), content = text(input.content,2000);
        if (!content) throw fail('请输入消息内容');
        db.prepare("INSERT INTO messages(user_id,anchor_id,sender,content,created_at) VALUES (?,?,'user',?,?)").run(id,anchor.id,content,now());
      } else if (path === '/api/messages/read') {
        getAnchor(input.anchorId);
        db.prepare("UPDATE messages SET read_at=? WHERE user_id=? AND anchor_id=? AND sender IN ('anchor','system') AND read_at IS NULL").run(now(),id,Number(input.anchorId));
      } else if (path === '/api/binding/start') {
        rate(req,'binding',10); if (s.is_demo) throw fail('演示账号不绑定真实抖音，请注册自己的账号');
        const target = await resolveProfileTarget(text(input.url,2000));
        challenges.set(id,{ ...target, code: makeCode(), mode:'bio',position:'start',status:'waiting',createdAt:now(),expiresAt:now()+600000 });
      } else if (path === '/api/binding/verify') {
        rate(req,'verify',6); if (browserBusy) throw fail('正在检查另一位用户的简介，请稍后重试',409);
        const challenge = challenges.get(id);
        if (!challenge || challenge.status !== 'waiting' || challenge.expiresAt < now()) throw fail('校验码已失效，请重新获取');
        browserBusy = true;
        try {
          const profile = await getProfile(challenge.url), proof = checkBioProof({challenge,profile});
          if (challenges.get(id) !== challenge) throw fail('本次校验已取消，请重新获取校验码');
          if (!proof.accepted) throw fail(proof.reason);
          let avatar='';try{avatar=await copyProfileAvatar(profile.avatarUrl,media.put);}catch{/* Avatar availability never changes the verified biography result. */}
          if(challenges.get(id)!==challenge)throw fail('本次绑定已取消，请重新校验');
          transaction(db, () => {
            const previous = bindingView(id);
            if(db.prepare('SELECT user_id FROM bindings WHERE sec_uid=? AND user_id<>? LIMIT 1').get(proof.binding.secUid,id))throw fail('该抖音账号已绑定其他平台账号，请使用原账号登录',409);
            if (previous?.secUid !== proof.binding.secUid) db.prepare('DELETE FROM lamps WHERE user_id=?').run(id);
            db.prepare('INSERT OR REPLACE INTO bindings VALUES (?,?,?,?,?,?)').run(id,proof.binding.secUid,proof.binding.uid,proof.binding.nickname,proof.binding.url,proof.binding.verifiedAt);
            if(avatar)db.prepare('UPDATE users SET avatar=? WHERE id=?').run(avatar,id);
          });
          challenge.status = 'verified';
          return send(res,200,{ok:true,avatarSynced:!!avatar});
        } finally { browserBusy = false; }
      } else if (path === '/api/binding/remove') {
        jobs.get(id)?.collector.stop(); jobs.delete(id); challenges.delete(id);
        transaction(db, () => { db.prepare('DELETE FROM bindings WHERE user_id=?').run(id); db.prepare('DELETE FROM lamps WHERE user_id=?').run(id); });
      } else if (path === '/api/lamp/start') {
        rate(req,'lamp',6); const anchor = getAnchor(input.anchorId), binding = bindingView(id);
        if (s.is_demo) throw fail('演示等级仅供体验，请注册账号获取真实灯牌');
        if (!binding) throw fail('请先完成抖音主页绑定');
        if (!anchor.live_url) throw fail('该主播还未设置直播间链接');
        if ([...jobs.values()].filter(j => ['resolving','connecting','listening'].includes(j.collector.state)).length >= 3) throw fail('当前读取人数已满，请稍后重试',409);
        jobs.get(id)?.collector.stop();
        db.prepare("INSERT INTO lamp_verifications(user_id,anchor_id,result,created_at) VALUES (?,?,'开始验证',?)").run(id,anchor.id,now());
        const collector = new Collector(event => {
          if (bindingView(id)?.secUid !== binding.secUid) return;
          const record = passiveLampRecord({ binding,event }); if (!record) return;
          db.prepare('INSERT OR REPLACE INTO lamps VALUES (?,?,?,?,?,?,?)').run(id,anchor.id,binding.secUid,record.level,record.verifiedAt,record.source,JSON.stringify(record));
          db.prepare("INSERT INTO lamp_verifications(user_id,anchor_id,level,result,created_at) VALUES (?,?,?,'成功',?)").run(id,anchor.id,record.level,now());
          collector.stop('complete');
        },state=>{if(['error','timeout'].includes(state))db.prepare('INSERT INTO lamp_verifications(user_id,anchor_id,result,created_at) VALUES (?,?,?,?)').run(id,anchor.id,state==='error'?'连接失败':'超时未读到本人灯牌',now());});
        jobs.set(id,{anchorId:anchor.id,collector}); void collector.start(anchor.live_url);
      } else if (path === '/api/lamp/stop') { jobs.get(id)?.collector.stop(); }
      else throw fail('接口不存在',404);
      return send(res,200,{ok:true});
    }
    if (!['GET','HEAD'].includes(req.method)) throw fail('请求方法不支持',405);
    const assets = { '/':['web/index.html','text/html'], '/app.js':['web/app.js','text/javascript'], '/style.css':['web/style.css','text/css'],
      '/boot.js':['web/boot.js','text/javascript'],'/browser.js':['web/browser.js','text/javascript'],
      '/app.bundle.js':['web/built/app.js','text/javascript'],'/anchor.bundle.js':['web/built/anchor.js','text/javascript'],'/admin.bundle.js':['web/built/admin.js','text/javascript'],
      '/anchor':['web/anchor.html','text/html'],'/anchor/':['web/anchor.html','text/html'],'/anchor.js':['web/anchor.js','text/javascript'],'/anchor.css':['web/anchor.css','text/css'],
      '/admin':['web/admin.html','text/html'],'/admin/':['web/admin.html','text/html'],'/admin.js':['web/admin.js','text/javascript'],'/admin.css':['web/admin.css','text/css'],'/theme.css':['web/theme.css','text/css'],'/theme-engine.js':['web/theme-engine.js','text/javascript'],'/preview':['web/preview.html','text/html'],'/preview/':['web/preview.html','text/html'],'/shared.js':['web/shared.js','text/javascript'],'/assets/shinian-anniversary.jpg':['web/assets/shinian-anniversary.jpg','image/jpeg'],'/assets/anchor_chess.jpg':['web/assets/anchor_chess.jpg','image/jpeg'],'/assets/anchor_candle.jpg':['web/assets/anchor_candle.jpg','image/jpeg'],'/assets/anchor_sky.jpg':['web/assets/anchor_sky.jpg','image/jpeg'] };
    for (const name of ['postcard','tote','cup','box','hero','mark']) assets[`/assets/${name}.svg`] = [`web/assets/${name}.svg`,'image/svg+xml'];
    const asset = assets[path]; if (!asset) throw fail('页面不存在',404);
    res.writeHead(200,{...security,...(path.startsWith('/assets/')?{'Cache-Control':'public, max-age=86400'}:{}),'Content-Type':`${asset[1]}; charset=utf-8`}); res.end(req.method === 'HEAD' ? '' : readFileSync(join(root,asset[0])));
  } catch (error) {
    if (!res.headersSent) send(res,error.status || 400,{error:error.status ? error.message : (error.message?.includes('抖音') || error.message?.includes('简介') || error.message?.includes('主页') ? error.message : '操作未完成，请稍后重试'),code:error.code || ''});
    else res.end();
    if (!error.status) console.error(error.message);
  }
});
const timer = setInterval(() => {
  db.prepare('DELETE FROM sessions WHERE expires_at<?').run(now());
  for (const [key,value] of rates) if (value.until < now()) rates.delete(key);
  for (const [id,value] of challenges) if (value.expiresAt < now()-3600000) challenges.delete(id);
  for (const [id,value] of jobs) if (value.collector.startedAt < now()-3600000) { value.collector.stop(); jobs.delete(id); }
},60000); timer.unref();
server.listen(port,'127.0.0.1',() => console.log(`时念文化已启动\n本机地址：http://127.0.0.1:${port}\n${origin ? `内测地址：${origin}` : '公网分享请运行 npm.cmd run share'}\n`));
server.on('error',error => { console.error(error.code === 'EADDRINUSE' ? '端口已占用，请先停止旧服务' : error.message); process.exitCode = 1; });
async function shutdown() {
  for (const value of jobs.values()) value.collector.stop();
  await stopBrowserReads(); clearInterval(timer); server.closeAllConnections(); server.close(() => { db.close(); process.exit(0); });
}
process.on('SIGINT',shutdown); process.on('SIGTERM',shutdown);
