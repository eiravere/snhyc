// Adapted from Pure Live's douyin_xbogus.dart (AGPL-3.0).
// Source and license attribution: THIRD_PARTY.md.
import { createHash, randomInt } from 'node:crypto';
const alphabet = 'Dkdpgh4ZKsQB80/Mfvw36XI1R25+WUAlEi7NLboqYTOPuzmFjJnryx9HVGcaStCe';
function rc4(key, data) {
  const s = Array.from({ length: 256 }, (_, i) => i); let j = 0;
  for (let i = 0; i < 256; i++) { j = (j + s[i] + key) & 255; [s[i], s[j]] = [s[j], s[i]]; }
  let i = 0; j = 0;
  for (let k = 0; k < data.length; k++) {
    i = (i + 1) & 255; j = (j + s[i]) & 255; [s[i], s[j]] = [s[j], s[i]];
    data[k] ^= s[(s[i] + s[j]) & 255];
  }
}
export function xbogus(stub, counter = 1) {
  if (!/^[a-f0-9]{32}$/i.test(stub)) throw new Error('无效签名摘要');
  const digest = createHash('md5').update(Buffer.from(stub, 'hex')).digest();
  const r1 = randomInt(256), r2 = randomInt(255);
  const payload = [counter & 63, 0, 1, 14, 0x45, 0x3f, digest[14], digest[15], r2, 0];
  payload[9] = payload.slice(0, 9).reduce((a, b) => a ^ b, 0); rc4(r2, payload);
  const data = [0x40 | (r1 & 31), r2, ...payload]; let out = '';
  for (let i = 0; i < data.length; i += 3) {
    const [a, b, c] = data.slice(i, i + 3);
    out += alphabet[a >> 2] + alphabet[((a << 4) | (b >> 4)) & 63] + alphabet[((b << 2) | (c >> 6)) & 63] + alphabet[c & 63];
  }
  return out;
}
