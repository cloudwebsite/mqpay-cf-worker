/**
 * 易支付网关补齐：/mapi.php、/api.php?act=…
 * 鉴权与 submit 一致；退款/结算明确拒绝。
 */
import type { Env, OrderRow } from '../lib/db';
import { STATUS, appSecret, getConfig } from '../lib/db';
import { createOrder, getOrder } from '../lib/order';
import { enqueueNotify, deliverTask, payTypeToName } from '../lib/notify';
import { clientIp, json, publicUrl, readParams } from '../lib/util';

function epayOk(data: Record<string, unknown>, msg = 'succ'): Response {
  return json({ code: 1, msg, ...data });
}

function epayFail(msg: string, code = -1): Response {
  return json({ code, msg });
}

async function assertPidKey(env: Env, p: Record<string, string>): Promise<string | null> {
  const key = await appSecret(env);
  if (!key) return '商户密钥未配置';
  if (!(p['pid'] ?? '').trim()) return '缺少商户 ID';
  if ((p['key'] ?? '').trim() !== key) return '密钥错误';
  return null;
}

/** API 下单：响应含 payurl / qrcode / urlscheme 兼容字段 */
export async function handleMapi(req: Request, env: Env): Promise<Response> {
  const p = await readParams(req);
  const r = await createOrder(env, p, clientIp(req));
  if (!r.ok) return epayFail(r.msg, 0);

  const order = r.order!;
  const payPage = publicUrl(req, `/pay/${order.order_id}`);
  const raw = (r.payUrl ?? '').trim();
  const out: Record<string, unknown> = {
    trade_no: order.order_id,
    out_trade_no: order.out_trade_no,
    money: order.money,
    payurl: payPage,
  };
  if (raw) {
    if (/^(weixin|alipays|alipay):\/\//i.test(raw)) {
      out.urlscheme = raw;
    } else {
      out.qrcode = raw;
    }
  }
  return json({ code: 1, msg: '成功', ...out });
}

/** /api.php?act=order|orders|query|notify|refund|settle */
export async function handleApiPhp(req: Request, env: Env): Promise<Response> {
  const p = await readParams(req);
  const act = (p['act'] ?? '').trim().toLowerCase();
  if (!act) return epayFail('缺少 act');

  if (act === 'refund' || act === 'settle') {
    return epayFail('不支持退款/结算（免签无托管资金）');
  }

  const authErr = await assertPidKey(env, p);
  if (authErr) return epayFail(authErr);

  switch (act) {
    case 'query':
      return handleActQuery(env, p);
    case 'order':
      return handleActOrder(env, p);
    case 'orders':
      return handleActOrders(env, p);
    case 'notify':
      return handleActNotify(env, p);
    default:
      return epayFail(`不支持的 act=${act}`);
  }
}

async function handleActQuery(env: Env, _p: Record<string, string>): Promise<Response> {
  const pid = (await getConfig(env, 'pid', '1')) || '1';
  const title = (await getConfig(env, 'title', 'MqPay')) || 'MqPay';
  return epayOk({
    pid: Number.parseInt(pid, 10) || 1,
    active: 1,
    money: '0.00',
    settle_money: '0.00',
    orders: 0,
    username: title,
    type: 1,
  });
}

/** 业界 api.php 查单：1 已付（含通知失败）/ 0 未付 */
function paidFlag(status: number): number {
  return status === STATUS.PAID || status === STATUS.NOTIFY_FAILED ? 1 : 0;
}

function orderPayload(o: OrderRow): Record<string, unknown> {
  return {
    trade_no: o.order_id,
    out_trade_no: o.out_trade_no,
    name: o.name,
    money: o.money,
    realmoney: o.truemoney,
    type: payTypeToName(o.type),
    status: paidFlag(o.status),
    addtime: o.create_time,
    endtime: o.pay_time || 0,
    param: o.param || '',
  };
}

async function handleActOrder(env: Env, p: Record<string, string>): Promise<Response> {
  const tradeNo = (p['trade_no'] ?? '').trim();
  const outTradeNo = (p['out_trade_no'] ?? '').trim();
  if (!tradeNo && !outTradeNo) return epayFail('缺少 trade_no / out_trade_no');

  let order: OrderRow | null = null;
  if (tradeNo) {
    order = await getOrder(env, tradeNo);
  }
  if (!order && outTradeNo) {
    order = await env.DB.prepare('SELECT * FROM orders WHERE out_trade_no = ?')
      .bind(outTradeNo)
      .first<OrderRow>();
  }
  if (!order) return epayFail('订单不存在', 0);
  return epayOk(orderPayload(order));
}

async function handleActOrders(env: Env, p: Record<string, string>): Promise<Response> {
  let page = Number.parseInt(p['page'] ?? '1', 10);
  let limit = Number.parseInt(p['limit'] ?? '20', 10);
  if (!Number.isFinite(page) || page < 1) page = 1;
  if (!Number.isFinite(limit) || limit < 1) limit = 20;
  if (limit > 50) limit = 50;
  const offset = (page - 1) * limit;

  const countRow = await env.DB.prepare('SELECT COUNT(*) AS c FROM orders').first<{ c: number }>();
  const rows = await env.DB.prepare(
    'SELECT * FROM orders ORDER BY id DESC LIMIT ? OFFSET ?'
  )
    .bind(limit, offset)
    .all<OrderRow>();

  const list = (rows.results ?? []).map((o) => orderPayload(o));
  return epayOk({ data: list, count: countRow?.c ?? list.length, page, limit });
}

async function handleActNotify(env: Env, p: Record<string, string>): Promise<Response> {
  const tradeNo = (p['trade_no'] ?? '').trim();
  const outTradeNo = (p['out_trade_no'] ?? '').trim();
  if (!tradeNo && !outTradeNo) return epayFail('缺少 trade_no / out_trade_no');

  let order: OrderRow | null = null;
  if (tradeNo) order = await getOrder(env, tradeNo);
  if (!order && outTradeNo) {
    order = await env.DB.prepare('SELECT * FROM orders WHERE out_trade_no = ?')
      .bind(outTradeNo)
      .first<OrderRow>();
  }
  if (!order) return epayFail('订单不存在', 0);
  if (order.status === STATUS.PENDING) return epayFail('订单未支付');
  if (!order.notify_url) return epayFail('订单无回调地址');

  const taskId = await enqueueNotify(env, order);
  await deliverTask(env, taskId);
  return epayOk({}, '已重新通知');
}
