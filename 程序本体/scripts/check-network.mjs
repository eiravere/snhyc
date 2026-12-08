import http from 'node:http';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';

const executable = process.env.CLOUDFLARED_PATH || [
  'C:/Program Files (x86)/cloudflared/cloudflared.exe',
  'C:/Program Files/cloudflared/cloudflared.exe',
].find(existsSync) || 'cloudflared';
const marker = `shinian-connectivity-${randomBytes(12).toString('hex')}`;
const server = http.createServer((req, res) => {
  res.writeHead(req.url === '/health' ? 200 : 404, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(req.url === '/health' ? marker : '仅供环境连通性检查');
});
let child;
let logs = '';
let exitCode = 0;
try {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const port = server.address().port;
  console.log('正在建立临时网络检查入口，仅提供测试文本，不提供项目文件或用户数据。');
  child = spawn(executable, [
    'tunnel', '--no-autoupdate', '--protocol', 'http2',
    '--url', `http://127.0.0.1:${port}`,
  ], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  const origin = await new Promise((resolve, reject) => {
    let settled = false;
    const done = (error, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      error ? reject(error) : resolve(value);
    };
    const timer = setTimeout(() => done(new Error('60 秒内隧道未连接就绪')), 60000);
    const inspect = chunk => {
      logs = (logs + chunk).slice(-12000);
      const found = logs.match(/https:\/\/[a-z0-9]+(?:-[a-z0-9]+)*\.trycloudflare\.com\b/);
      if (found && /Registered tunnel connection/.test(logs)) done(null, found[0]);
    };
    child.stdout.on('data', inspect);
    child.stderr.on('data', inspect);
    child.on('error', error => done(error));
    child.on('exit', code => done(new Error(`隧道提前退出（${code}）`)));
  });
  console.log(`隧道连接已就绪：${origin}`);
  console.log('正在经 HTTPS 检查返回内容。');
  let lastError;
  for (let attempt = 0; attempt < 8; attempt++) {
    try {
      const response = await fetch(`${origin}/health`, { signal: AbortSignal.timeout(7000) });
      if (response.ok && await response.text() === marker) {
        console.log('公网 HTTPS 入口转发至本机服务：通过。');
        console.log('这只验证当前电脑的公网回访；异地用户的网络访问仍需内测验证。');
        lastError = null;
        break;
      }
      lastError = new Error(`HTTP ${response.status}，未返回本次测试内容`);
    } catch (error) { lastError = error; }
    if (attempt < 7) await new Promise(resolve => setTimeout(resolve, 1500));
  }
  if (lastError?.cause?.code === 'ENOTFOUND') {
    const hostname = new URL(origin).hostname;
    console.error(`本机系统 DNS 无法解析 ${hostname}，正在核对公共 DNS 的解析结果（不更改电脑设置）。`);
    try {
      const dns = await fetch(`https://cloudflare-dns.com/dns-query?name=${hostname}&type=A`, {
        headers: { Accept: 'application/dns-json' }, signal: AbortSignal.timeout(10000),
      });
      const answer = await dns.json();
      console.error(`公共 DNS 状态：${answer.Status}；A 记录：${(answer.Answer || []).filter(x => x.type === 1).map(x => x.data).join(', ') || '未返回'}`);
      const address = (answer.Answer || []).find(x => x.type === 1)?.data;
      if (address && /^\d{1,3}(?:\.\d{1,3}){3}$/.test(address)) {
        console.log('使用公共 DNS 返回的地址复查 HTTPS，保持证书验证。');
        const result = await new Promise((resolve, reject) => {
          const probe = spawn('curl.exe', ['--silent', '--show-error', '--fail', '--max-time', '20',
            '--resolve', `${hostname}:443:${address}`, `${origin}/health`], { windowsHide: true });
          let output = '', error = '';
          probe.stdout.on('data', chunk => { output += chunk; });
          probe.stderr.on('data', chunk => { error += chunk; });
          probe.on('error', reject);
          probe.on('exit', code => code === 0 ? resolve(output) : reject(new Error(error || `curl ${code}`)));
        });
        if (result === marker) {
          console.log('公网 HTTPS 转发通过公共 DNS 地址验证；本机默认 DNS 解析仍未通过，普通浏览器访问尚未确认。');
          lastError = null;
        }
      }
    } catch (error) { console.error(`公共 DNS 复查未完成：${error.message}`); }
  }
  if (lastError) throw lastError;
} catch (error) {
  console.error(`网络检查未通过：${error.message}${error.cause?.code ? `（${error.cause.code}）` : ''}`);
  if (logs) console.error(logs.slice(-3500));
  exitCode = 1;
} finally {
  if (child && child.exitCode === null && child.signalCode === null) {
    const exited = new Promise(resolve => child.once('exit', resolve));
    child.kill();
    let timer;
    await Promise.race([exited, new Promise(resolve => { timer = setTimeout(resolve, 3000); })]);
    clearTimeout(timer);
  }
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
  console.log('网络检查入口已关闭，不会保留本次临时地址。');
  process.exitCode = exitCode;
}
