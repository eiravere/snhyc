import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { execFileSync } from 'node:child_process';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
try {
  const statePath = join(process.env.SHINIAN_STATE_DIR || join(root, '.local'), 'running.json');
  const running = JSON.parse(readFileSync(statePath, 'utf8'));
  const pid = Number(running.serverPid);
  const parentPid = Number(running.pid);
  const tunnelPid = Number(running.tunnelPid || 0);
  if (!Number.isSafeInteger(pid) || pid <= 0 || !Number.isSafeInteger(parentPid) || parentPid <= 0) {
    throw new Error('运行记录无效');
  }
  const expected = join(root, 'server.mjs').replaceAll("'", "''");
  const stoppedMessage = running.tunnelMode === 'windows-service'
    ? '网站后台已停止；cloudflared Windows 服务保留运行'
    : '网站后台与本次内网穿透隧道已安全停止';

  // 同时核验并停止 serverPid 与可能残留的孤儿 tunnelPid（仅限 cloudflared.exe）
  const command = [
    "$OutputEncoding=[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new($false);",
    "$stopped = $false;",
    `$srv = Get-CimInstance Win32_Process -Filter 'ProcessId=${pid}';`,
    "if ($srv) {",
    `  if ($srv.Name -ne 'node.exe' -or $srv.ParentProcessId -ne ${parentPid} -or -not $srv.CommandLine.Contains('${expected}')) { throw '运行记录与实际进程不一致，未停止任何进程' };`,
    `  Stop-Process -Id ${pid} -ErrorAction Stop;`,
    "  $stopped = $true;",
    "}",
    tunnelPid > 0 ? `$tun = Get-CimInstance Win32_Process -Filter 'ProcessId=${tunnelPid}'; if ($tun -and $tun.Name -eq 'cloudflared.exe') { Stop-Process -Id ${tunnelPid} -ErrorAction SilentlyContinue; $stopped = $true; }` : "",
    `if ($stopped) { Write-Output '${stoppedMessage}' } else { Write-Output '服务已经停止' }`
  ].filter(Boolean).join(' ');

  console.log(execFileSync('powershell.exe', ['-NoProfile', '-Command', command], { encoding: 'utf8', windowsHide: true }).trim());
} catch (error) {
  console.error(error.code === 'ENOENT' ? '尚未找到内测服务运行记录' : error.message);
  process.exitCode = 1;
}
