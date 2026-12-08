// Additive migration: existing claims and their original shipping states are retained.
export function migrateAnchorSchema(db) {
  const add=(table,fields)=>{const columns=new Set(db.prepare(`PRAGMA table_info(${table})`).all().map(c=>c.name));for(const [name,type]of Object.entries(fields))if(!columns.has(name))db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`);};
  add('anchors',{owner_user_id:'INTEGER REFERENCES users(id) ON DELETE SET NULL',owner_sec_uid:"TEXT NOT NULL DEFAULT ''",owner_uid:"TEXT NOT NULL DEFAULT ''",avatar:"TEXT NOT NULL DEFAULT ''",banners_json:"TEXT NOT NULL DEFAULT '[]'",announcement:"TEXT NOT NULL DEFAULT ''",paused:"INTEGER NOT NULL DEFAULT 0",pause_reason:"TEXT NOT NULL DEFAULT ''",verification_ttl:'INTEGER NOT NULL DEFAULT 0'});
  add('gifts',{kind:"TEXT NOT NULL DEFAULT 'physical'",stock:'INTEGER',starts_at:'INTEGER',ends_at:'INTEGER',exact_level:'INTEGER NOT NULL DEFAULT 0',manual_review:'INTEGER NOT NULL DEFAULT 0',instructions:"TEXT NOT NULL DEFAULT ''",file_id:'INTEGER'});
  add('claims',{workflow:"TEXT NOT NULL DEFAULT ''",kind:"TEXT NOT NULL DEFAULT 'physical'",level_snapshot:'INTEGER',rules_snapshot:"TEXT NOT NULL DEFAULT '{}'",file_id:'INTEGER',requirements:"TEXT NOT NULL DEFAULT ''",courier:"TEXT NOT NULL DEFAULT ''",tracking:"TEXT NOT NULL DEFAULT ''",public_note:"TEXT NOT NULL DEFAULT ''",internal_note:"TEXT NOT NULL DEFAULT ''",updated_at:'INTEGER'});
  add('claims',{identity_snapshot:"TEXT NOT NULL DEFAULT ''"});
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS anchor_verified_identity ON anchors(owner_sec_uid) WHERE owner_sec_uid<>'';
    CREATE TABLE IF NOT EXISTS anchor_members(anchor_id INTEGER NOT NULL REFERENCES anchors(id) ON DELETE CASCADE,user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,permissions_json TEXT NOT NULL,PRIMARY KEY(anchor_id,user_id));
    CREATE TABLE IF NOT EXISTS anchor_fans(anchor_id INTEGER NOT NULL REFERENCES anchors(id) ON DELETE CASCADE,user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,note TEXT NOT NULL DEFAULT '',blocked INTEGER NOT NULL DEFAULT 0,reason TEXT NOT NULL DEFAULT '',PRIMARY KEY(anchor_id,user_id));
    CREATE TABLE IF NOT EXISTS anchor_files(id INTEGER PRIMARY KEY,anchor_id INTEGER NOT NULL REFERENCES anchors(id) ON DELETE CASCADE,name TEXT NOT NULL,bytes BLOB NOT NULL,created_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS claim_events(id INTEGER PRIMARY KEY,claim_id INTEGER NOT NULL REFERENCES claims(id) ON DELETE CASCADE,actor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,action TEXT NOT NULL,note TEXT NOT NULL DEFAULT '',created_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS anchor_audit(id INTEGER PRIMARY KEY,anchor_id INTEGER NOT NULL REFERENCES anchors(id) ON DELETE CASCADE,actor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,action TEXT NOT NULL,summary TEXT NOT NULL,created_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS lamp_verifications(id INTEGER PRIMARY KEY,user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,anchor_id INTEGER NOT NULL REFERENCES anchors(id) ON DELETE CASCADE,level INTEGER,result TEXT NOT NULL,created_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS anchor_replies(id INTEGER PRIMARY KEY,anchor_id INTEGER NOT NULL REFERENCES anchors(id) ON DELETE CASCADE,content TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS anchor_notifications(anchor_id INTEGER NOT NULL REFERENCES anchors(id) ON DELETE CASCADE,user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,events_json TEXT NOT NULL DEFAULT '["new_claim","supplement","message","abnormal"]',seen_at INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(anchor_id,user_id));
    CREATE INDEX IF NOT EXISTS anchor_claims ON claims(anchor_id,id);
    CREATE INDEX IF NOT EXISTS claims_identity ON claims(gift_id,identity_snapshot);
    CREATE INDEX IF NOT EXISTS anchor_messages ON messages(anchor_id,user_id,id);`);
}
