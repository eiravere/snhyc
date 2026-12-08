import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deploymentOrigin } from './deployment.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));

/**
 * 加载运行时与内网穿透扩展配置（白给版 v0.01）
 * 可在 `服务器数据/配置/runtime-profile.json` 或 `.local/runtime-profile.json` 覆盖：
 * {
 *   "mode": "auto",            // "auto" | "formal" | "quick" | "local"
 *   "protocol": "http2",       // "http2" | "quic"
 *   "maxTunnelRestarts": 8,    // 隧道异常退出后的最大自动重启次数
 *   "backoffBaseMs": 3000,     // 指数退避基础间隔（毫秒）
 *   "checkCacheHours": 12,     // 搬迁环境检查缓存时长（小时，避免每次冷启 Edge）
 *   "backgroundWorkers": [     // 预留扩展点：可挂载额外后台模块（如直播伴侣计票器）
 *     // { "name": "companion", "script": "scripts/companion.mjs", "args": ["--watch"], "enabled": false }
 *   ]
 * }
 */
export function loadRuntimeProfile() {
  const cfgDir = process.env.SHINIAN_CONFIG_DIR || join(root, '.local');
  let userCfg = {};
  try {
    userCfg = JSON.parse(readFileSync(join(cfgDir, 'runtime-profile.json'), 'utf8'));
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }

  const fixedOrigin = deploymentOrigin();
  const envMode = (process.env.SHINIAN_TUNNEL_MODE || userCfg.mode || 'auto').toLowerCase();
  const resolvedMode = envMode === 'auto' ? (fixedOrigin ? 'formal' : 'quick') : envMode;
  if (!['formal', 'quick', 'local'].includes(resolvedMode)) {
    throw new Error(`无效的启动模式: ${resolvedMode}（仅支持 auto / formal / quick / local）`);
  }

  return {
    mode: resolvedMode,
    fixedOrigin: resolvedMode === 'formal' ? fixedOrigin : '',
    protocol: userCfg.protocol === 'quic' ? 'quic' : 'http2',
    maxTunnelRestarts: Number.isInteger(userCfg.maxTunnelRestarts) && userCfg.maxTunnelRestarts >= 0 ? userCfg.maxTunnelRestarts : 8,
    backoffBaseMs: Number.isInteger(userCfg.backoffBaseMs) && userCfg.backoffBaseMs >= 500 ? userCfg.backoffBaseMs : 3000,
    checkCacheHours: typeof userCfg.checkCacheHours === 'number' && userCfg.checkCacheHours >= 0 ? userCfg.checkCacheHours : 12,
    backgroundWorkers: Array.isArray(userCfg.backgroundWorkers) ? userCfg.backgroundWorkers : [],
  };
}
