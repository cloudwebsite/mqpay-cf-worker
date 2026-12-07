import { marks } from '../shared/sql';

export type DeviceRow = {
  id: number;
  name: string;
  callback_id: string;
  secret: string;
  channels: string;
  status: number;
  bound_device_id: string;
  bound_device_name: string;
  bound_at: number;
  last_heart: number;
  last_pay: number;
  conn_type: string;
  create_time: number;
  update_time: number;
};

const COLS =
  'id, name, callback_id, secret, channels, status, bound_device_id, bound_device_name, bound_at, last_heart, last_pay, conn_type, create_time, update_time';

export async function listAll(db: D1Database): Promise<DeviceRow[]> {
  const r = await db.prepare(`SELECT ${COLS} FROM devices ORDER BY id DESC`).all<DeviceRow>();
  return r.results ?? [];
}

export async function findById(db: D1Database, id: number): Promise<DeviceRow | null> {
  return (await db.prepare(`SELECT ${COLS} FROM devices WHERE id = ?`).bind(id).first<DeviceRow>()) ?? null;
}

export async function findByCallbackId(
  db: D1Database,
  callbackId: string
): Promise<DeviceRow | null> {
  return (
    (await db
      .prepare(`SELECT ${COLS} FROM devices WHERE callback_id = ?`)
      .bind(callbackId)
      .first<DeviceRow>()) ?? null
  );
}

export async function insert(
  db: D1Database,
  row: Omit<DeviceRow, 'id'>
): Promise<number> {
  const r = await db
    .prepare(
      `INSERT INTO devices (
        name, callback_id, secret, channels, status,
        bound_device_id, bound_device_name, bound_at,
        last_heart, last_pay, conn_type, create_time, update_time
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      row.name,
      row.callback_id,
      row.secret,
      row.channels,
      row.status,
      row.bound_device_id,
      row.bound_device_name,
      row.bound_at,
      row.last_heart,
      row.last_pay,
      row.conn_type,
      row.create_time,
      row.update_time
    )
    .run();
  return Number(r.meta.last_row_id ?? 0);
}

export async function update(
  db: D1Database,
  id: number,
  data: Record<string, unknown>
): Promise<void> {
  const keys = Object.keys(data);
  if (!keys.length) return;
  await db
    .prepare(`UPDATE devices SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`)
    .bind(...keys.map((k) => data[k]), id)
    .run();
}

export async function removeMany(db: D1Database, ids: number[]): Promise<void> {
  if (!ids.length) return;
  await db
    .prepare(`DELETE FROM devices WHERE id IN (${marks(ids.length)})`)
    .bind(...ids)
    .run();
}

/** 任一启用设备在窗口内有心跳则视为站点监控在线 */
export async function maxLastHeart(db: D1Database): Promise<number> {
  const r = await db
    .prepare('SELECT MAX(last_heart) AS m FROM devices WHERE status = 1')
    .first<{ m: number | null }>();
  return Number(r?.m ?? 0);
}
