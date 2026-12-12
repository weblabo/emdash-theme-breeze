CREATE TABLE IF NOT EXISTS audit_batch (id INTEGER PRIMARY KEY CHECK(id=1), run TEXT NOT NULL, options TEXT NOT NULL, lease INTEGER DEFAULT 0, owner TEXT, remaining INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS audit_page (id INTEGER PRIMARY KEY, collection TEXT NOT NULL, slug TEXT NOT NULL, title TEXT, done INTEGER DEFAULT 0, attempts INTEGER DEFAULT 0, violations INTEGER, review INTEGER, error TEXT, findings TEXT);
CREATE INDEX IF NOT EXISTS audit_page_pending ON audit_page(done,id);
CREATE TABLE IF NOT EXISTS audit_budget (month TEXT PRIMARY KEY, ms INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS audit_times (run TEXT PRIMARY KEY, started INTEGER, finished INTEGER);
CREATE TRIGGER IF NOT EXISTS audit_clock_insert AFTER INSERT ON audit_batch BEGIN INSERT INTO audit_times(run,started) VALUES(NEW.run,unixepoch()*1000); END;
CREATE TRIGGER IF NOT EXISTS audit_clock_restart AFTER UPDATE OF run ON audit_batch WHEN NEW.run<>OLD.run BEGIN INSERT INTO audit_times(run,started) VALUES(NEW.run,unixepoch()*1000); END;
CREATE TRIGGER IF NOT EXISTS audit_clock_finish AFTER UPDATE OF remaining ON audit_batch WHEN NEW.remaining=0 BEGIN INSERT INTO audit_times(run,finished) VALUES(NEW.run,unixepoch()*1000) ON CONFLICT(run) DO UPDATE SET finished=coalesce(finished,excluded.finished); END;
