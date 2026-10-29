ALTER TABLE materials ADD COLUMN sync_run_id TEXT;
CREATE INDEX materials_sync_run ON materials(sync_run_id);
