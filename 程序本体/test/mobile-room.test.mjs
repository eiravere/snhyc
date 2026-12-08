import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRoomPage,extractProfileAvatar } from '../integrations/lamp/douyin.mjs';
test('手机分享页 RSC 精确提取字符串房间及主播标识，不使用已损失精度的数字',()=>{
  const data=['$','$L7',null,{data:{room:{id:7716093374549560000,idStr:'7716093374549560114',owner:{id:362176180152970,idStr:'362176180152970',webRid:'881725712734',nickname:'示例主播'}}}}];
  const record=`5:${JSON.stringify(data)}\n`;
  const split=83;
  const html=[record.slice(0,split),record.slice(split)].map(chunk=>`<script>self.__rsc_f.push(${JSON.stringify([1,chunk])})</script>`).join('');
  const room=parseRoomPage(html);
  assert.equal(room.id_str,'7716093374549560114');assert.equal(room.owner.id_str,'362176180152970');assert.equal(room.owner.webRid,'881725712734');
});

test('头像从目标账号数据提取，不依赖简介字段，不混用其他账号头像',()=>{
  const html='<script type="application/json">'+JSON.stringify({users:[
    {secUid:'other',avatarMedium:{urlList:['https://p3.douyinpic.com/other.webp']}},
    {sec_uid:'target',avatar_medium:{url_list:['https://p3.douyinpic.com/target.webp']}}
  ]})+'</script>';
  assert.equal(extractProfileAvatar(html,'target'),'https://p3.douyinpic.com/target.webp');
  assert.equal(extractProfileAvatar(html,'missing'),'');
});
