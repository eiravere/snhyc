// Windows adapter for the original lamp module. A fresh, unsigned-in browser
// context reads only the public biography preview. No saved login data is used.
import { chromium } from 'playwright-core';
import { existsSync } from 'node:fs';

const active = new Set();
export function browserInfo() {
  const executable = [process.env.CHROMIUM_PATH,
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
  ].filter(Boolean).find(existsSync) || '';
  return { available: !!executable, executable };
}
export async function stopBrowserReads() {
  await Promise.allSettled([...active].map(browser => browser.close()));
}
export async function readBrowserProfile(target) {
  if (!/^MS4w[\w-]+$/.test(target.secUid) || target.url !== `https://www.douyin.com/user/${target.secUid}`) throw new Error('主页目标不正确');
  const info = browserInfo();
  if (!info.available) throw new Error('服务器未找到 Edge 或 Chrome 浏览器');
  const browser = await chromium.launch({ executablePath: info.executable, headless: true, timeout: 15000, chromiumSandbox: true });
  active.add(browser);
  let timer;
  try {
    timer = setTimeout(() => void browser.close(), 35000);
    const context = await browser.newContext({ locale: 'zh-CN' });
    const page = await context.newPage();
    await page.goto(target.url, { waitUntil: 'domcontentloaded', timeout: 25000 });
    const start = Date.now();
    while (Date.now() - start < 30000) {
      if (page.url() !== target.url && new URL(page.url()).pathname !== `/user/${target.secUid}`) throw new Error('主页跳转到其他账号或验证页面，本次未绑定');
      const preview = await page.evaluate(() => {
        const visible = element => !!element && element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden';
        const info = document.querySelector('[data-e2e="user-info"]');
        const bios = info?.querySelectorAll('.t_m2gjO6 > .Ae8QdcOg');
        const bio = bios?.length === 1 ? bios[0] : null;
        const captcha = /^(验证中心|安全验证|Security Verification)/i.test(document.title) ||
          [...document.querySelectorAll('[id*="captcha_container"], iframe[src*="captcha"], [class*="captcha_verify"]')].some(visible);
        const signature = bio ? [...bio.childNodes].filter(node => !(node.nodeType === 1 && node.classList.contains('XuFbeDJO'))).map(node => node.textContent || '').join('').trim() : '';
        const avatar=document.querySelector('[data-e2e="user-avatar"] img');
        const avatarUrl=avatar?.currentSrc||avatar?.src||'';
        return { url: location.href, ready: visible(info) && !!bio, signature, nickname: info?.querySelector('h1')?.innerText || '',avatarUrl, captcha };
      });
      const url = new URL(preview.url);
      if (url.origin !== 'https://www.douyin.com' || url.pathname !== `/user/${target.secUid}`) throw new Error('返回主页与提交账号不一致');
      if (preview.captcha) throw new Error('抖音要求人工安全验证，本次检查已停止，请稍后重试');
      if(preview.ready&&preview.signature){
        let avatarUrl=preview.avatarUrl||'';
        if(!avatarUrl){try{const {extractProfileAvatar}=await import('./douyin.mjs');avatarUrl=extractProfileAvatar(await page.content(),target.secUid);}catch{}}
        return {secUid:target.secUid,uid:'',nickname:preview.nickname,signature:preview.signature,avatarUrl,profileSource:'browser-visible-preview'};
      }
      await page.waitForTimeout(500);
    }
    throw new Error('未读取到公开简介，请确认已保存，或稍后再试');
  } catch (error) {
    if (error.message.includes('closed') || error.name === 'TimeoutError') throw new Error('简介读取超时或浏览器已关闭，本次未绑定');
    throw error;
  } finally { clearTimeout(timer); active.delete(browser); await browser.close().catch(() => {}); }
}
