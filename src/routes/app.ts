/**
 * 统一 App 协议（与 go-api 对齐）：
 * POST /app/push/:callback_id
 * POST /app/heartbeat
 * POST /app/bind | /app/unbind
 */
import type { Env, OrderRow } from '../lib/db';
import { STATUS, getConfigInt } from '../lib/db';
import { loadAppMatchRules, titleAllowedForChannel } from '../modules/matchrules/matchrules';
import {
  appBindSign,
  appHeartbeatSign,
  appPushSign,
  verifyHex,
  withinSkew,
} from '../lib/app-sign';
import {
  channelToType,
  deviceSupportsChannel,
  normalizeChannel,
  parseChannelsCsv,
} from '../lib/channels';
import { enqueueNotify, tryNotifyNow } from '../lib/notify';
import { clientIp, json, now } from '../lib/util';
import * as deviceRepo from '../modules/devices/device.repository';
import {
  bindPhone,
  configVer,
  unbindPhone,
} from '../modules/devices/device.service';

async function readJsonBody(req: Request): Promise<Record<string, unknown>> {
  try {
    const body = (await req.json()) as Record<string, unknown>;
    return body && typeof body === 'object' ? body : {};
  } catch {
    return {};
  }
}

function str(v: unknown): string {
  if (v === null || v === undefined) return '';
  return String(v).trim();
}

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function checkBound(
  boundId: string,
  reqDeviceId: string
): { ok: true } | { ok: false; error: string } {
  if (!boundId) return { ok: false, error: 'not_bound' };
  if (boundId !== reqDeviceId) return { ok: false, error: 'bound_elsewhere' };
  return { ok: true };
}

export async function handleAppPush(
  req: Request,
  env: Env,
  callbackId: string,
  ctx?: ExecutionContext
): Promise<Response> {
  const body = await readJsonBody(req);
  const t = num(body.t);
  const channelRaw = str(body.channel);
  const price = str(body.price);
  const nonce = str(body.nonce);
  const sign = str(body.sign);
  const deviceId = str(body.device_id);
  const title = str(body.title);
  const channel = normalizeChannel(channelRaw);

  if (!callbackId || !channel || !price || !nonce || !sign || !deviceId) {
    return json({ code: -1, error: 'invalid_request' }, 400);
  }
  if (!withinSkew(t)) {
    return json({ code: -1, error: 'timestamp skew' }, 400);
  }

  const dev = await deviceRepo.findByCallbackId(env.DB, callbackId);
  if (!dev || dev.status !== 1) {
    return json({ code: -1, error: 'unknown_callback' }, 404);
  }
  const expect = appPushSign(callbackId, t, channel, price, nonce, dev.secret);
  if (!verifyHex(expect, sign)) {
    return json({ code: -1, error: 'bad_sign' }, 401);
  }
  const bound = checkBound(dev.bound_device_id, deviceId);
  if (!bound.ok) {
    return json({ code: -1, error: bound.error }, bound.error === 'bound_elsewhere' ? 409 : 403);
  }
  if (!deviceSupportsChannel(dev.channels, channel)) {
    return json({ code: -1, error: 'channel not enabled on device' }, 400);
  }

  const rules = await loadAppMatchRules(env);
  if (!titleAllowedForChannel(rules, channel, title)) {
    return json({ code: -1, error: 'invalid_title' }, 400);
  }

  const typeNum = channelToType(channel);
  const ts = now();
  await deviceRepo.update(env.DB, dev.id, { last_pay: ts, update_time: ts });
  // 兼容旧 jkstate 展示
  await env.DB.prepare(
    "INSERT INTO config (k, v) VALUES ('jkstate', '1') ON CONFLICT(k) DO UPDATE SET v = '1'"
  ).run();

  // 优先匹配本设备下属通道的订单；无 device 关联时回退全局金额+type
  let order =
    (await env.DB.prepare(
      `SELECT o.* FROM orders o
       LEFT JOIN passages p ON p.id = o.passage_id
       WHERE o.truemoney = ? AND o.status = ? AND o.type = ?
         AND (p.device_id = ? OR o.passage_id = 0 OR p.device_id IS NULL OR p.device_id = 0)
       ORDER BY CASE WHEN p.device_id = ? THEN 0 ELSE 1 END, o.id
       LIMIT 1`
    )
      .bind(price, STATUS.PENDING, typeNum, dev.id, dev.id)
      .first<OrderRow>()) ?? null;

  if (!order) {
    await env.DB.prepare(
      'INSERT INTO unmatched_push (type, price, pid, t, sign, src_ip, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    )
      .bind(String(typeNum), price, String(dev.id), String(t), sign, clientIp(req), ts)
      .run();
    return json({ code: 0, msg: '无匹配订单，已记录' });
  }

  await env.DB.batch([
    env.DB.prepare(
      'UPDATE orders SET status = ?, pay_time = ?, close_time = ? WHERE id = ? AND status = ?'
    ).bind(STATUS.PAID, ts, ts, order.id, STATUS.PENDING),
    env.DB.prepare('DELETE FROM tmp_price WHERE oid = ?').bind(order.order_id),
  ]);

  if (!order.notify_url) {
    return json({ code: 0, msg: '成功（未配置回调地址）' });
  }
  const taskId = await enqueueNotify(env, order);
  if (ctx) ctx.waitUntil(tryNotifyNow(env, taskId));
  else await tryNotifyNow(env, taskId);
  return json({ code: 0, msg: '成功' });
}

export async function handleAppHeartbeat(req: Request, env: Env): Promise<Response> {
  const body = await readJsonBody(req);
  const callbackId = str(body.callback_id);
  const t = num(body.t);
  const nonce = str(body.nonce);
  const sign = str(body.sign);
  const deviceId = str(body.device_id);
  const clientVer = str(body.config_ver);
  const connType = str(body.conn_type) || 'http';

  if (!callbackId || !nonce || !sign || !deviceId) {
    return json({ ok: false, error: 'invalid_request' }, 400);
  }
  if (!withinSkew(t)) {
    return json({ ok: false, error: 'timestamp skew' }, 400);
  }

  const dev = await deviceRepo.findByCallbackId(env.DB, callbackId);
  if (!dev || dev.status !== 1) {
    return json({ ok: false, error: 'not_found' }, 404);
  }
  const expect = appHeartbeatSign(callbackId, t, nonce, dev.secret);
  if (!verifyHex(expect, sign)) {
    return json({ ok: false, error: 'bad_sign' }, 401);
  }
  const bound = checkBound(dev.bound_device_id, deviceId);
  if (!bound.ok) {
    return json({ ok: false, error: bound.error }, bound.error === 'bound_elsewhere' ? 409 : 403);
  }

  const ts = now();
  await deviceRepo.update(env.DB, dev.id, {
    last_heart: ts,
    conn_type: connType.slice(0, 16),
    update_time: ts,
  });
  await env.DB.prepare(
    "INSERT INTO config (k, v) VALUES ('jkstate', '1') ON CONFLICT(k) DO UPDATE SET v = '1'"
  ).run();

  const channels = parseChannelsCsv(dev.channels);
  const ver = configVer(channels, dev.name);
  const out: Record<string, unknown> = { ok: true, config_ver: ver };
  if (clientVer !== ver) {
    out.config = {
      version: ver,
      channels,
      account: { name: dev.name, channels },
    };
  }
  return json(out);
}

export async function handleAppBind(req: Request, env: Env): Promise<Response> {
  const body = await readJsonBody(req);
  const callbackId = str(body.callback_id);
  const t = num(body.t);
  const nonce = str(body.nonce);
  const sign = str(body.sign);
  const deviceId = str(body.device_id);
  const deviceName = str(body.device_name);

  if (!callbackId || !nonce || !sign || !deviceId) {
    return json({ ok: false, error: 'invalid_body' }, 400);
  }
  if (!withinSkew(t)) {
    return json({ ok: false, error: 'invalid_request' }, 400);
  }

  const dev = await deviceRepo.findByCallbackId(env.DB, callbackId);
  if (!dev || dev.status !== 1) {
    return json({ ok: false, error: 'not_found' }, 404);
  }
  const expect = appBindSign(callbackId, t, nonce, deviceId, dev.secret);
  if (!verifyHex(expect, sign)) {
    return json({ ok: false, error: 'bad_sign' }, 401);
  }

  const r = await bindPhone(env.DB, callbackId, deviceId, deviceName);
  if (!r.ok) {
    return json(
      { ok: false, error: r.error, bound_device_name: r.bound_device_name ?? '' },
      r.status ?? 400
    );
  }
  return json({ ok: true });
}

export async function handleAppUnbind(req: Request, env: Env): Promise<Response> {
  const body = await readJsonBody(req);
  const callbackId = str(body.callback_id);
  const t = num(body.t);
  const nonce = str(body.nonce);
  const sign = str(body.sign);
  const deviceId = str(body.device_id);

  if (!callbackId || !nonce || !sign || !deviceId) {
    return json({ ok: false, error: 'invalid_body' }, 400);
  }
  if (!withinSkew(t)) {
    return json({ ok: false, error: 'invalid_request' }, 400);
  }

  const dev = await deviceRepo.findByCallbackId(env.DB, callbackId);
  if (!dev) {
    return json({ ok: false, error: 'not_found' }, 404);
  }
  const expect = appBindSign(callbackId, t, nonce, deviceId, dev.secret);
  if (!verifyHex(expect, sign)) {
    return json({ ok: false, error: 'bad_sign' }, 401);
  }

  const r = await unbindPhone(env.DB, callbackId, deviceId);
  if (!r.ok) {
    return json({ ok: false, error: r.error }, r.status ?? 400);
  }
  return json({ ok: true });
}

/** 未使用：保留 getConfigInt 导入以免 tree-shake 误删扩展点 */
void getConfigInt;
