-- Admin "Space & Limits" panel (Jan 2027): one row for the Workers AI state and
-- one for the last space check. The Worker also creates this on first use, so
-- applying this migration is optional.
CREATE TABLE IF NOT EXISTS site_limit_status (name TEXT PRIMARY KEY, blocked_since TEXT, last_blocked_at TEXT, last_ok_at TEXT, details TEXT);
