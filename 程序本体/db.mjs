import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { migrateAnchorSchema } from './anchor-schema.mjs';

export function openDatabase(directory) {
  mkdirSync(directory, { recursive: true });
  const db = new DatabaseSync(join(directory, 'shinian.sqlite'));
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL,
      nickname TEXT NOT NULL DEFAULT '', gender TEXT NOT NULL DEFAULT '', birthday TEXT NOT NULL DEFAULT '',
      bio TEXT NOT NULL DEFAULT '', address TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '', avatar TEXT NOT NULL DEFAULT '', is_demo INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      csrf TEXT NOT NULL, expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS anchors (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, intro TEXT NOT NULL DEFAULT '',
      live_url TEXT NOT NULL DEFAULT '', banner TEXT NOT NULL DEFAULT '', theme TEXT NOT NULL DEFAULT 'orange',
      is_demo INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS gifts (
      id INTEGER PRIMARY KEY, anchor_id INTEGER NOT NULL REFERENCES anchors(id), name TEXT NOT NULL,
      description TEXT NOT NULL, level INTEGER NOT NULL CHECK(level BETWEEN 1 AND 100),
      image TEXT NOT NULL, max_claims INTEGER NOT NULL DEFAULT 1 CHECK(max_claims > 0), active INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS bindings (
      user_id INTEGER PRIMARY KEY REFERENCES users(id), sec_uid TEXT NOT NULL, uid TEXT NOT NULL DEFAULT '',
      nickname TEXT NOT NULL, profile_url TEXT NOT NULL, verified_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS lamps (
      user_id INTEGER NOT NULL REFERENCES users(id), anchor_id INTEGER NOT NULL REFERENCES anchors(id),
      sec_uid TEXT NOT NULL, level INTEGER NOT NULL CHECK(level BETWEEN 1 AND 100),
      updated_at INTEGER NOT NULL, source TEXT NOT NULL, proof_json TEXT NOT NULL,
      PRIMARY KEY(user_id, anchor_id)
    );
    CREATE TABLE IF NOT EXISTS claims (
      id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), gift_id INTEGER NOT NULL REFERENCES gifts(id),
      anchor_id INTEGER NOT NULL REFERENCES anchors(id), gift_name TEXT NOT NULL, gift_image TEXT NOT NULL,
      address_snapshot TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('pending_ship','pending_receive','received')),
      request_key TEXT NOT NULL, created_at INTEGER NOT NULL, shipped_at INTEGER, received_at INTEGER,
      UNIQUE(user_id, request_key)
    );
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), anchor_id INTEGER NOT NULL REFERENCES anchors(id),
      sender TEXT NOT NULL CHECK(sender IN ('user','anchor','system')), content TEXT NOT NULL,
      created_at INTEGER NOT NULL, read_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS claims_user_gift ON claims(user_id,gift_id);
    CREATE INDEX IF NOT EXISTS messages_thread ON messages(user_id,anchor_id,id);
    CREATE TABLE IF NOT EXISTS admin_audit (
      id INTEGER PRIMARY KEY, actor_id INTEGER NOT NULL REFERENCES users(id), action TEXT NOT NULL,
      entity TEXT NOT NULL, entity_id INTEGER NOT NULL, summary TEXT NOT NULL, created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS platform_founder(singleton INTEGER PRIMARY KEY CHECK(singleton=1),user_id INTEGER NOT NULL UNIQUE REFERENCES users(id));
    CREATE TABLE IF NOT EXISTS admin_permissions(user_id INTEGER PRIMARY KEY REFERENCES users(id),permissions_json TEXT NOT NULL DEFAULT '[]');
    CREATE TABLE IF NOT EXISTS user_preferences(user_id INTEGER PRIMARY KEY REFERENCES users(id),anchor_id INTEGER REFERENCES anchors(id));
    CREATE TABLE IF NOT EXISTS app_meta(key TEXT PRIMARY KEY,value TEXT NOT NULL);
  `);
  const userColumns = new Set(db.prepare('PRAGMA table_info(users)').all().map(column => column.name));
  if (!userColumns.has('role')) db.exec("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user','admin'))");
  if (!userColumns.has('status')) db.exec("ALTER TABLE users ADD COLUMN status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','disabled'))");
  const anchorColumns = new Set(db.prepare('PRAGMA table_info(anchors)').all().map(column => column.name));
  if (!anchorColumns.has('active')) db.exec('ALTER TABLE anchors ADD COLUMN active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1))');
  const messageColumns=new Set(db.prepare('PRAGMA table_info(messages)').all().map(column=>column.name));
  if(!messageColumns.has('claim_id')){
    transaction(db,()=>{
      db.exec('ALTER TABLE messages ADD COLUMN claim_id INTEGER');
      for(const message of db.prepare("SELECT id,user_id,anchor_id,content FROM messages WHERE sender='system'").all()){
        const match=message.content.match(/^领取单 #(\d+)「/)||message.content.match(/领取了「[\s\S]*」，领取单 #(\d+)。请主播安排发货，具体时间由主播决定。$/);
        if(!match)continue;
        const claim=db.prepare('SELECT id FROM claims WHERE id=? AND user_id=? AND anchor_id=?').get(Number(match[1]),message.user_id,message.anchor_id);
        if(claim)db.prepare('UPDATE messages SET claim_id=? WHERE id=?').run(claim.id,message.id);
      }
    });
  }
  if (!db.prepare("SELECT value FROM app_meta WHERE key='seeded'").get()&&!db.prepare('SELECT id FROM anchors LIMIT 1').get()) {
    const anchor = db.prepare('INSERT INTO anchors (name,intro,theme) VALUES (?,?,?)');
    anchor.run('听风', '把每一份陪伴，变成看得见的回应。', 'orange');
    anchor.run('小满', '谢谢你，让平常的日子闪闪发光。', 'purple');
    const gift = db.prepare('INSERT INTO gifts (anchor_id,name,description,level,image,max_claims) VALUES (?,?,?,?,?,?)');
    for (const id of [1,2]) {
      gift.run(id, '专属心意明信片', '一张写给你的明信片，收藏一起度过的时光。', 5, '/assets/postcard.svg', 2);
      gift.run(id, '日常陪伴帆布袋', '装下喜欢的小物，也装下这一份陪伴。', 8, '/assets/tote.svg', 1);
      gift.run(id, '暖心随行杯', '把温暖带在身边，每一口都是小小的心意。', 12, '/assets/cup.svg', 1);
      gift.run(id, '特别纪念礼盒', '留给一直同行的你，一份特别的纪念。', 20, '/assets/box.svg', 1);
    }
  }
  db.prepare("INSERT OR IGNORE INTO app_meta VALUES ('seeded','1')").run();
  migrateAnchorSchema(db);
  // 白给版 v0.08：写入 时念2 / 时念3 / 时念4（is_demo=0，正式账号与管理员均可直接切换）
  const extraAnchors = [
    ['时念2', '绯幕棋局主视觉 · 自动识别红金幽蓝多原色主题', '/assets/anchor_chess.jpg', 'rose'],
    ['时念3', '烛光镜影主视觉 · 自动识别琥珀暖金与玫瑰粉主题', '/assets/anchor_candle.jpg', 'orange'],
    ['时念4', '风栖白鸽主视觉 · 自动识别晴空黛蓝与暖阳金主题', '/assets/anchor_sky.jpg', 'cyan']
  ];
  // 清理上一版误标为 is_demo=1 的旧名测试主播（如有）
  db.prepare("DELETE FROM gifts WHERE anchor_id IN (SELECT id FROM anchors WHERE name IN ('绯幕棋局','烛光镜影','风栖白鸽') AND is_demo=1)").run();
  db.prepare("DELETE FROM anchors WHERE name IN ('绯幕棋局','烛光镜影','风栖白鸽') AND is_demo=1").run();

  const findAnchor = db.prepare('SELECT id FROM anchors WHERE name = ? LIMIT 1');
  const addAnchor = db.prepare('INSERT INTO anchors (name,intro,banner,banners_json,theme,is_demo,active) VALUES (?,?,?,?,?,0,1)');
  const addGift = db.prepare('INSERT INTO gifts (anchor_id,name,description,level,image,max_claims) VALUES (?,?,?,?,?,?)');
  for (const [name, intro, banner, theme] of extraAnchors) {
    if (!findAnchor.get(name)) {
      const info = addAnchor.run(name, intro, banner, JSON.stringify([banner]), theme);
      const aid = Number(info.lastInsertRowid);
      addGift.run(aid, `${name} · 纪念明信片套装`, '特种星幻珠光纸明信片，收藏每一次陪伴。', 5, '/assets/postcard.svg', 2);
      addGift.run(aid, `${name} · 主题帆布痛包`, '日常通勤与应援两用，专属配色印花。', 8, '/assets/tote.svg', 1);
      addGift.run(aid, `${name} · 高阶典藏礼盒`, '高阶灯牌专属纪念礼盒，内含限定周边。', 12, '/assets/box.svg', 1);
    }
  }
  return db;
}

export function transaction(db, operation) {
  db.exec('BEGIN IMMEDIATE');
  try { const result = operation(); db.exec('COMMIT'); return result; }
  catch (error) { db.exec('ROLLBACK'); throw error; }
}
