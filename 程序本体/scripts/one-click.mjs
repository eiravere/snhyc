import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync, spawn } from 'node:child_process';
import { loadRuntimeProfile } from './tunnel-config.mjs';

const app = dirname(dirname(fileURLToPath(import.meta.url)));
const stateDir = process.env.SHINIAN_STATE_DIR || join(app, '.local');
mkdirSync(stateDir, { recursive: true });

function run(script) {
  const r = spawnSync(process.execPath, [join(app, 'scripts', script)], {
    cwd: app, env: process.env, stdio: 'inherit', windowsHide: true
  });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error('启动未完成，请按上方提示处理后重试。');
}

function shouldRunFullCheck(cacheHours) {
  if (process.env.SHINIAN_FORCE_CHECK === '1' || cacheHours <= 0) return true;
  const stamp = join(stateDir, 'check-passed.json');
  if (!existsSync(stamp)) return true;
  try {
    const info = JSON.parse(readFileSync(stamp, 'utf8'));
    return (Date.now() - Number(info.checkedAt || 0)) > cacheHours * 3600 * 1000;
  } catch { return true; }
}

try {
  const profile = loadRuntimeProfile();
  console.log(`时念文化（白给版 v0.01）一键启动 · 当前模式：${profile.mode}`);
  for (const name of ['DATA_DIR', 'SHINIAN_STATE_DIR', 'SHINIAN_CONFIG_DIR', 'CHROMIUM_PATH', 'CLOUDFLARED_PATH']) {
    if (!process.env[name]) throw new Error('请使用 gh 文件夹中的一键启动.cmd');
  }

  if (shouldRunFullCheck(profile.checkCacheHours)) {
    run('portable-check.mjs');
    writeFileSync(join(stateDir, 'check-passed.json'), JSON.stringify({ checkedAt: Date.now() }, null, 2));
  } else {
    console.log('环境检查缓存有效，跳过重复浏览器冷启动（如需强检可运行 检查搬迁环境.cmd）。');
  }

  run('start.mjs');

  const running = JSON.parse(readFileSync(join(stateDir, 'running.json'), 'utf8'));
  const url = new URL(running.url);
  console.log('启动成功，可以关闭此窗口。网站会继续在后台运行。');
  const child = spawn('explorer.exe', [url.href], { detached: true, windowsHide: true, stdio: 'ignore' });
  child.on('error', () => console.log('请在浏览器打开：' + url.origin));
  child.unref();
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
