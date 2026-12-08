import { createHash, randomBytes, randomInt } from 'node:crypto';
import WebSocket from 'ws';
import { xbogus } from './signature.mjs';
import { decodeFrame, heartbeatFrame } from './protocol.mjs';
import { readBrowserProfile } from './browser-profile.mjs';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36';
const HOSTS = new Set(['douyin.com', 'www.douyin.com', 'live.douyin.com', 'v.douyin.com', 'webcast.amemv.com', 'www.iesdouyin.com']);
export function douyinUrl(input) {
  const match = String(input ?? '').match(/https?:\/\/[^\s<>"\u3000]+/);
  if (!match) throw new Error('请粘贴包含 https:// 的抖音分享链接');
  let u;
  try { u = new URL(match[0].replace(/[，。；！）】]+$/u, '')); } catch { throw new Error('链接格式不正确'); }
  if (u.protocol !== 'https:' || !HOSTS.has(u.hostname) || u.username || u.password || u.port) throw new Error('仅支持抖音官方 HTTPS 分享链接');
  return u;
}
function accessError(status) {
  if ([403, 429, 412].includes(status)) return new Error(`抖音限制了当前请求（HTTP ${status}），本次已停止。请稍后在手机网络下重试。`);
  return new Error(`抖音返回 HTTP ${status}，未取得数据`);
}
export async function request(url, { cookie = '', timeout = 15000 } = {}) {
  let u = douyinUrl(String(url)); const cookies = new Map();
  for (let hop = 0; hop < 6; hop++) {
    const r = await fetch(u, {
      redirect: 'manual', signal: AbortSignal.timeout(timeout),
      headers: { 'User-Agent': UA, 'Accept-Language': 'zh-CN,zh;q=0.9', ...(cookie ? { Cookie: cookie } : {}) },
    });
    for (const c of r.headers.getSetCookie?.() ?? []) {
      const first = c.split(';')[0], i = first.indexOf('='); if (i > 0) cookies.set(first.slice(0, i), first.slice(i + 1));
    }
    if ([301, 302, 303, 307, 308].includes(r.status)) {
      const location = r.headers.get('location'); await r.body?.cancel();
      if (!location) throw new Error('分享链接没有返回目标地址');
      u = douyinUrl(new URL(location, u).href); continue;
    }
    if (!r.ok) { await r.body?.cancel(); throw accessError(r.status); }
    let size = 0; const parts = [];
    for await (const part of r.body ?? []) {
      size += part.length; if (size > 5 * 1024 * 1024) throw new Error('页面数据过大，已停止读取'); parts.push(part);
    }
    return { url: u, body: Buffer.concat(parts).toString('utf8'), cookies };
  }
  throw new Error('分享链接跳转过多');
}
function challengePage(s) {
  return /<title>\s*(?:验证中心|安全验证|Security Verification)/i.test(s) || /captcha_container|verify-center|secsdk-captcha/i.test(s)
    || /__ac_signature\s*=\s*window\.byted_acrawler\.sign/.test(s);
}
function objectAfter(s, offset) {
  const start = s.indexOf('{', offset); if (start < 0) return null;
  let quote = false, escape = false, depth = 0;
  for (let i = start; i < s.length && i - start < 1500000; i++) {
    const c = s[i];
    if (quote) { if (escape) escape = false; else if (c === '\\') escape = true; else if (c === '"') quote = false; continue; }
    if (c === '"') quote = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) { try { return JSON.parse(s.slice(start, i + 1)); } catch { return null; } }
  }
  return null;
}
function walk(root, predicate, maxNodes = 25000) {
  const queue = [root], seen = new Set(); let count = 0;
  while (queue.length && ++count <= maxNodes) {
    const x = queue.pop(); if (!x || typeof x !== 'object' || seen.has(x)) continue;
    seen.add(x); if (predicate(x)) return x;
    for (const value of Object.values(x)) if (value && typeof value === 'object') queue.push(value);
  }
  return null;
}
export function embeddedObjects(html) {
  const objects = [], flight = [];
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const [, attrs, raw] = m; let s = raw.trim();
    if (/id=["']RENDER_DATA["']/i.test(attrs)) { try { s = decodeURIComponent(s); } catch {} }
    if (/application\/json|__NEXT_DATA__|RENDER_DATA/i.test(attrs)) { try { objects.push(JSON.parse(s)); } catch {} }
    for (const name of ['_ROUTER_DATA', '__INITIAL_STATE__', '__NEXT_DATA__']) {
      const at = s.indexOf(name); if (at >= 0) { const x = objectAfter(s, at + name.length); if (x) objects.push(x); }
    }
    // Flight data is transport text, not executable code. Concatenate chunks before
    // parsing length-prefixed T records: a record may cross multiple script tags.
    if (/self\.__next_f|self\.__pace_f|self\.__rsc_f/.test(s)) {
      const match = s.match(/self\.(?:__next_f|__pace_f|__rsc_f)\.push\(([\s\S]*)\)\s*;?$/);
      if (match) try { const x = JSON.parse(match[1]); if (x[0] === 1 && typeof x[1] === 'string') flight.push(x[1]); } catch {}
    }
  }
  const stream = Buffer.from(flight.join('')); let pos = 0, count = 0;
  while (pos < stream.length && ++count < 10000) {
    if (stream[pos] === 10) { pos++; continue; }
    const colon = stream.indexOf(58, pos); if (colon < 0 || colon - pos > 10) break;
    if (!/^[a-f0-9]+$/i.test(stream.subarray(pos, colon).toString())) break;
    pos = colon + 1; let value;
    if (stream[pos] === 84) {
      const comma = stream.indexOf(44, pos); if (comma < 0 || comma - pos > 10) break;
      const size = parseInt(stream.subarray(pos + 1, comma).toString(), 16);
      if (!Number.isSafeInteger(size) || size < 0 || comma + 1 + size > stream.length) break;
      value = stream.subarray(comma + 1, comma + 1 + size).toString(); pos = comma + 1 + size;
    } else {
      let end = stream.indexOf(10, pos); if (end < 0) end = stream.length;
      value = stream.subarray(pos, end).toString(); pos = end + 1;
    }
    try {
      let object;
      try { object = JSON.parse(value); }
      catch { if (value.startsWith('{\\"') || value.startsWith('[\\"')) object = JSON.parse(JSON.parse(`"${value}"`)); }
      if (typeof object === 'string') { try { object = JSON.parse(object); } catch {} }
      if (object && typeof object === 'object') objects.push(object);
    } catch {}
  }
  return objects;
}
export function parseRoomPage(html) {
  for (const root of embeddedObjects(html)) {
    const state = walk(root, x => x.roomStore?.roomInfo?.room?.id_str && x.roomStore.roomInfo.room.owner);
    if (state) return state.roomStore.roomInfo.room;
    const mobile = walk(root, x => typeof x.room?.idStr === 'string' && typeof x.room.owner?.idStr === 'string');
    if (mobile) return { ...mobile.room, id_str: mobile.room.idStr, owner: { ...mobile.room.owner, id_str: mobile.room.owner.idStr } };
  }
  return null;
}
export function extractProfileAvatar(html,secUid) {
  for(const root of embeddedObjects(html)){
    const user=walk(root,item=>(item.sec_uid??item.secUid)===secUid&&!!(item.avatar_medium||item.avatarMedium||item.avatar_thumb||item.avatarThumb||item.avatar_larger||item.avatarLarger));
    if(!user)continue;
    for(const avatar of [user.avatar_medium,user.avatarMedium,user.avatar_thumb,user.avatarThumb,user.avatar_larger,user.avatarLarger]){
      const urls=avatar?.url_list||avatar?.urlList;
      if(Array.isArray(urls)){const url=urls.find(value=>typeof value==='string'&&value.startsWith('https://'));if(url)return url;}
    }
  }
  return '';
}
export function parseProfile(html, secUid) {
  const roots = embeddedObjects(html);
  // Limit extraction to complete JSON objects and match the exact requested account.
  for (const s of [html, html.replaceAll('\\"', '"')]) {
    for (const m of s.matchAll(/"(?:userInfo|user_info|user)"\s*:/g)) {
      const x = objectAfter(s, m.index + m[0].length); if (x) roots.push(x);
      if (roots.length > 100) break;
    }
  }
  for (const root of roots) {
    const user = walk(root, x => (x.sec_uid ?? x.secUid) === secUid && typeof x.signature === 'string');
    if (!user) continue;
    // Numeric IDs larger than 2^53 from JSON numbers are not safe to match.
    const rawUid = user.uid ?? user.id_str ?? user.id;
    const uid = typeof rawUid === 'string' && /^\d+$/.test(rawUid) ? rawUid : Number.isSafeInteger(rawUid) ? String(rawUid) : '';
    const avatar=user.avatar_larger||user.avatarLarger||user.avatar_medium||user.avatarMedium||user.avatar_thumb||user.avatarThumb;
    const avatarUrl=Array.isArray(avatar?.url_list)?avatar.url_list[0]:Array.isArray(avatar?.urlList)?avatar.urlList[0]:'';
    return { secUid, uid, nickname: String(user.nickname ?? user.nickName ?? ''), signature: user.signature,avatarUrl:typeof avatarUrl==='string'?avatarUrl:'' };
  }
  return null;
}
export function profileTarget(url) {
  const u = douyinUrl(String(url));
  const pathUid = u.pathname.match(/\/(?:share\/)?user\/([^/?]+)/)?.[1];
  const queryUid = u.searchParams.get('sec_uid') || u.searchParams.get('sec_user_id');
  if (pathUid && queryUid && pathUid !== queryUid) throw new Error('主页链接中的账号标识互相矛盾，请重新复制链接');
  const secUid = pathUid || queryUid;
  if (!secUid || !/^MS4w[\w-]+$/.test(secUid)) return null;
  if (!u.pathname.match(/\/(?:share\/)?user\//) && !['www.iesdouyin.com','www.douyin.com'].includes(u.hostname)) return null;
  return { secUid, url: `https://www.douyin.com/user/${secUid}` };
}
export async function resolveProfileTarget(input) {
  const u = douyinUrl(input), direct = profileTarget(u.href);
  if (direct) return direct;
  const page = await request(u.href), target = profileTarget(page.url.href);
  if (!target) throw new Error('没有解析到个人主页标识，请使用个人主页分享链接');
  return target;
}
export async function getProfile(input) {
  const target = await resolveProfileTarget(input);
  return readBrowserProfile(target);
}
export async function resolveRoom(input) {
  const page = await request(douyinUrl(input));
  if (challengePage(page.body)) throw new Error('抖音要求安全验证，本次连接已停止');
  let webRid = page.url.hostname === 'live.douyin.com' ? page.url.pathname.match(/^\/(\d+)/)?.[1] : '';
  webRid ||= page.url.searchParams.get('web_rid') ?? '';
  let room = parseRoomPage(page.body), outer;
  const reflowId = page.url.pathname.match(/^\/douyin\/webcast\/reflow\/(\d+)\/?$/)?.[1];
  if (reflowId && room && room.id_str !== reflowId) throw new Error('分享页返回的房间标识不一致，已停止读取');
  webRid ||= typeof room?.owner?.webRid === 'string' ? room.owner.webRid : '';
  if (!/^\d{5,25}$/.test(webRid)) throw new Error('未识别到直播间号码。请在抖音直播间使用“分享 → 复制链接”。');
  let ttwid = page.cookies.get('ttwid') ?? '';
  if (!ttwid) { const home = await request('https://live.douyin.com/'); ttwid = home.cookies.get('ttwid') ?? ''; }
  if (!ttwid) throw new Error('抖音没有返回访客会话，当前网络下无法建立弹幕连接');
  if (!room) {
    const params = new URLSearchParams({ aid: '6383', app_name: 'douyin_web', live_id: '1', device_platform: 'web', language: 'zh-CN', enter_from: 'web_live', cookie_enabled: 'true', web_rid: webRid });
    const response = await request(`https://live.douyin.com/webcast/room/web/enter/?${params}`, { cookie: `ttwid=${ttwid}` });
    let data; try { data = JSON.parse(response.body); } catch { throw new Error('网页与直播间接口均没有返回可用房间信息，可能需要登录或验证'); }
    outer = data.data; room = outer?.data?.[0];
  }
  if (!room) throw new Error('没有取得直播间信息，主播可能未开播或当前接口不可用');
  const roomId = String(room.id_str ?? outer?.enter_room_id ?? '');
  const anchor = room.owner ?? outer?.user;
  const rawAnchorId = anchor?.id_str ?? anchor?.uid ?? anchor?.id;
  const anchorId = typeof rawAnchorId === 'string' ? rawAnchorId : Number.isSafeInteger(rawAnchorId) ? String(rawAnchorId) : '';
  if (!/^\d+$/.test(roomId) || !/^\d+$/.test(anchorId)) throw new Error('缺少可靠的直播间或主播标识，无法核对灯牌归属');
  if (Number(room.status) === 4 || Number(room.status) === 3) throw new Error('直播间已结束，请等主播开播后再试');
  return { webRid, roomId, anchorId, secUid: String(anchor?.sec_uid ?? anchor?.secUid ?? ''), nickname: String(anchor?.nickname ?? ''), title: String(room.title ?? ''), ttwid, url: `https://live.douyin.com/${webRid}` };
}
function socketUrl(room) {
  const uniqueId = (7300000000000000000n + BigInt(randomInt(1e12))).toString();
  const signing = { live_id: '1', aid: '6383', version_code: '180800', webcast_sdk_version: '1.0.15', room_id: room.roomId, sub_room_id: '', sub_channel_id: '', did_rule: '3', user_unique_id: uniqueId, device_platform: 'web', device_type: '', ac: '', identity: 'audience' };
  const digest = createHash('md5').update(Object.entries(signing).map(([k,v]) => `${k}=${v}`).join(',')).digest('hex');
  const params = new URLSearchParams({
    app_name: 'douyin_web', version_code: '180800', webcast_sdk_version: '1.0.15', update_version_code: '1.0.15', compress: 'gzip', cursor: `h-1_t-${Date.now()}_r-1_d-1_u-1`, host: 'https://live.douyin.com', aid: '6383', live_id: '1', did_rule: '3', debug: 'false', maxCacheMessageNumber: '20', endpoint: 'live_pc', support_wrds: '1', im_path: '/webcast/im/fetch/', user_unique_id: uniqueId, device_platform: 'web', cookie_enabled: 'true', screen_width: '1920', screen_height: '1080', browser_language: 'zh-CN', browser_platform: 'Win32', browser_name: 'Mozilla', browser_version: UA.slice(8), browser_online: 'true', tz_name: 'Asia/Shanghai', identity: 'audience', room_id: room.roomId, need_persist_msg_count: '15', heartbeatDuration: '0', signature: xbogus(digest),
  });
  return `wss://webcast100-ws-web-lq.douyin.com/webcast/im/push/v2/?${params}`;
}
export class Collector {
  state = 'idle'; error = ''; recent = []; userEvents = []; frames = 0; messages = 0; startedAt = null; room = null; generation = 0;
  constructor(onEvent = () => {}, onClose = () => {}) { this.onEvent = onEvent; this.onClose = onClose; }
  async start(input) {
    this.stop(); const generation = this.generation; this.state = 'resolving'; this.error = '';
    this.recent = []; this.userEvents = []; this.frames = 0; this.messages = 0; this.decodeErrors = 0; this.room = null; this.startedAt = Date.now();
    try {
      const room = await resolveRoom(input); if (generation !== this.generation) return;
      this.room = room; this.state = 'connecting';
      const ws = new WebSocket(socketUrl(room), { handshakeTimeout: 15000, maxPayload: 8 * 1024 * 1024, headers: { 'User-Agent': UA, Origin: 'https://live.douyin.com', Cookie: `ttwid=${room.ttwid}` } });
      this.ws = ws;
      this.deadline = setTimeout(() => this.stop('timeout'), 5 * 60 * 1000);
      this.readyTimeout = setTimeout(() => this.fail('连接后未收到有效直播数据，请停止后重试'), 25000);
      ws.on('open', () => {
        if (generation !== this.generation) return;
        ws.send(heartbeatFrame());
        this.heartbeat = setInterval(() => { if (ws.readyState === WebSocket.OPEN) ws.send(heartbeatFrame()); }, 10000);
      });
      ws.on('message', raw => {
        if (generation !== this.generation) return;
        try {
          const decoded = decodeFrame(raw, room); if (!decoded.validResponse) return;
          this.frames++; this.state = 'listening'; clearTimeout(this.readyTimeout);
          if (decoded.ack && ws.readyState === WebSocket.OPEN) ws.send(decoded.ack);
          for (const event of decoded.events) {
            this.messages++;
            if (event.messageId) { this.seen ??= new Set(); if (this.seen.has(event.messageId)) continue; this.seen.add(event.messageId); if (this.seen.size > 2000) this.seen.delete(this.seen.values().next().value); }
            event.receivedAt = Date.now();
            // Keep only a short-lived identity/grade cache, never comments or bios.
            this.userEvents.unshift({ method:event.method,roomId:event.roomId,anchorId:event.anchorId,messageId:event.messageId,sentAt:event.sentAt,receivedAt:event.receivedAt,user:{uid:event.user.uid,secUid:event.user.secUid,nickname:event.user.nickname},level:event.level,clubName:event.clubName,anchorConfirmed:event.anchorConfirmed });
            this.userEvents.length = Math.min(this.userEvents.length,100);
            this.recent.unshift({ nickname: event.user.nickname || '未返回昵称', level: event.displayedLevel, anchorConfirmed: event.anchorConfirmed, kind: event.method === 'WebcastChatMessage' ? '弹幕' : '互动', time: event.receivedAt }); this.recent.length = Math.min(this.recent.length, 12);
            this.onEvent(event);
          }
        } catch { this.decodeErrors = (this.decodeErrors ?? 0) + 1; }
      });
      ws.on('error', error => {
        const code = /^[A-Z_0-9]{1,40}$/.test(error.code ?? '') ? error.code : '';
        const status = String(error.message ?? '').match(/response:\s*(\d{3})/i)?.[1];
        const detail = status ? `（HTTP ${status}）` : code ? `（${code}）` : '';
        if (generation === this.generation) this.fail(`抖音弹幕连接失败${detail}，可能是网络、接口签名变化或访问限制。本次已停止。`);
      });
      ws.on('close', () => { if (generation === this.generation) this.fail('弹幕连接已断开，请重新开始验证'); });
    } catch (error) { if (generation === this.generation) this.fail(error.message || '连接失败'); }
  }
  fail(message) { this.stop('error'); this.error = message; }
  stop(state = 'idle') {
    this.generation++; clearInterval(this.heartbeat); clearTimeout(this.deadline); clearTimeout(this.readyTimeout);
    if (this.ws) { this.ws.removeAllListeners(); this.ws.on('error', () => {}); this.ws.terminate(); this.ws = null; }
    this.seen = new Set(); this.state = state; this.onClose(state);
  }
  publicState() {
    const { ttwid, ...room } = this.room ?? {};
    return { state: this.state, error: this.error, room: Object.keys(room).length ? room : null, frames: this.frames, messages: this.messages, startedAt: this.startedAt, recent: this.recent, decodeErrors: this.decodeErrors ?? 0 };
  }
}
