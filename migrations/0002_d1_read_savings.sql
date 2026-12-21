-- D1 read savings (Dec 2026). The Worker also creates these on first use,
-- so applying this migration is optional.

-- Lets the 15-minute News cleanup read only old rows instead of every News row.
CREATE INDEX IF NOT EXISTS idx_posts_category_created ON posts(category, created_at);

-- Source URLs already used for Global News; the 5-minute sync looks up only
-- the URLs it is about to consider instead of loading 3 days of registry rows.
CREATE TABLE IF NOT EXISTS global_news_seen_urls (url TEXT PRIMARY KEY, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS idx_global_news_seen_urls_created ON global_news_seen_urls(created_at);
