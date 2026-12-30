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


-- Never overwrite a curated band profile with text derived from incoming mail.
CREATE TABLE IF NOT EXISTS artist_bios (
 band integer PRIMARY KEY,
 input_key text NOT NULL,
 status text NOT NULL,
 summary text
);
ALTER TABLE inbound ADD COLUMN IF NOT EXISTS unread boolean NOT NULL DEFAULT true;
ALTER TABLE inbound ADD COLUMN IF NOT EXISTS starred boolean NOT NULL DEFAULT false;
ALTER TABLE bucko_settings ADD COLUMN IF NOT EXISTS sent_state jsonb;
CREATE TABLE IF NOT EXISTS contacts (
  address text PRIMARY KEY, label text NOT NULL, manual boolean NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE inbound ADD COLUMN IF NOT EXISTS queued boolean NOT NULL DEFAULT false;

ALTER TABLE inbound ADD COLUMN IF NOT EXISTS historical boolean NOT NULL DEFAULT false;
ALTER TABLE inbound ADD COLUMN IF NOT EXISTS eligible boolean NOT NULL DEFAULT true;
ALTER TABLE inbound ADD COLUMN IF NOT EXISTS dated boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS inbox_order ON inbound(decision,historical,received_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS inbox_pending ON inbound(received_at DESC) WHERE queued;

CREATE TABLE IF NOT EXISTS letters (
 id serial primary key, fingerprint text not null unique,
 inbound_id integer unique references inbound(id) on delete cascade,
 sent boolean not null, stamp timestamptz not null, data jsonb not null
);
CREATE TABLE IF NOT EXISTS mail_files (
 letter integer references letters(id) on delete cascade,
 part integer not null, bytes bytea not null, primary key(letter,part)
);
CREATE TABLE IF NOT EXISTS covers (
 band integer primary key, bytes bytea not null, updated timestamptz not null default now()
);
CREATE TABLE IF NOT EXISTS conversation_results (
 signature text primary key, result jsonb not null
);
ALTER TABLE bucko_settings ADD COLUMN IF NOT EXISTS outbox_state jsonb;

ALTER TABLE letters ADD COLUMN IF NOT EXISTS trash_origin text;
ALTER TABLE letters ADD COLUMN IF NOT EXISTS pending_trash text;
ALTER TABLE bucko_settings ADD COLUMN IF NOT EXISTS sender_rules jsonb NOT NULL DEFAULT '{}';

ALTER TABLE letters ADD COLUMN IF NOT EXISTS manual_tag text;
ALTER TABLE letters ADD COLUMN IF NOT EXISTS manual_folder smallint;
ALTER TABLE bucko_settings ADD COLUMN IF NOT EXISTS mail_rules jsonb NOT NULL DEFAULT '{"done":5}'::jsonb;

CREATE TABLE IF NOT EXISTS artist_research (
 band integer PRIMARY KEY,
 identity_key text NOT NULL,
 supplement jsonb,
 status text NOT NULL,
 result jsonb,
 updated timestamptz NOT NULL DEFAULT now()
);

-- Bucko-only folders. IDs 0 through 5 belong to the built-in views.
CREATE TABLE IF NOT EXISTS mail_folders (
 id integer generated always as identity (start with 6 maxvalue 32767) primary key,
 name text not null,
 parent integer not null
);
CREATE UNIQUE INDEX IF NOT EXISTS mail_folder_siblings ON mail_folders(parent, lower(name));

-- Web previews are independent of uploaded covers and original mail files.
CREATE TABLE IF NOT EXISTS web_covers (
 band integer PRIMARY KEY,
 name text NOT NULL,
 fingerprint text NOT NULL,
 status text NOT NULL,
 bytes bytea,
 source text,
 kind text,
 updated timestamptz NOT NULL DEFAULT now()
);

-- Keep proposal feedback separate from bookings and the original mail.
CREATE TABLE IF NOT EXISTS dismissed_proposals (
  source integer NOT NULL REFERENCES letters(id) ON DELETE CASCADE,
  proposed_date text NOT NULL,
  reason text NOT NULL DEFAULT '',
  PRIMARY KEY (source, proposed_date)
);

-- Reserve each draft before talking to SMTP. Never automatically repeat a
-- submission when the connection breaks after DATA.
CREATE TABLE IF NOT EXISTS mail_dispatch (
 draft uuid PRIMARY KEY,
 status text NOT NULL CHECK (status IN ('pending','sent','partial','unknown')),
 created_at timestamptz NOT NULL DEFAULT now()
);

-- One shared set of publication links per concert night, independent of slot edits.
CREATE TABLE IF NOT EXISTS marketing (day date PRIMARY KEY, links jsonb NOT NULL DEFAULT '{}');
ALTER TABLE bucko_settings ADD COLUMN IF NOT EXISTS marketing_scan jsonb;

-- Removing a connection never deletes mail.
CREATE TABLE IF NOT EXISTS thread_links (
  source integer NOT NULL REFERENCES letters(id) ON DELETE CASCADE,
  target integer NOT NULL REFERENCES letters(id) ON DELETE CASCADE,
  PRIMARY KEY(source,target), CHECK(source < target)
);

-- Review decisions survive repeat searches and are separate from accepted links.
CREATE TABLE IF NOT EXISTS marketing_suggestions (
 id serial PRIMARY KEY, day date NOT NULL, channel text NOT NULL,
 post text NOT NULL, url text NOT NULL, profile text NOT NULL,
 bands jsonb NOT NULL, reason text NOT NULL, excerpt text NOT NULL,
 rejected boolean NOT NULL DEFAULT false, UNIQUE(day,channel,post)
);

-- NULL for old letters, JSON false for a checked mail without layout.
ALTER TABLE letters ADD COLUMN IF NOT EXISTS layout jsonb;

CREATE TABLE IF NOT EXISTS artist_checks (
 band integer NOT NULL,
 scope text NOT NULL,
 input_key text NOT NULL,
 result jsonb,
 failed boolean NOT NULL DEFAULT false,
 updated timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (band,scope)
);

ALTER TABLE artist_checks ADD COLUMN IF NOT EXISTS attempts integer NOT NULL DEFAULT 0;
ALTER TABLE artist_checks ADD COLUMN IF NOT EXISTS cover_checked timestamptz;
CREATE TABLE IF NOT EXISTS band_materials (
 id uuid PRIMARY KEY,
 band integer NOT NULL,
 name text NOT NULL,
 hash text NOT NULL,
 category text NOT NULL,
 method text NOT NULL,
 mime text NOT NULL,
 content bytea NOT NULL,
 excerpt text NOT NULL DEFAULT '',
 created timestamptz NOT NULL DEFAULT now(),
 UNIQUE (band,hash)
);

ALTER TABLE band_materials ADD COLUMN IF NOT EXISTS links jsonb NOT NULL DEFAULT '[]';
ALTER TABLE band_materials ADD COLUMN IF NOT EXISTS summary text;
ALTER TABLE band_materials ADD COLUMN IF NOT EXISTS source text;
ALTER TABLE covers ADD COLUMN IF NOT EXISTS material_id uuid REFERENCES band_materials(id) ON DELETE CASCADE;

CREATE TABLE IF NOT EXISTS draft_images (
 id uuid PRIMARY KEY,
 draft uuid NOT NULL,
 mime text NOT NULL,
 content bytea NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);

-- Also upgrade installations where draft_images was PNG/JPEG only.
DO $$
BEGIN
 IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid='draft_images'::regclass
                AND conname='draft_images_format_check') THEN
   ALTER TABLE draft_images DROP CONSTRAINT IF EXISTS draft_images_mime_check,
     ADD CONSTRAINT draft_images_format_check CHECK (mime IN ('image/png','image/jpeg','image/gif'));
 END IF;
END $$;
