-- Baseline D1 schema for netibharatam-db, collected from the CREATE ... IF NOT
-- EXISTS statements the Worker runs at runtime. Every statement is idempotent,
-- so applying this to the live database changes nothing that already exists.
--
-- Apply (once, from a machine logged in to Cloudflare):   npm run db:migrate
-- New schema changes go in a new numbered file (0002_*.sql); never edit this one.
--
-- Indexes on posts/comments depend on columns added at runtime, so the Worker
-- still creates them. The Worker also keeps its runtime table checks as a
-- safety net; they run once per isolate, not per request.
-- Core tables created before this file existed (posts, comments, admin_sessions,
-- admin_login_attempts) are managed in the D1 console; see cloudflare-migration.sql
-- and follow-migration.sql for their later changes.

CREATE TABLE IF NOT EXISTS site_announcements (id INTEGER PRIMARY KEY CHECK(id=1), message TEXT NOT NULL DEFAULT '', active INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);

CREATE TABLE IF NOT EXISTS live_feed_settings (id INTEGER PRIMARY KEY CHECK(id=1), enabled INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);

CREATE TABLE IF NOT EXISTS rate_limits (key TEXT PRIMARY KEY, window_start INTEGER NOT NULL, count INTEGER NOT NULL DEFAULT 0);

CREATE TABLE IF NOT EXISTS admin_audit_log (id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT NOT NULL, method TEXT NOT NULL, path TEXT NOT NULL, ip_hash TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);

CREATE TABLE IF NOT EXISTS pib_news_registry ( prid TEXT PRIMARY KEY, canonical_url TEXT NOT NULL UNIQUE, title_key TEXT NOT NULL UNIQUE, post_id INTEGER NOT NULL, title_te TEXT DEFAULT '', body_te TEXT DEFAULT '', updated_at TEXT DEFAULT CURRENT_TIMESTAMP );

CREATE TABLE IF NOT EXISTS global_news_registry (story_key TEXT PRIMARY KEY, post_id INTEGER NOT NULL UNIQUE, source_urls_json TEXT NOT NULL DEFAULT '[]', source_domains_json TEXT NOT NULL DEFAULT '[]', title_te TEXT DEFAULT '', body_te TEXT DEFAULT '', created_at TEXT DEFAULT CURRENT_TIMESTAMP);

CREATE TABLE IF NOT EXISTS global_news_ai_usage (utc_date TEXT PRIMARY KEY, calls INTEGER NOT NULL DEFAULT 0);

CREATE TABLE IF NOT EXISTS global_news_api_state (id INTEGER PRIMARY KEY CHECK (id = 1), consecutive_429 INTEGER NOT NULL DEFAULT 0, next_allowed_at TEXT, last_status INTEGER, last_error TEXT, updated_at TEXT DEFAULT CURRENT_TIMESTAMP);

CREATE TABLE IF NOT EXISTS global_news_rss_state (id INTEGER PRIMARY KEY CHECK (id = 1), last_attempt_at TEXT, last_result TEXT, updated_at TEXT DEFAULT CURRENT_TIMESTAMP);

CREATE TABLE IF NOT EXISTS us_jobs_news_registry ( report_month TEXT PRIMARY KEY, post_id INTEGER NOT NULL UNIQUE, data_signature TEXT NOT NULL, title_te TEXT DEFAULT '', body_te TEXT DEFAULT '', checked_at TEXT DEFAULT CURRENT_TIMESTAMP );

CREATE TABLE IF NOT EXISTS us_jobs_sync_state (id INTEGER PRIMARY KEY CHECK (id=1), last_attempt_at TEXT, last_success_at TEXT, last_error TEXT);

CREATE TABLE IF NOT EXISTS weekly_quizzes (id INTEGER PRIMARY KEY AUTOINCREMENT, week_start TEXT NOT NULL UNIQUE, questions_json TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'published', created_at TEXT DEFAULT CURRENT_TIMESTAMP);

CREATE TABLE IF NOT EXISTS quiz_attempts (id INTEGER PRIMARY KEY AUTOINCREMENT, quiz_id INTEGER NOT NULL, participant_name TEXT NOT NULL, name_key TEXT NOT NULL, token_hash TEXT NOT NULL, started_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, submitted_at INTEGER, score INTEGER, answers_json TEXT, UNIQUE(quiz_id,name_key));

CREATE TABLE IF NOT EXISTS education_duplicate_registry ( key_type TEXT NOT NULL, key_hash TEXT NOT NULL, category TEXT NOT NULL, source_type TEXT NOT NULL, source_id INTEGER NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(key_type,key_hash) );

CREATE TABLE IF NOT EXISTS education_duplicate_registry_state ( id INTEGER PRIMARY KEY CHECK(id=1), phase TEXT NOT NULL DEFAULT 'posts', last_post_id INTEGER NOT NULL DEFAULT 0, last_queue_id INTEGER NOT NULL DEFAULT 0, ready INTEGER NOT NULL DEFAULT 0 );

CREATE TABLE IF NOT EXISTS story_queue ( id INTEGER PRIMARY KEY AUTOINCREMENT, publish_date TEXT NOT NULL, category TEXT NOT NULL DEFAULT 'stories', title_en TEXT NOT NULL, title_te TEXT NOT NULL, body_en TEXT NOT NULL, body_te TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'queued', post_id INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP, published_at TEXT, UNIQUE(category, publish_date) );

CREATE TABLE IF NOT EXISTS category_publish_guard (category TEXT NOT NULL,publish_date TEXT NOT NULL,created_at TEXT DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(category,publish_date));

CREATE TABLE IF NOT EXISTS comment_admin_review_state (id INTEGER PRIMARY KEY CHECK(id=1), last_reviewed_comment_id INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);

CREATE TABLE IF NOT EXISTS cron_execution_log ( id INTEGER PRIMARY KEY AUTOINCREMENT, cron TEXT NOT NULL, task TEXT NOT NULL, status TEXT NOT NULL, scheduled_at TEXT NOT NULL, started_at TEXT DEFAULT CURRENT_TIMESTAMP, finished_at TEXT, details TEXT );

CREATE TABLE IF NOT EXISTS post_translations (post_id INTEGER NOT NULL, lang TEXT NOT NULL CHECK(lang IN ('te','hi')), title TEXT NOT NULL DEFAULT '', body TEXT NOT NULL DEFAULT '', source_hash TEXT NOT NULL, updated_at TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(post_id,lang));

CREATE TABLE IF NOT EXISTS translation_backfill_state (id INTEGER PRIMARY KEY CHECK(id=1), last_post_id INTEGER NOT NULL DEFAULT 0, updated_at TEXT DEFAULT CURRENT_TIMESTAMP);

CREATE TABLE IF NOT EXISTS category_schedule_guard (category TEXT NOT NULL,publish_date TEXT NOT NULL,attempts INTEGER NOT NULL DEFAULT 0,started_at TEXT DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(category,publish_date));

CREATE TABLE IF NOT EXISTS site_translation_cache (source_hash TEXT NOT NULL, target_lang TEXT NOT NULL CHECK(target_lang IN ('en','te','hi')), translated_text TEXT NOT NULL, updated_at TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(source_hash,target_lang));

CREATE TABLE IF NOT EXISTS comment_translation_cache (source_hash TEXT NOT NULL, target_lang TEXT NOT NULL CHECK(target_lang IN ('en','te','hi')), translated_text TEXT NOT NULL, updated_at TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(source_hash,target_lang));

CREATE TABLE IF NOT EXISTS site_followers ( browser_id TEXT PRIMARY KEY, categories TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP );

CREATE INDEX IF NOT EXISTS idx_site_followers_updated ON site_followers(updated_at);
