CREATE TABLE IF NOT EXISTS materials (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 platform TEXT NOT NULL CHECK(platform IN ('weibo','douyin','kuaishou','bilibili')),
 external_id TEXT NOT NULL,
 account_id TEXT NOT NULL,
 url TEXT NOT NULL,
 text TEXT NOT NULL DEFAULT '',
 published_at TEXT,
 sort_time TEXT NOT NULL DEFAULT '',
 source TEXT NOT NULL CHECK(source IN ('manual','automatic')),
 manually_edited INTEGER NOT NULL DEFAULT 0,
 deleted_at TEXT,
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 revision INTEGER NOT NULL DEFAULT 1,
 UNIQUE(platform, external_id)
);
CREATE INDEX materials_feed ON materials(sort_time DESC,id DESC) WHERE deleted_at IS NULL;
CREATE INDEX materials_platform_feed ON materials(platform,sort_time DESC,id DESC) WHERE deleted_at IS NULL;
CREATE INDEX materials_account_feed ON materials(account_id,sort_time DESC,id DESC) WHERE deleted_at IS NULL;
CREATE INDEX materials_combined_feed ON materials(platform,account_id,sort_time DESC,id DESC) WHERE deleted_at IS NULL;
CREATE TABLE IF NOT EXISTS platform_state (
 platform TEXT PRIMARY KEY,
 enabled INTEGER NOT NULL DEFAULT 0,
 last_success_at TEXT,
 last_failure_at TEXT,
 last_failure_reason TEXT,
 last_manual_at TEXT,
 lock_token TEXT,
 lock_until TEXT
);
INSERT INTO platform_state(platform) VALUES ('weibo'),('douyin'),('kuaishou'),('bilibili');
CREATE TABLE IF NOT EXISTS sync_runs (
 id TEXT PRIMARY KEY,
 platform TEXT NOT NULL,
 trigger_kind TEXT NOT NULL,
 status TEXT NOT NULL,
 started_at TEXT NOT NULL,
 finished_at TEXT,
 added INTEGER NOT NULL DEFAULT 0,
 reason TEXT
);
CREATE INDEX sync_runs_recent ON sync_runs(started_at DESC);
CREATE TABLE IF NOT EXISTS audit_log (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 actor TEXT NOT NULL,
 action TEXT NOT NULL,
 material_id INTEGER,
 happened_at TEXT NOT NULL
);
