/**
 * 空库建表：与 `migrations/0001_init.sql` / 根目录 `schema.sql` 同内容。
 * 一键部署若未跑到 wrangler migrations，访问 /setup 时会走这里补齐。
 *
 * 改表结构时三处一起改：migrations/0001_*.sql、schema.sql、本文件 SCHEMA_SQL。
 */
import type { Env } from './db';

/** 与 migrations/0001_init.sql 保持同步 */
export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS config (
  k TEXT PRIMARY KEY,
  v TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS devices (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  name              TEXT    NOT NULL DEFAULT '',
  callback_id       TEXT    NOT NULL UNIQUE,
  secret            TEXT    NOT NULL,
  channels          TEXT    NOT NULL DEFAULT 'wechat,alipay,dcep',
  status            INTEGER NOT NULL DEFAULT 1,
  bound_device_id   TEXT    NOT NULL DEFAULT '',
  bound_device_name TEXT    NOT NULL DEFAULT '',
  bound_at          INTEGER NOT NULL DEFAULT 0,
  last_heart        INTEGER NOT NULL DEFAULT 0,
  last_pay          INTEGER NOT NULL DEFAULT 0,
  conn_type         TEXT    NOT NULL DEFAULT '',
  create_time       INTEGER NOT NULL DEFAULT 0,
  update_time       INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_devices_callback ON devices(callback_id);

CREATE TABLE IF NOT EXISTS passages (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  device_id    INTEGER NOT NULL DEFAULT 0,
  type         INTEGER NOT NULL DEFAULT 1,
  code         INTEGER NOT NULL DEFAULT 0,
  zf_pid       TEXT    NOT NULL DEFAULT '',
  ewm_type     INTEGER NOT NULL DEFAULT 0,
  ewm          TEXT    NOT NULL DEFAULT '',
  balance      TEXT    NOT NULL DEFAULT '0.00',
  old_balance  TEXT    NOT NULL DEFAULT '0.00',
  succcount    INTEGER NOT NULL DEFAULT 0,
  succprice    TEXT    NOT NULL DEFAULT '0.00',
  is_status    INTEGER NOT NULL DEFAULT 0,
  status       INTEGER NOT NULL DEFAULT 1,
  hang_free    INTEGER NOT NULL DEFAULT 0,
  cookie       TEXT    NOT NULL DEFAULT '',
  money_change INTEGER NOT NULL DEFAULT 0,
  pay_qf       INTEGER NOT NULL DEFAULT 0,
  transfer     INTEGER NOT NULL DEFAULT 0,
  run_time     INTEGER NOT NULL DEFAULT 0,
  ck_time      INTEGER NOT NULL DEFAULT 0,
  remarks      TEXT    NOT NULL DEFAULT '',
  create_time  INTEGER NOT NULL DEFAULT 0,
  update_time  INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_passages_device ON passages(device_id);

CREATE TABLE IF NOT EXISTS orders (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id        TEXT    NOT NULL UNIQUE,
  out_trade_no    TEXT    NOT NULL,
  name            TEXT    NOT NULL DEFAULT '',
  type            INTEGER NOT NULL,
  pid             INTEGER NOT NULL DEFAULT 1,
  passage_id      INTEGER NOT NULL DEFAULT 0,
  money           TEXT    NOT NULL,
  truemoney       TEXT    NOT NULL,
  pay_url         TEXT    NOT NULL DEFAULT '',
  is_auto         INTEGER NOT NULL DEFAULT 1,
  notify_url      TEXT    NOT NULL DEFAULT '',
  return_url      TEXT    NOT NULL DEFAULT '',
  sitename        TEXT    NOT NULL DEFAULT '',
  param           TEXT    NOT NULL DEFAULT '',
  status          INTEGER NOT NULL DEFAULT 0,
  create_time     INTEGER NOT NULL,
  pay_time        INTEGER NOT NULL DEFAULT 0,
  close_time      INTEGER NOT NULL DEFAULT 0,
  notify_attempts INTEGER NOT NULL DEFAULT 0,
  ip              TEXT    NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_orders_match ON orders(truemoney, status, type, pid);
CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_out_trade_no ON orders(out_trade_no);
CREATE INDEX IF NOT EXISTS idx_orders_status_time ON orders(status, create_time);
CREATE INDEX IF NOT EXISTS idx_orders_passage ON orders(passage_id, status);

CREATE TABLE IF NOT EXISTS tmp_price (
  price      TEXT PRIMARY KEY,
  oid        TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS notify_task (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id   TEXT    NOT NULL,
  url        TEXT    NOT NULL,
  payload    TEXT    NOT NULL,
  attempts   INTEGER NOT NULL DEFAULT 0,
  next_at    INTEGER NOT NULL,
  done       INTEGER NOT NULL DEFAULT 0,
  last_error TEXT    NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_notify_due ON notify_task(done, next_at);

CREATE TABLE IF NOT EXISTS unmatched_push (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  type       TEXT,
  price      TEXT,
  pid        TEXT,
  t          TEXT,
  sign       TEXT,
  src_ip     TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS monitor_state (
  id         INTEGER PRIMARY KEY CHECK (id = 1),
  last_heart INTEGER NOT NULL DEFAULT 0,
  last_pay   INTEGER NOT NULL DEFAULT 0
);
INSERT OR IGNORE INTO monitor_state (id, last_heart, last_pay) VALUES (1, 0, 0);

CREATE TABLE IF NOT EXISTS admins (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT    NOT NULL UNIQUE,
  password_hash TEXT    NOT NULL,
  status        INTEGER NOT NULL DEFAULT 1,
  role          INTEGER NOT NULL DEFAULT 1,
  head_img      TEXT    NOT NULL DEFAULT '',
  created_at    INTEGER NOT NULL DEFAULT 0,
  update_time   INTEGER NOT NULL DEFAULT 0,
  login_time    INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS logs (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  uid         INTEGER NOT NULL DEFAULT 0,
  content     TEXT    NOT NULL DEFAULT '',
  ip          TEXT    NOT NULL DEFAULT '',
  create_time INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_logs_time ON logs(create_time);

CREATE TABLE IF NOT EXISTS uploads (
  hash       TEXT PRIMARY KEY,
  mime       TEXT    NOT NULL,
  size       INTEGER NOT NULL,
  data       TEXT    NOT NULL,
  created_at INTEGER NOT NULL
);

INSERT OR IGNORE INTO config (k, v) VALUES
  ('key', ''),
  ('merchant_key', ''),
  ('payQf', '1'),
  ('close', '5'),
  ('order_timeout', '5'),
  ('title', 'MqPay'),
  ('edition', 'v1.0.0'),
  ('keywords', ''),
  ('description', ''),
  ('footer', ''),
  ('url', ''),
  ('notify_success_body', 'success'),
  ('require_online', '1'),
  ('replay_window_seconds', '300'),
  ('admin_captcha', '1'),
  ('notify_max_attempts', '8'),
  ('DEBUG_PAGE', '0'),
  ('jkstate', '0');
`.trim();

/** 对空库执行建表；全部 IF NOT EXISTS / OR IGNORE，可重复调用。 */
export async function applySchema(env: Env): Promise<void> {
  await env.DB.exec(SCHEMA_SQL);
  // 未正式对外：回调成功体统一为纯文本 success（去掉历史默认 @json:code=1）
  await env.DB.prepare(
    `UPDATE config SET v = 'success' WHERE k = 'notify_success_body' AND v = '@json:code=1'`
  ).run();
}
