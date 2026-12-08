import { randomBytes, timingSafeEqual } from 'node:crypto';
export const makeCode = () => `DY-${randomBytes(5).toString('hex').toUpperCase()}`;
export function sameCode(a, b) {
  const x=Buffer.from(String(a)), y=Buffer.from(String(b));
  return x.length===y.length && timingSafeEqual(x,y);
}
export function isBioBinding(binding) {
  return Boolean(binding && (binding.bindingMethod==='bio' || (!binding.bindingMethod && binding.verifiedAt)));
}
export function matchingIdentity(binding,user) {
  if(!binding||!user)return false;
  if(binding.secUid&&user.secUid){
    if(binding.secUid!==user.secUid)return false;
    return !(binding.uid&&user.uid&&binding.uid!==user.uid);
  }
  return Boolean(binding.uid&&user.uid&&binding.uid===user.uid);
}
export function checkBioProof({challenge,profile,now=Date.now()}) {
  if(!challenge||challenge.mode!=='bio'||challenge.status!=='waiting')return {accepted:false,reason:'当前没有等待中的简介验证'};
  if(now>challenge.expiresAt)return {accepted:false,expired:true,reason:'简介校验码已过期，请重新生成'};
  if(!profile?.secUid||profile.secUid!==challenge.secUid)return {accepted:false,reason:'取得的资料与提交主页的账号标识不一致'};
  if(typeof profile.signature!=='string'||!profile.signature)return {accepted:false,reason:'取得的账号资料没有返回简介，仍未验证'};
  if(challenge.position==='start'&&!profile.signature.trimStart().startsWith(challenge.code))return {accepted:false,reason:'简介开头未找到当前完整校验码。请把码放在第一行最前面，保存后稍等再检查'};
  if(!profile.signature.includes(challenge.code))return {accepted:false,reason:'简介中未找到当前校验码，请确认已保存或等待平台更新'};
  return {accepted:true,binding:{secUid:challenge.secUid,uid:profile.uid||'',nickname:profile.nickname||'',url:challenge.url,verifiedAt:now,bindingMethod:'bio'}};
}
export function passiveLampRecord({binding,event,now=Date.now()}) {
  if(!isBioBinding(binding)||!matchingIdentity(binding,event?.user))return null;
  if(!event.anchorConfirmed||!/^\d+$/.test(event.anchorId||'')||!/^\d+$/.test(event.roomId||''))return null;
  if(!Number.isInteger(event.level)||event.level<1||event.level>100)return null;
  const receivedAt=event.receivedAt||now;
  if(receivedAt<now-5*60*1000||receivedAt>now+60000)return null;
  if(event.sentAt&&(event.sentAt<now-5*60*1000||event.sentAt>now+60000))return null;
  return {secUid:binding.secUid,uid:binding.uid,nickname:event.user.nickname||binding.nickname,
    anchorId:event.anchorId,roomId:event.roomId,clubName:event.clubName,level:event.level,
    verifiedAt:receivedAt,messageId:event.messageId||'',source:'douyin-websocket-passive'};
}
