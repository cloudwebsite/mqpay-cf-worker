/**
 * 孤儿单：App 推送未匹配到待支付订单时写入 unmatched_push。
 */
import type { Env } from '../../lib/db';
import type { ApiResult } from '../../http/respond';
import { fail, ok, table } from '../../http/respond';
import { PAY_TYPE } from '../shared/labels';

export type OrphanRow = {
  id: number;
  type: string;
  type_label: string;
  price: string;
  pid: string;
  t: string;
  src_ip: string;
  created_at: number;
  created_at_text: string;
};

function fmtTs(ts: number): string {
  if (!ts) return '—';
  const d = new Date(ts * 1000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

export async function listOrphans(env: Env, p: Record<string, string>): Promise<ApiResult> {
  const page = Math.max(1, Number.parseInt(p['page'] || '1', 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(p['limit'] || '20', 10) || 20));
  const offset = (page - 1) * limit;

  const totalRow = await env.DB.prepare('SELECT COUNT(*) AS c FROM unmatched_push').first<{ c: number }>();
  const count = totalRow?.c ?? 0;

  const rows = await env.DB.prepare(
    `SELECT id, type, price, pid, t, src_ip, created_at
     FROM unmatched_push
     ORDER BY id DESC
     LIMIT ? OFFSET ?`,
  )
    .bind(limit, offset)
    .all<{
      id: number;
      type: string;
      price: string;
      pid: string;
      t: string;
      src_ip: string;
      created_at: number;
    }>();

  const data: OrphanRow[] = (rows.results ?? []).map((r) => {
    const typeNum = Number.parseInt(String(r.type), 10);
    return {
      id: r.id,
      type: String(r.type ?? ''),
      type_label: PAY_TYPE[typeNum] ?? String(r.type ?? '—'),
      price: String(r.price ?? ''),
      pid: String(r.pid ?? ''),
      t: String(r.t ?? ''),
      src_ip: String(r.src_ip ?? ''),
      created_at: r.created_at,
      created_at_text: fmtTs(r.created_at),
    };
  });

  return table(data, count);
}

export async function removeOrphans(env: Env, p: Record<string, string>): Promise<ApiResult> {
  const raw = String(p['id'] || p['ids'] || '').trim();
  if (!raw) return fail('缺少 id');
  const ids = raw
    .split(',')
    .map((x) => Number.parseInt(x.trim(), 10))
    .filter((n) => Number.isFinite(n) && n > 0);
  if (!ids.length) return fail('缺少有效 id');

  const placeholders = ids.map(() => '?').join(',');
  await env.DB.prepare(`DELETE FROM unmatched_push WHERE id IN (${placeholders})`)
    .bind(...ids)
    .run();
  return ok(`已删除 ${ids.length} 条孤儿单`);
}
