// Isolated browser acceptance check. Never opens the production database.
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {scryptSync} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {browserInfo} from '../integrations/lamp/browser-profile.mjs';
const local=resolve('.local');mkdirSync(local,{recursive:true});const directory=mkdtempSync(join(local,'anchor-ui-')),base='http://127.0.0.1:19390';
let child,browser,db;const errors=[];
try{
  child=spawn(process.execPath,['server.mjs'],{cwd:resolve('.'),env:{...process.env,DATA_DIR:directory,PORT:'19390',PUBLIC_ORIGIN:''},windowsHide:true,stdio:['ignore','pipe','pipe']});
  await new Promise((done,reject)=>{const t=setTimeout(()=>reject(new Error('界面测试服务未启动')),10000);child.once('error',reject);child.once('exit',()=>reject(new Error('服务提前退出')));child.stdout.on('data',c=>{if(String(c).includes('已启动')){clearTimeout(t);done();}});});
  db=new DatabaseSync(join(directory,'shinian.sqlite'));
  const password='UiTest1234',encoded='ui-salt:'+scryptSync(password,'ui-salt',64).toString('hex');
  const add=(username,nickname,address='')=>Number(db.prepare('INSERT INTO users(username,nickname,address,password_hash,created_at) VALUES (?,?,?,?,?)').run(username,nickname,address,encoded,Date.now()).lastInsertRowid);
  const ownerId=add('ui_anchor','主播测试'),fanId=add('ui_fan','粉丝测试');
  db.prepare("UPDATE anchors SET owner_user_id=?,name='时念主播测试',is_demo=0 WHERE id=1").run(ownerId);
  db.prepare('INSERT INTO lamps VALUES (?,1,?,15,?,?,?)').run(fanId,'ui-test-only',Date.now(),'test-only','{}');
  browser=await chromium.launch({executablePath:browserInfo().executable,headless:true});
  const owner=await browser.newContext({viewport:{width:1440,height:1000},locale:'zh-CN',acceptDownloads:true});const p=await owner.newPage();p.on('pageerror',e=>errors.push(e.message));
  async function login(page,name){await page.goto(base);await page.locator('#auth-form [name=username]').fill(name);await page.locator('#auth-form [name=password]').fill(password);await page.locator('#auth-form button[type=submit]').click();await page.locator('.layout').waitFor();}
  await login(p,'ui_anchor');await p.goto(base+'/anchor');await p.locator('h1').filter({hasText:'首页概览'}).waitFor();
  await p.screenshot({path:join(local,'anchor-desktop.png'),fullPage:true});
  for(const section of ['fans','gifts','claims','messages','profile','verifications','statistics','members','audit']){await p.locator(`[data-section=${section}]`).click();await p.waitForFunction(()=>document.body.getAttribute('aria-busy')!=='true');assert.equal(await p.locator('.admin-main').count(),1);}
  await p.locator('[data-section=gifts]').click();await p.locator('[data-act=gift-new]').click();await p.locator('#gift-form [name=name]').fill('主播实物礼');await p.locator('#gift-form [name=level]').fill('10');assert.equal(await p.locator('#gift-form [name=max_claims]').inputValue(),'1');await p.locator('#gift-form button:not([type])').click();await p.locator('#anchor-dialog').waitFor({state:'hidden'});assert.equal(db.prepare("SELECT manual_review FROM gifts WHERE name='主播实物礼'").get().manual_review,1);
  await p.locator('[data-act=gift-new]').click();await p.locator('#gift-form [name=name]').fill('手机壁纸下载');await p.locator('#gift-form [name=kind]').selectOption('digital');await p.locator('#gift-form [name=level]').fill('10');await p.locator('#gift-file').setInputFiles({name:'壁纸.txt',mimeType:'text/plain',buffer:Buffer.from('电子资料测试')});await p.locator('#file-state').filter({hasText:'已上传'}).waitFor();await p.locator('#gift-form button:not([type])').click();await p.locator('#anchor-dialog').waitFor({state:'hidden'});
  await p.setViewportSize({width:390,height:844});for(const section of ['overview','gifts','claims','messages','profile','members']){await p.locator(`[data-section=${section}]`).click();await p.waitForFunction(()=>document.body.getAttribute('aria-busy')!=='true');const overflow=await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth);assert.equal(overflow,false,section+' mobile overflow');}
  await p.locator('[data-section=overview]').click();await p.screenshot({path:join(local,'anchor-mobile.png'),fullPage:true});
  const fanContext=await browser.newContext({viewport:{width:390,height:844},locale:'zh-CN',acceptDownloads:true}),f=await fanContext.newPage();f.on('pageerror',e=>errors.push(e.message));await login(f,'ui_fan');db.prepare('INSERT OR REPLACE INTO bindings VALUES (?,?,?,?,?,?)').run(fanId,'MS4wUiExisting','123456789','已绑定粉丝','https://www.douyin.com/user/MS4wUiExisting',Date.UTC(2020,0,1));await f.goto(base+'/anchor');await f.locator('#enroll-form').waitFor();assert.equal(await f.locator('#enroll-form [name=name]').count(),0);assert.equal(await f.locator('a[href="/#binding"]').count(),0);assert.equal(await f.locator('#enroll-form button').isEnabled(),true);assert.ok((await f.locator('.anchor-empty').innerText()).includes('无需重新验证简介'));await f.goto(base+'/#gifts');await f.locator('[data-act=gift]:visible').first().waitFor();
  const digital=db.prepare("SELECT id FROM gifts WHERE name='手机壁纸下载'").get().id;await f.locator(`[data-act=gift][data-id='${digital}']`).first().click();await f.locator('#modal').waitFor({state:'visible'});assert.ok((await f.locator('#modal').innerText()).includes('直接下载'));
  const download=f.waitForEvent('download');await f.locator('[data-act=claim]').click();await download;await f.locator('h1').filter({hasText:'领取记录'}).waitFor();assert.equal(db.prepare('SELECT address FROM users WHERE id=?').get(fanId).address,'');assert.equal(await f.locator('a[download]').count(),1);await f.screenshot({path:join(local,'fan-download-mobile.png'),fullPage:true});
  await p.setViewportSize({width:1440,height:1000});await p.locator('[data-section=claims]').click();await p.waitForFunction(()=>document.body.getAttribute('aria-busy')!=='true');await p.locator('[data-act=claim]').click();await p.locator('#claim-action-form').waitFor();await p.locator('[data-act=close]').click();
  assert.deepEqual(errors,[]);console.log(JSON.stringify({ok:true,checks:['全部主播导航','实物默认一次与手动审核','上传电子资料','手机无横向溢出','无地址领取并实际下载','申请详情'],screenshots:['anchor-desktop.png','anchor-mobile.png','fan-download-mobile.png']},null,2));
}finally{
  await browser?.close();if(child&&child.exitCode===null){const exit=once(child,'exit');child.kill();await exit;}db?.close();if(!resolve(directory).startsWith(local+'\\')&&!resolve(directory).startsWith(local+'/'))throw new Error('拒绝清理工作区外目录');rmSync(directory,{recursive:true,force:true});
}
