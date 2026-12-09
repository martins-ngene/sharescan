/**
 * SQLite storage via Node's built-in node:sqlite (Node >= 22.13), so there is
 * no native module to compile on deploy. One file, mounted on a volume.
 *
 * ASSUMPTION: a single backend instance. To scale out, move this to Postgres
 * (the queries are plain SQL) and run the workers in one instance only.
 */
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS devices (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  platform TEXT NOT NULL,
  expo_push_token TEXT,
  wallet TEXT,
  created_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  device_id TEXT PRIMARY KEY REFERENCES devices(id) ON DELETE CASCADE,
  push_enabled INTEGER NOT NULL DEFAULT 1,
  liquidity_drop_pct REAL NOT NULL DEFAULT 30,
  large_sell_usd REAL NOT NULL DEFAULT 5000,
  quiet_start TEXT,
  quiet_end TEXT,
  quiet_tz TEXT
);

CREATE TABLE IF NOT EXISTS scans (
  id TEXT PRIMARY KEY,
  device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  mint TEXT NOT NULL,
  symbol TEXT NOT NULL,
  name TEXT NOT NULL,
  image_url TEXT,
  decimals INTEGER,
  score INTEGER NOT NULL,
  level TEXT NOT NULL,
  source_kind TEXT,
  source_handle TEXT,
  source_label TEXT,
  price_usd REAL,
  scanned_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS scans_device_time ON scans(device_id, scanned_at DESC);
CREATE INDEX IF NOT EXISTS scans_mint_time ON scans(mint, scanned_at DESC);

CREATE TABLE IF NOT EXISTS watches (
  device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  mint TEXT NOT NULL,
  symbol TEXT NOT NULL,
  name TEXT NOT NULL,
  image_url TEXT,
  decimals INTEGER,
  source_json TEXT,
  notify_on_route INTEGER NOT NULL DEFAULT 0,
  baseline_liquidity REAL,
  last_trade_check TEXT,
  added_at TEXT NOT NULL,
  PRIMARY KEY (device_id, mint)
);
CREATE INDEX IF NOT EXISTS watches_mint ON watches(mint);

CREATE TABLE IF NOT EXISTS alerts (
  id TEXT PRIMARY KEY,
  device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  mint TEXT NOT NULL,
  symbol TEXT NOT NULL,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  data_json TEXT NOT NULL,
  dedupe_key TEXT,
  created_at TEXT NOT NULL,
  pushed INTEGER NOT NULL DEFAULT 0,
  UNIQUE (device_id, dedupe_key)
);
CREATE INDEX IF NOT EXISTS alerts_device_time ON alerts(device_id, created_at DESC);

CREATE TABLE IF NOT EXISTS swaps (
  quote_id TEXT PRIMARY KEY,
  device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  input_mint TEXT NOT NULL,
  output_mint TEXT NOT NULL,
  in_amount TEXT NOT NULL,
  out_amount TEXT NOT NULL,
  signature TEXT,
  created_at TEXT NOT NULL,
  confirmed_at TEXT
);
CREATE INDEX IF NOT EXISTS swaps_device_output ON swaps(device_id, output_mint);

-- First time a handle shared a mint, and its price 24h later.
CREATE TABLE IF NOT EXISTS shares (
  handle TEXT NOT NULL,
  mint TEXT NOT NULL,
  kind TEXT NOT NULL,
  label TEXT NOT NULL,
  symbol TEXT NOT NULL,
  name TEXT NOT NULL,
  image_url TEXT,
  price_at_share REAL,
  shared_at TEXT NOT NULL,
  price_24h REAL,
  change_24h_pct REAL,
  settled_at TEXT,
  PRIMARY KEY (handle, mint)
);
CREATE INDEX IF NOT EXISTS shares_pending ON shares(settled_at, shared_at);

CREATE TABLE IF NOT EXISTS wallet_sgt (
  wallet TEXT PRIMARY KEY,
  holder INTEGER NOT NULL,
  checked_at TEXT NOT NULL
);
`

export type Db = DatabaseSync

export function openDb(path: string): Db {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
  const db = new DatabaseSync(path)
  db.exec(SCHEMA)
  return db
}

export const nowIso = () => new Date().toISOString()
