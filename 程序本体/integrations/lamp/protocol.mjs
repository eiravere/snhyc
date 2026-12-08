import { gunzipSync } from 'node:zlib';

// Minimal, bounds-checked Protobuf wire reader. All 64-bit identifiers stay strings.
const MAX_BYTES = 8 * 1024 * 1024;
export function fields(input) {
  const b = Buffer.from(input);
  if (b.length > MAX_BYTES) throw new Error('消息超过大小限制');
  let pos = 0;
  function integer() {
    let n = 0n;
    for (let shift = 0n; shift < 70n; shift += 7n) {
      if (pos >= b.length) throw new Error('消息被截断');
      const c = b[pos++];
      if (shift === 63n && c > 1) throw new Error('无效整数');
      n |= BigInt(c & 127) << shift;
      if (!(c & 128)) return n;
    }
    throw new Error('无效整数');
  }
  const result = new Map();
  let count = 0;
  while (pos < b.length) {
    if (++count > 50000) throw new Error('消息字段过多');
    const tag = integer(), key = Number(tag >> 3n), wire = Number(tag & 7n);
    if (!key || key > 536870911) throw new Error('无效字段编号');
    let value;
    if (wire === 0) value = integer();
    else if ([1, 2, 5].includes(wire)) {
      const size = wire === 2 ? Number(integer()) : wire === 1 ? 8 : 4;
      if (!Number.isSafeInteger(size) || size < 0 || pos + size > b.length) throw new Error('消息被截断');
      value = b.subarray(pos, pos + size); pos += size;
    } else throw new Error('不支持的消息编码');
    if (!result.has(key)) result.set(key, []);
    result.get(key).push({ wire, value });
  }
  return result;
}
const bytes = (f, n) => f.get(n)?.find(x => x.wire === 2)?.value;
const text = (f, n) => bytes(f, n)?.toString('utf8') ?? '';
const num = (f, n) => f.get(n)?.find(x => x.wire === 0)?.value;
const id = (f, n) => { const n0 = num(f, n); return n0 && n0 > 0n ? n0.toString() : ''; };
function nested(f, n) { const b = bytes(f, n); return b ? fields(b) : new Map(); }
export function varint(value) {
  let n = BigInt(value); if (n < 0n) throw new Error('不支持负整数');
  const a = []; do { let c = Number(n & 127n); n >>= 7n; if (n) c |= 128; a.push(c); } while (n);
  return Buffer.from(a);
}
export function integerField(key, value) { return Buffer.concat([varint(key * 8), varint(value)]); }
export function byteField(key, value) {
  const b = Buffer.from(value); return Buffer.concat([varint(key * 8 + 2), varint(b.length), b]);
}
export function ackFrame(logId, internalExt) {
  return Buffer.concat([integerField(2, logId), byteField(7, 'ack'), byteField(8, internalExt)]);
}
export const heartbeatFrame = () => byteField(7, 'hb');

function clubInfo(f) {
  const levelRaw = num(f, 2);
  return {
    name: text(f, 1), level: levelRaw == null ? null : Number(levelRaw),
    anchorId: id(f, 6), status: num(f, 3) == null ? null : Number(num(f, 3)),
  };
}
export function parseUser(raw) {
  const f = fields(raw), fc = nested(f, 24);
  const clubs = [];
  if (bytes(fc, 1)) clubs.push(clubInfo(nested(fc, 1)));
  for (const entry of fc.get(2) ?? []) {
    if (entry.wire !== 2) continue;
    const map = fields(entry.value);
    if (bytes(map, 2)) clubs.push(clubInfo(nested(map, 2)));
  }
  // A badge's image filename can indicate a displayed level, but cannot prove its anchor.
  const badgeLevels = [];
  for (const item of f.get(21) ?? []) {
    if (item.wire !== 2) continue;
    const image = fields(item.value);
    for (const url of image.get(1) ?? []) {
      if (url.wire !== 2) continue;
      const match = url.value.toString().match(/fansclub_(?:new_advanced_)?badge_(\d+)(?:_|\.)/);
      if (match) badgeLevels.push(Number(match[1]));
    }
  }
  return { uid: id(f, 1) || text(f, 1028), secUid: text(f, 46), nickname: text(f, 3), signature: text(f, 5), clubs, badgeLevels };
}
export function parseEvent(method, raw, context) {
  const userField = { WebcastChatMessage: 2, WebcastMemberMessage: 2, WebcastFansclubMessage: 4 }[method];
  if (!userField) return null;
  const f = fields(raw), common = nested(f, 1), roomId = id(common, 3);
  if (roomId && roomId !== context.roomId) return null;
  const userBytes = bytes(f, userField); if (!userBytes) return null;
  const user = parseUser(userBytes);
  const club = user.clubs.find(c => c.anchorId === context.anchorId && Number.isInteger(c.level) && c.level >= 1 && c.level <= 100);
  const timestamp = Number(num(common, 4) ?? 0n);
  return {
    method, roomId: context.roomId, anchorId: context.anchorId,
    messageId: id(common, 2), sentAt: timestamp ? timestamp * (timestamp < 1e11 ? 1000 : 1) : null,
    content: method === 'WebcastChatMessage' ? text(f, 3) : '', user,
    level: club?.level ?? null, clubName: club?.name ?? '', anchorConfirmed: Boolean(club),
    displayedLevel: club?.level ?? user.clubs.find(c => c.level > 0)?.level ?? user.badgeLevels[0] ?? null,
  };
}
export function decodeFrame(raw, context) {
  const frame = fields(raw), payload = bytes(frame, 8);
  if (!payload?.length) return { events: [], ack: null, validResponse: false };
  const compressed = text(frame, 6).toLowerCase() === 'gzip' || (payload[0] === 0x1f && payload[1] === 0x8b);
  const response = fields(compressed ? gunzipSync(payload, { maxOutputLength: MAX_BYTES }) : payload);
  const events = [];
  for (const m of (response.get(1) ?? []).slice(0, 500)) {
    if (m.wire !== 2) continue;
    try {
      const envelope = fields(m.value), body = bytes(envelope, 2);
      if (!body) continue;
      const event = parseEvent(text(envelope, 1), body, context);
      if (event) { event.messageId ||= id(envelope, 3); events.push(event); }
    } catch { /* Isolate malformed individual events; never turn them into verification. */ }
  }
  return { events, validResponse: true, ack: num(response, 9) === 1n ? ackFrame(num(frame, 2) ?? 0n, bytes(response, 5) ?? Buffer.alloc(0)) : null };
}
