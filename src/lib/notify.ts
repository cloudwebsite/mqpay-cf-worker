import type { Env, OrderRow } from './db.ts';
import { appSecret, getConfig } from './db.ts';
import { epaySign } from './sign.ts';
import { now } from './util.ts';

/** 退避序列（秒）。旧版 PHP 完全没有重试，这里补上。 */
const BACKOFF = [30, 120, 600, 3600, 21600, 21600];
const MAX_ATTEMPTS = 8;
const TIMEOUT_MS = 10_000;

export function payTypeToName(type: number): string {
  if (type === 1) return 'wxpay';
  if (type === 2) return 'alipay';
  if (type === 4) return 'rmb';
  return String(type);
}

export function nameToPayType(name: string): number | null {
  const n = name.trim().toLowerCase();
  // 不支持 QQ（qqpay/3）：无收款码与监控匹配，与 Go/Android 白名单一致
  if (n === 'qqpay' || n === 'qq' || n === '3') return null;
  if (n === 'wxpay' || n === 'wechat' || n === 'wx') return 1;
  if (n === 'alipay' || n === 'ali') return 2;
  // 示例页按钮用 rmbpay
  if (n === 'rmb' || n === 'dcep' || n === 'rmbpay') return 4;
  const num = Number.parseInt(n, 10);
  if (num === 1 || num === 2 || num === 4) return num;
  return null;
}

/** 构造发给商户的 query string（易支付标准参数） */
export async function buildNotifyPayload(env: Env, order: OrderRow): Promise<string> {
  const key = await appSecret(env);
  const params: Record<string, string> = {
    pid: String(order.pid),
    type: payTypeToName(order.type),
    out_trade_no: order.out_trade_no,
    trade_no: order.order_id,
    trade_status: 'TRADE_SUCCESS',
    money: order.money,
    really_money: order.truemoney,
    name: order.name,
    sitename: order.sitename,
  };
  const sign = epaySign(params, key);
  const qs = new URLSearchParams(params);
  qs.set('sign', sign);
  qs.set('sign_type', 'MD5');
  return qs.toString();
}

export async function enqueueNotify(env: Env, order: OrderRow): Promise<number> {
  const payload = await buildNotifyPayload(env, order);
  const r = await env.DB.prepare(
    'INSERT INTO notify_task (order_id, url, payload, attempts, next_at, done) VALUES (?, ?, ?, 0, ?, 0)'
  )
    .bind(order.order_id, order.notify_url, payload, now())
    .run();
  return Number(r.meta.last_row_id ?? 0);
}

/**
 * 判断商户响应是否算回调成功。三种模式（config.notify_success_body）：
 *
 *   `success`（默认）  正文 trim 后等于 `success` 或 `ok`（不区分大小写）。
 *                      业界易支付标准；**不认** JSON `code=1`。
 *   `@any2xx`          只看 HTTP 状态码，2xx 即成功。
 *   `@json:字段=值`    解析 JSON 检查字段（可选高级配置，非默认）。
 */
export function isSuccessBody(body: string, expect: string): boolean {
  const b = body.trim();
  if (expect === '@any2xx') return true; // 只由 HTTP 状态码决定
  if (expect.startsWith('@json:')) {
    const spec = expect.slice('@json:'.length);
    const eq = spec.indexOf('=');
    if (eq <= 0) return false;
    const field = spec.slice(0, eq).trim();
    const want = spec.slice(eq + 1).trim();
    if (!field || !want) return false;
    try {
      const j = JSON.parse(b) as Record<string, unknown>;
      return String(j[field]) === want;
    } catch {
      return false;
    }
  }
  const got = b.toLowerCase();
  const exp = expect.trim().toLowerCase() || 'success';
  if (got === exp) return true;
  // 默认 success 模式兼认 ok（彩虹系常见）
  if (exp === 'success' && got === 'ok') return true;
  return false;
}

/**
 * 投递一次。返回 true 表示已成功（或任务不存在/已完成）。
 */
export async function deliverTask(env: Env, taskId: number): Promise<boolean> {
  const task = await env.DB.prepare('SELECT * FROM notify_task WHERE id = ?')
    .bind(taskId)
    .first<{
      id: number;
      order_id: string;
      url: string;
      payload: string;
      attempts: number;
      next_at: number;
      done: number;
    }>();
  if (!task || task.done === 1) return true;

  const expect = await getConfig(env, 'notify_success_body', 'success');
  const url = task.url.includes('?') ? `${task.url}&${task.payload}` : `${task.url}?${task.payload}`;

  let ok = false;
  let err = '';
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    const res = await fetch(url, {
      method: 'GET',
      signal: ctrl.signal,
      headers: { 'user-agent': 'mqpay-notify/1.0' },
    });
    clearTimeout(timer);
    // ⚠️ 判定必须用**完整**响应体，不能先截断：
    // 商户成功响应里常带 JWT/长 JSON（这里实测 >500 字符），
    // 先 slice 再 JSON.parse 会因字符串不完整而抛错 → 把成功判成失败。
    // 只有写日志/入库时才截断。
    const raw = await res.text();
    ok = res.ok && isSuccessBody(raw, expect);
    if (!ok) err = `HTTP ${res.status} body=${raw.slice(0, 120)}`;
  } catch (e) {
    err = String(e).slice(0, 160);
  }

  if (ok) {
    await env.DB.prepare('UPDATE notify_task SET done = 1, last_error = ? WHERE id = ?')
      .bind('', taskId)
      .run();
    await env.DB.prepare('UPDATE orders SET status = ? WHERE order_id = ? AND status = ?')
      .bind(1, task.order_id, 2)
      .run();
    return true;
  }

  const attempts = task.attempts + 1;
  const delay = BACKOFF[Math.min(attempts - 1, BACKOFF.length - 1)] ?? 21600;
  const finished = attempts >= MAX_ATTEMPTS ? 1 : 0;

  await env.DB.prepare(
    'UPDATE notify_task SET attempts = ?, next_at = ?, done = ?, last_error = ? WHERE id = ?'
  )
    .bind(attempts, now() + delay, finished, err, taskId)
    .run();

  await env.DB.prepare('UPDATE orders SET notify_attempts = ? WHERE order_id = ?')
    .bind(attempts, task.order_id)
    .run();

  // 已支付但回调没成功 → 标记 2（后台显示"回调失败"，便于人工补单）
  await env.DB.prepare('UPDATE orders SET status = 2 WHERE order_id = ? AND status = 1')
    .bind(task.order_id)
    .run();

  return false;
}

/** 立即尝试一次（失败不抛错，交给 cron 重试） */
export async function tryNotifyNow(env: Env, taskId: number): Promise<void> {
  try {
    await deliverTask(env, taskId);
  } catch (e) {
    console.error('notify immediate failed', e);
  }
}
