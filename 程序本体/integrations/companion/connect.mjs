// One-time manual sign-in; collecting subsequent broadcasts requires no UI actions.
import {chromium} from 'playwright-core';
import {join} from 'node:path';
import {browserInfo} from '../lamp/browser-profile.mjs';
import {saveAuthorizedCookie} from './session.mjs';
import {fetchRank,saveCapture} from './collector.mjs';

export async function connectBrowser(directory,room,log){
  const {executable}=browserInfo();if(!executable)throw new Error('没有找到 Edge 或 Chrome，无法打开首次授权页面');
  const context=await chromium.launchPersistentContext(join(directory,'authorization-browser'),{executablePath:executable,headless:false,chromiumSandbox:true,locale:'zh-CN',viewport:{width:1100,height:850}});
  try{
    const page=context.pages()[0]||await context.newPage();
    await page.goto('https://anchor.douyin.com/',{waitUntil:'domcontentloaded',timeout:30000});
    log('首次连接：请在打开的官方主播后台登录目标主播账号。程序不会替你输入密码或验证码；不会关闭直播伴侣。');
    const started=Date.now();let attempts=0;
    while(Date.now()-started<8*60000){
      const cookies=await context.cookies();
      const names=new Set(['sessionid','sessionid_ss','sid_tt','sid_guard','uid_tt','uid_tt_ss','passport_csrf_token','passport_csrf_token_default','ttwid','odin_tt']);
      const candidates=cookies.filter(c=>names.has(c.name)&&/(?:^|\.)(douyin\.com|amemv\.com)$/.test(c.domain.replace(/^\./,'')));
      const byName=new Map(candidates.map(c=>[c.name,c.value]));
      if(byName.get('sessionid')){
        const cookie=[...byName].filter(([key,value])=>!/[;\r\n]/.test(key+value)).map(([key,value])=>key+'='+value).join('; ');
        try{
          // Only accept a sign-in that actually reads this broadcaster's saved room.
          const rank=await fetchRank(room,cookie);
          saveAuthorizedCookie(directory,cookie);
          const saved=saveCapture(join(directory,'sessions'),room,rank);
          log('授权与本场真实读取成功',{roomId:room.roomId,total:rank.total,received:rank.received,complete:rank.complete,changed:saved.changed});
          return rank;
        }catch(error){
          attempts++;
          if(attempts===1||attempts%4===0)log('网页已登录，但本场数据接口尚未接受此会话',{code:error.code||'ERROR',error:error.message});
          if(error.code&&!['AUTH_EXPIRED','HTTP_ERROR','UPSTREAM_REJECTED'].includes(error.code))throw error;
        }
      }
      await new Promise(done=>setTimeout(done,15000));
    }
    throw new Error('首次授权未完成：尚未取得能读取本场榜单的会话，未启动假成功的采集任务');
  }finally{await context.close();}
}
