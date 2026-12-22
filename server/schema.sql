CREATE TABLE IF NOT EXISTS bucko_workspace (
 id int primary key check(id=1), revision integer not null default 0,
 state jsonb not null default '{"artists":[],"events":[],"drafts":[]}'::jsonb);
INSERT INTO bucko_workspace(id) VALUES(1) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS bucko_settings (id int primary key check(id=1), vault text not null, cursor_state jsonb, last_check timestamptz, sync_error boolean default false);
CREATE TABLE IF NOT EXISTS bucko_sessions (digest text primary key, expires timestamptz not null, account text not null);
CREATE TABLE IF NOT EXISTS inbound (
 id serial primary key, fingerprint text not null unique, message jsonb not null, analysis jsonb not null,
 validity text, uid bigint, received_at timestamptz not null default now(), decision text not null default 'review', booking_index int);
CREATE INDEX IF NOT EXISTS inbound_review ON inbound(decision,id);
