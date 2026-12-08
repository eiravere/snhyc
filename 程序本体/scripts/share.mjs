import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, readFileSync, appendFileSync, renameSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import net from 'node:net';
import { loadRuntimeProfile } from './tunnel-config.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const stateDir = process.env.SHINIAN_STATE_DIR || join(root, '.local');
const statePath = join(stateDir, 'running.json');
mkdirSync(stateDir, { recursive: true });

const instance = randomBytes(16).toString('hex');
const port = Number(process.env.PORT || 8080);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('PORT 无效');

const profile = loadRuntimeProfile();
const executable = process.env.CLOUDFLARED_PATH
  || ['C:/Program Files (x86)/cloudflared/cloudflared.exe', 'C:/Program Files/cloudflared/cloudflared.exe'].find(existsSync)
  || 'cloudflared';

const eventLog = (message) => {
  try { appendFileSync(join(stateDir, 'service-events.log'), `${new Date().toISOString()} ${message}\n`); } catch {}
};
const publishState = (value) => {
  const tmp = statePath + '.tmp';
  writeFileSync(tmp, JSON.stringify(value, null, 2));
  renameSync(tmp, statePath);
};

const activeChildren = new Set();
let stopping = false;
let rejectStartup = null;
let lastExit = '';
let currentState = null;

function trackChild(child, name) {
  activeChildren.add(child);
  child.once('exit', (code, signal) => {
    activeChildren.delete(child);
    const msg = `${name} exit code=${code} signal=${signal || 'none'}`;
    eventLog(msg);
    if (!stopping) lastExit = msg;
  });
  child.on('error', (error) => eventLog(`${name} error ${error.message}`));
}

function drainStream(stream, forwardStderr = false) {
  if (!stream) return;
  stream.on('data', (chunk) => {
    if (forwardStderr) process.stderr.write(chunk);
  });
}

async function stopAll() {
  if (stopping) return;
  stopping = true;
  rejectStartup?.(new Error('启动已取消'));
  for (const child of activeChildren) {
    if (child.exitCode === null && child.signalCode === null) {
      try { child.kill(); } catch {}
    }
  }
  await Promise.all([...activeChildren].map((child) => new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) return resolve();
    const timer = setTimeout(resolve, 3000);
    child.once('exit', () => { clearTimeout(timer); resolve(); });
  })));
}

const interrupted = () => { eventLog('launcher received stop signal'); void stopAll(); };
process.once('SIGINT', interrupted);
process.once('SIGTERM', interrupted);

async function spawnTunnel(mode, fixedOrigin) {
  if (mode === 'local') {
    return { tunnel: null, publicOrigin: `http://127.0.0.1:${port}`, tunnelMode: 'local' };
  }

  const isFormal = mode === 'formal';
  let args;
  if (isFormal) {
    const credential = join(process.env.SHINIAN_CONFIG_DIR || join(root, '..', '服务器数据', '配置'), 'tunnel-token.txt');
    if (!existsSync(credential)) throw new Error('缺少域名连接凭据：' + credential);
    console.log(`正在连接固定域名 ${fixedOrigin}（协议：${profile.protocol}）…`);
    args = ['tunnel', '--no-autoupdate', '--protocol', profile.protocol, 'run', '--token-file', credential];
  } else {
    console.log(`正在建立内测临时地址（协议：${profile.protocol}）…`);
    args = ['tunnel', '--no-autoupdate', '--protocol', profile.protocol, '--url', `http://127.0.0.1:${port}`];
  }

  const tunnel = spawn(executable, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  trackChild(tunnel, 'tunnel');

  let logs = '';
  const publicOrigin = await new Promise((resolve, reject) => {
    rejectStartup = reject;
    const timer = setTimeout(() => reject(new Error('90 秒内隧道未就绪，请检查网络后重试')), 90000);
    const cleanup = () => {
      clearTimeout(timer);
      tunnel.stdout.off('data', inspect);
      tunnel.stderr.off('data', inspect);
    };
    const inspect = (chunk) => {
      logs = (logs + chunk).slice(-14000);
      process.stderr.write(chunk);
      if (isFormal) {
        if (logs.includes('Registered tunnel connection')) { cleanup(); resolve(fixedOrigin); }
      } else {
        const url = logs.match(/https:\/\/[a-z0-9]+(?:-[a-z0-9]+)*\.trycloudflare\.com\b/)?.[0];
        if (url && logs.includes('Registered tunnel connection')) { cleanup(); resolve(url); }
      }
    };
    tunnel.stdout.on('data', inspect);
    tunnel.stderr.on('data', inspect);
    tunnel.once('error', (err) => { cleanup(); reject(new Error('无法启动 cloudflared：' + err.message)); });
    tunnel.once('exit', () => { cleanup(); reject(new Error('隧道进程提前退出，请检查网络或凭据')); });
  });

  // 启动完成后清空临时缓冲并持续排空日志，避免 Windows 管道背压阻塞
  logs = '';
  drainStream(tunnel.stdout, false);
  drainStream(tunnel.stderr, true);

  return { tunnel, publicOrigin, tunnelMode: isFormal ? 'portable' : 'quick' };
}

function attachTunnelSupervisor(initialTunnel, mode, fixedOrigin) {
  if (!initialTunnel || mode !== 'formal' || profile.maxTunnelRestarts <= 0) return;
  let restarts = 0;

  const watch = (proc) => {
    proc.once('exit', async (code, signal) => {
      if (stopping) return;
      restarts += 1;
      if (restarts > profile.maxTunnelRestarts) {
        eventLog(`tunnel exceeded max restarts (${profile.maxTunnelRestarts}), keeping local server alive`);
        return;
      }
      const delay = Math.min(60000, profile.backoffBaseMs * Math.pow(2, restarts - 1));
      eventLog(`tunnel exited (code=${code}, signal=${signal || 'none'}), reconnecting #${restarts} in ${delay}ms`);
      await new Promise((r) => setTimeout(r, delay));
      if (stopping) return;
      try {
        const next = await spawnTunnel('formal', fixedOrigin);
        if (currentState) {
          currentState = { ...currentState, tunnelPid: next.tunnel?.pid ?? null, tunnelRestarts: restarts, updatedAt: Date.now() };
          publishState(currentState);
        }
        eventLog(`tunnel reconnected #${restarts} pid=${next.tunnel?.pid}`);
        watch(next.tunnel);
      } catch (err) {
        eventLog(`tunnel reconnect #${restarts} failed: ${err.message}`);
        if (!stopping && restarts < profile.maxTunnelRestarts) {
          setTimeout(() => watch({ once: (_ev, fn) => fn(-1, 'retry') }), delay);
        }
      }
    });
  };
  watch(initialTunnel);
}

function startBackgroundWorkers() {
  for (const w of profile.backgroundWorkers) {
    if (!w || !w.enabled || !w.script) continue;
    const scriptPath = join(root, w.script);
    if (!existsSync(scriptPath)) {
      eventLog(`skipping missing worker ${w.name || w.script}`);
      continue;
    }
    const worker = spawn(process.execPath, [scriptPath, ...(Array.isArray(w.args) ? w.args : [])], {
      cwd: root, env: { ...process.env }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe']
    });
    trackChild(worker, `worker:${w.name || w.script}`);
    drainStream(worker.stdout, false);
    drainStream(worker.stderr, true);
    eventLog(`started worker ${w.name || w.script} pid=${worker.pid}`);
  }
}

try {
  // 1. 端口占用探测
  await new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', () => reject(new Error(`端口 ${port} 已被使用。此电脑可能还在运行旧程序，请先停止旧程序再启动`)));
    probe.listen(port, '127.0.0.1', () => probe.close(resolve));
  });

  // 2. 启动隧道（支持 formal / quick / local）
  const { tunnel, publicOrigin, tunnelMode } = await spawnTunnel(profile.mode, profile.fixedOrigin);
  if (stopping) throw new Error('启动已取消');

  // 3. 启动业务主服务
  const serverEnv = {
    ...process.env,
    PORT: String(port),
    PUBLIC_ORIGIN: tunnelMode === 'local' ? '' : publicOrigin,
    SHINIAN_INSTANCE_ID: instance,
  };
  const app = spawn(process.execPath, [join(root, 'server.mjs')], {
    cwd: root, env: serverEnv, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe']
  });
  trackChild(app, 'server');

  await new Promise((resolve, reject) => {
    rejectStartup = reject;
    const timer = setTimeout(() => reject(new Error('后台启动超时')), 15000);
    const cleanup = () => { clearTimeout(timer); app.stdout.off('data', onReady); };
    const onReady = (chunk) => {
      if (String(chunk).includes('已启动')) { cleanup(); resolve(); }
    };
    app.stdout.on('data', onReady);
    app.stderr.on('data', (chunk) => process.stderr.write(chunk));
    app.once('error', (e) => { cleanup(); reject(e); });
    app.once('exit', () => { cleanup(); reject(new Error('后台提前退出')); });
  });
  drainStream(app.stdout, false);
  rejectStartup = null;

  // 4. 挂载隧道自愈守护 + 可扩展后台任务
  attachTunnelSupervisor(tunnel, profile.mode, profile.fixedOrigin);
  startBackgroundWorkers();

  currentState = {
    url: publicOrigin,
    pid: process.pid,
    serverPid: app.pid,
    tunnelPid: tunnel?.pid ?? null,
    tunnelMode,
    tunnelRestarts: 0,
    instance,
    port,
    status: 'running',
    startedAt: Date.now(),
  };
  publishState(currentState);
  eventLog(`launcher ${process.pid} ready (${tunnelMode}) ${publicOrigin}`);
  console.log(`\n时念文化（白给版 v0.01）已启动\n\n用户端地址：${publicOrigin}\n主播工作台：${publicOrigin}/anchor\n管理后台：${publicOrigin}/admin\n`);

  // 仅当主业务服务退出时才结束启动器（隧道断线由自愈守护自动重连，不再连累主站退出）
  await new Promise((resolve) => app.once('exit', resolve));
} catch (error) {
  lastExit = error.message;
  eventLog(`launcher failed: ${error.message}`);
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await stopAll();
  try {
    const saved = JSON.parse(readFileSync(statePath, 'utf8'));
    if (saved.pid === process.pid) {
      publishState({ ...saved, status: 'stopped', stoppedAt: Date.now(), lastExit: lastExit || '已请求停止' });
    }
  } catch {}
  process.off('SIGINT', interrupted);
  process.off('SIGTERM', interrupted);
}
