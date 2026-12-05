/**
 * 监控设备：CRUD、绑机、重置密钥、bind payload。
 */
import type { Env } from '../../lib/db';
import { getConfig } from '../../lib/db';
import { channelsCsv, parseChannelsCsv, type ChannelId } from '../../lib/channels';
import { now, originOf } from '../../lib/util';
import type { ApiResult } from '../../http/respond';
import { fail, ok, okData, table } from '../../http/respond';
import { idsOf, intVal } from '../../http/request';
import { monitorStateOf } from '../stats/stats.service';
import * as repo from './device.repository';
import type { DeviceRow } from './device.repository';

function monitorLabel(state: ReturnType<typeof monitorStateOf>): string {
  switch (state) {
    case 'online':
      return '设备在线';
    case 'degraded':
      return '设备异常';
    default:
      return '设备离线';
  }
}

function randToken(len: number): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  let out = '';
  for (const b of bytes) out += alphabet[b % alphabet.length];
  return out;
}

export type AppBindPayload = {
  v: number;
  name: string;
  base_url: string;
  push_url: string;
  heartbeat_url: string;
  heartbeat_ws_url: string;
  callback_id: string;
  secret: string;
  channels: string[];
};

export async function publicBase(env: Env, reqOrigin = ''): Promise<string> {
  return originOf((await getConfig(env, 'url')) || '') || originOf(reqOrigin);
}

export function buildBind(dev: DeviceRow, base: string): AppBindPayload {
  const baseUrl = base.replace(/\/+$/, '');
  const channels = parseChannelsCsv(dev.channels);
  return {
    v: 1,
    name: dev.name || `设备${dev.id}`,
    base_url: baseUrl,
    push_url: `${baseUrl}/app/push/${dev.callback_id}`,
    heartbeat_url: `${baseUrl}/app/heartbeat`,
    heartbeat_ws_url: '',
    callback_id: dev.callback_id,
    secret: dev.secret,
    channels,
  };
}

function present(dev: DeviceRow, base: string, withSecret = false) {
  const channels = parseChannelsCsv(dev.channels);
  const ts = now();
  // 停用设备一律离线；未上报 last_heart=0 → age=-1
  const heartAge =
    dev.status !== 1 || !dev.last_heart || dev.last_heart <= 0 ? -1 : Math.max(0, ts - dev.last_heart);
  const state = monitorStateOf(heartAge);
  const item: Record<string, unknown> = {
    id: dev.id,
    name: dev.name,
    callback_id: dev.callback_id,
    channels,
    channels_csv: dev.channels,
    status: dev.status,
    phone_bound: !!dev.bound_device_id,
    phone_name: dev.bound_device_name,
    phone_bound_at: dev.bound_at || null,
    last_heart: dev.last_heart,
    last_pay: dev.last_pay,
    conn_type: dev.conn_type,
    online: state === 'online',
    heart_age: heartAge,
    monitor_state: state,
    monitor_label: monitorLabel(state),
    create_time: dev.create_time,
    update_time: dev.update_time,
    push_url: base ? `${base.replace(/\/+$/, '')}/app/push/${dev.callback_id}` : '',
    heartbeat_url: base ? `${base.replace(/\/+$/, '')}/app/heartbeat` : '',
  };
  if (withSecret) item.secret = dev.secret;
  return item;
}

export async function listDevices(env: Env, reqOrigin = ''): Promise<ApiResult> {
  const base = await publicBase(env, reqOrigin);
  const rows = await repo.listAll(env.DB);
  return table(
    rows.map((r) => present(r, base)),
    rows.length
  );
}

export async function createDevice(
  env: Env,
  p: Record<string, string>,
  reqOrigin = ''
): Promise<ApiResult> {
  const name = (p['name'] ?? '').trim() || '监控设备';
  let chs = channelsCsv((p['channels'] ?? 'wechat,alipay,dcep').split(/[,，\s]+/));
  if (!chs) chs = 'wechat,alipay,dcep';
  const t = now();
  const callbackId = randToken(10);
  const secret = randToken(24);
  const id = await repo.insert(env.DB, {
    name,
    callback_id: callbackId,
    secret,
    channels: chs,
    status: 1,
    bound_device_id: '',
    bound_device_name: '',
    bound_at: 0,
    last_heart: 0,
    last_pay: 0,
    conn_type: '',
    create_time: t,
    update_time: t,
  });
  const dev = await repo.findById(env.DB, id);
  if (!dev) return fail('创建失败');
  const base = await publicBase(env, reqOrigin);
  const bind = buildBind(dev, base);
  return okData(
    { device: present(dev, base, true), bind, app_secret: secret, config_url: '' },
    '已创建设备'
  );
}

export async function updateDevice(
  env: Env,
  id: number,
  p: Record<string, string>
): Promise<ApiResult> {
  const dev = await repo.findById(env.DB, id);
  if (!dev) return fail('设备不存在');
  const data: Record<string, unknown> = { update_time: now() };
  if (p['name'] !== undefined) data.name = p['name'].trim();
  if (p['status'] !== undefined) data.status = Number(p['status']) ? 1 : 0;
  if (p['channels'] !== undefined) {
    const csv = channelsCsv(p['channels'].split(/[,，\s]+/));
    if (!csv) return fail('请至少选择一个渠道');
    data.channels = csv;
  }
  await repo.update(env.DB, id, data);
  const fresh = await repo.findById(env.DB, id);
  if (!fresh) return ok('已保存');
  // 列表页改渠道后直接用返回体刷新一行（省一次全量拉）
  return okData(present(fresh, ''), '已保存');
}

export async function removeDevices(env: Env, p: Record<string, string>): Promise<ApiResult> {
  const list = idsOf(p);
  if (!list.length) return fail('缺少 id');
  // 有挂靠通道时先清 device_id（未发版可直接删；这里保守置 0）
  for (const id of list) {
    await env.DB.prepare('UPDATE passages SET device_id = 0 WHERE device_id = ?').bind(id).run();
  }
  await repo.removeMany(env.DB, list);
  return ok(`已删除 ${list.length} 台设备`);
}

export async function resetSecret(
  env: Env,
  id: number,
  reqOrigin = ''
): Promise<ApiResult> {
  const dev = await repo.findById(env.DB, id);
  if (!dev) return fail('设备不存在');
  const secret = randToken(24);
  await repo.update(env.DB, id, {
    secret,
    bound_device_id: '',
    bound_device_name: '',
    bound_at: 0,
    update_time: now(),
  });
  const fresh = await repo.findById(env.DB, id);
  if (!fresh) return fail('重置失败');
  const base = await publicBase(env, reqOrigin);
  return okData(
    {
      device: present(fresh, base, true),
      bind: buildBind(fresh, base),
      app_secret: secret,
      config_url: '',
    },
    '已重置密钥并解除手机绑定'
  );
}

export async function releasePhone(env: Env, id: number): Promise<ApiResult> {
  const dev = await repo.findById(env.DB, id);
  if (!dev) return fail('设备不存在');
  await repo.update(env.DB, id, {
    bound_device_id: '',
    bound_device_name: '',
    bound_at: 0,
    update_time: now(),
  });
  return ok('已解除手机绑定');
}

export async function getBindConfig(
  env: Env,
  id: number,
  reqOrigin = ''
): Promise<ApiResult> {
  const dev = await repo.findById(env.DB, id);
  if (!dev || dev.status !== 1) return fail('设备不存在或已停用');
  const base = await publicBase(env, reqOrigin);
  return okData({ bind: buildBind(dev, base), config_url: '' });
}

export async function getDevice(env: Env, id: number, reqOrigin = ''): Promise<ApiResult> {
  const dev = await repo.findById(env.DB, id);
  if (!dev) return fail('设备不存在');
  const base = await publicBase(env, reqOrigin);
  return okData(present(dev, base));
}

/** App 绑机 */
export async function bindPhone(
  db: D1Database,
  callbackId: string,
  deviceId: string,
  deviceName: string
): Promise<{ ok: true } | { ok: false; error: string; bound_device_name?: string; status?: number }> {
  const dev = await repo.findByCallbackId(db, callbackId);
  if (!dev || dev.status !== 1) return { ok: false, error: 'not_found', status: 404 };
  if (dev.bound_device_id && dev.bound_device_id !== deviceId) {
    return {
      ok: false,
      error: 'bound_elsewhere',
      bound_device_name: dev.bound_device_name,
      status: 409,
    };
  }
  const t = now();
  await repo.update(db, dev.id, {
    bound_device_id: deviceId,
    bound_device_name: (deviceName || 'Android').slice(0, 40),
    bound_at: t,
    update_time: t,
  });
  return { ok: true };
}

export async function unbindPhone(
  db: D1Database,
  callbackId: string,
  deviceId: string
): Promise<{ ok: true } | { ok: false; error: string; status?: number }> {
  const dev = await repo.findByCallbackId(db, callbackId);
  if (!dev) return { ok: false, error: 'not_found', status: 404 };
  if (dev.bound_device_id && dev.bound_device_id !== deviceId) {
    return { ok: false, error: 'bound_elsewhere', status: 409 };
  }
  await repo.update(db, dev.id, {
    bound_device_id: '',
    bound_device_name: '',
    bound_at: 0,
    update_time: now(),
  });
  return { ok: true };
}

export function configVer(channels: ChannelId[], name: string): string {
  const raw = JSON.stringify({ channels, name });
  // 短版本：足够心跳比对
  let h = 0;
  for (let i = 0; i < raw.length; i++) h = (h * 31 + raw.charCodeAt(i)) >>> 0;
  return h.toString(16).padStart(8, '0');
}

export { intVal };
