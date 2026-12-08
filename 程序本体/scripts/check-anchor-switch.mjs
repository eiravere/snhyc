import {mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {scryptSync} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {browserInfo} from '../integrations/lamp/browser-profile.mjs';
const local=resolve('.local');mkdirSync(local,{recursive:true});const directory=mkdtempSync(join(local,'switch-ui-')),base='http://127.0.0.1:19391';
let child,browser,db;const errors=[];
try{
  child=spawn(process.execPath,['server.mjs'],{cwd:resolve('.'),env:{...process.env,DATA_DIR:directory,PORT:'19391',PUBLIC_ORIGIN:''},windowsHide:true,stdio:['ignore','pipe','pipe']});
  await new Promise((done,reject)=>{const t=setTimeout(()=>reject(new Error('测试服务未启动')),10000);child.once('error',reject);child.once('exit',()=>reject(new Error('服务提前退出')));child.stdout.on('data',c=>{if(String(c).includes('已启动')){clearTimeout(t);done();}});});
  db=new DatabaseSync(join(directory,'shinian.sqlite'));const password='SwitchTest123',encoded='switch-salt:'+scryptSync(password,'switch-salt',64).toString('hex');
  const add=name=>Number(db.prepare('INSERT INTO users(username,nickname,password_hash,created_at) VALUES (?,?,?,?)').run(name,name,encoded,Date.now()).lastInsertRowid);
  const a=add('viewer_a'),b=add('viewer_b');db.prepare('UPDATE anchors SET name=?,is_demo=0 WHERE id=?').run('主播甲',1);db.prepare('UPDATE anchors SET name=?,is_demo=0 WHERE id=?').run('主播乙',2);
  db.prepare('INSERT INTO user_preferences VALUES (?,?)').run(a,1);db.prepare('INSERT INTO user_preferences VALUES (?,?)').run(b,2);
  for(const anchor of [1,2])db.prepare("INSERT INTO messages(user_id,anchor_id,sender,content,created_at) VALUES (?,?,'anchor',?,?)").run(a,anchor,anchor===1?'甲的独立会话':'乙的独立会话',Date.now());
  browser=await chromium.launch({executablePath:browserInfo().executable,headless:true});
  const context=await browser.newContext({viewport:{width:390,height:844},locale:'zh-CN'}),p=await context.newPage();p.on('pageerror',e=>errors.push(e.message));
  async function login(name){await p.locator('#auth-form [name=username]').fill(name);await p.locator('#auth-form [name=password]').fill(password);await p.locator('#auth-form button[type=submit]').click();await p.locator('.anchor-switch').waitFor();}
  async function select(id,name){await p.locator('[data-act=anchors]').click();await p.locator(`[data-act=select-anchor][data-id='${id}']`).click();await p.waitForFunction(name=>document.querySelector('.anchor-switch b')?.textContent===name,name);assert.equal(new URL(p.url()).searchParams.get('anchor'),String(id));}
  await p.goto(base+'/?anchor=1#home');await login('viewer_a');await select(2,'主播乙');
  assert.equal(db.prepare('SELECT anchor_id FROM user_preferences WHERE user_id=?').get(a).anchor_id,2);
  await p.waitForResponse(r=>r.url().includes('/api/updates?')&&new URL(r.url()).searchParams.get('anchor')==='2');assert.equal(await p.locator('.anchor-switch b').textContent(),'主播乙');
  await p.goto(base+'/?anchor=2#inbox');await p.locator('#message-list').waitFor();assert.ok((await p.locator('#message-list').innerText()).includes('乙的独立会话'));assert.ok(!(await p.locator('#message-list').innerText()).includes('甲的独立会话'));
  await select(1,'主播甲');assert.ok((await p.locator('#message-list').innerText()).includes('甲的独立会话'));assert.ok(!(await p.locator('#message-list').innerText()).includes('乙的独立会话'));
  await p.reload();await p.locator('.anchor-switch').waitFor();assert.equal(await p.locator('.anchor-switch b').textContent(),'主播甲');
  await p.goto(base+'/#home');await p.locator('.anchor-switch').waitFor();assert.equal(await p.locator('.anchor-switch b').textContent(),'主播甲');
  await p.locator('[data-route=me]:visible').first().click();await p.locator('[data-act=logout]').click();await p.locator('#auth-form').waitFor();assert.equal(new URL(p.url()).searchParams.has('anchor'),false);
  await login('viewer_b');assert.equal(await p.locator('.anchor-switch b').textContent(),'主播乙');assert.equal(db.prepare('SELECT anchor_id FROM user_preferences WHERE user_id=?').get(b).anchor_id,2);
  await p.goto(base+'/?anchor=1#home');await p.locator('.anchor-switch').waitFor();assert.equal(await p.locator('.anchor-switch b').textContent(),'主播甲');assert.equal(db.prepare('SELECT anchor_id FROM user_preferences WHERE user_id=?').get(b).anchor_id,2);
  await select(2,'主播乙');assert.deepEqual(errors,[]);console.log(JSON.stringify({ok:true,checks:['从分享链接切换主播','轮询后不跳回','信箱随主播隔离切换','刷新保持选择','退出后切换账号使用各自偏好','分享链接仍可指定主播']},null,2));
}finally{await browser?.close();if(child&&child.exitCode===null){const exit=once(child,'exit');child.kill();await exit;}db?.close();if(!resolve(directory).startsWith(local+'\\')&&!resolve(directory).startsWith(local+'/'))throw new Error('拒绝清理工作区外目录');rmSync(directory,{recursive:true,force:true});}
