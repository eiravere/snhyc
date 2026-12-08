import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const root = fileURLToPath(new URL('../', import.meta.url));
const local = join(root, '.local');
const major = Number(process.versions.node.split('.')[0]);
if (major < 24) throw new Error('请安装 Node.js 24 或更新的长期支持版。');
console.log(`Node.js：${process.version}`);
console.log(`项目目录：${root}`);
mkdirSync(local, { recursive: true });
const temporary = mkdtempSync(join(local, 'environment-check-'));
let db;
try {
  db = new DatabaseSync(join(temporary, 'check.sqlite'));
  db.exec('CREATE TABLE environment_check (value TEXT NOT NULL)');
  db.prepare('INSERT INTO environment_check (value) VALUES (?)').run('数据库中文读写正常');
  db.close();
  db = new DatabaseSync(join(temporary, 'check.sqlite'));
  const row = db.prepare('SELECT value FROM environment_check').get();
  if (row.value !== '数据库中文读写正常') throw new Error('数据库读写验证失败');
  console.log(`SQLite：${db.prepare('SELECT sqlite_version() AS version').get().version}`);
  console.log('数据库文件创建、保存后重读、中文数据：通过');
  console.log('基础运行环境检查通过。启动网页可运行 npm.cmd start，公网内测可运行 npm.cmd run share。');
} finally {
  db?.close();
  const target = resolve(temporary);
  if (!target.startsWith(resolve(local) + '\\') && !target.startsWith(resolve(local) + '/')) {
    throw new Error('临时目录超出项目范围，停止清理。');
  }
  rmSync(target, { recursive: true, force: true });
}
