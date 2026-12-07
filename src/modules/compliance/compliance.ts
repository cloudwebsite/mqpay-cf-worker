/**
 * 合规使用声明：支付/交易相关后台一次性确认。
 * 状态落在 D1 config 表（k = compliance_acknowledgement_v1）。
 */
import { getConfig, setConfig, type Env } from '../../lib/db';
import { fail, okData, type ApiResult } from '../../http/respond';

export const COMPLIANCE_VERSION = 'v1';
export const COMPLIANCE_CONFIG_KEY = 'compliance_acknowledgement_v1';

const SEG1 = '我已阅读并理解上述合规声明提醒';
const SEG2 = '知悉相关法律风险';
const SEG3 = '并确认自行承担部署运营和收费行为产生的法律责任';
const FULL =
  '我已阅读并理解上述合规声明提醒，知悉相关法律风险，并确认自行承担部署、运营和收费行为产生的法律责任';

export type ComplianceStatus = {
  acknowledged: boolean;
  acknowledged_at?: string;
  acknowledged_by_admin_id?: number;
  acknowledged_by_username?: string;
  version?: string;
};

type RecordShape = {
  acknowledged: boolean;
  acknowledged_at: string;
  acknowledged_by_admin_id: number;
  acknowledged_by_username: string;
  acknowledged_text: string;
  version: string;
};

export async function getComplianceStatus(env: Env): Promise<ComplianceStatus> {
  const raw = await getConfig(env, COMPLIANCE_CONFIG_KEY, '');
  if (!raw) return { acknowledged: false, version: COMPLIANCE_VERSION };
  try {
    const rec = JSON.parse(raw) as RecordShape;
    if (!rec.acknowledged || rec.version !== COMPLIANCE_VERSION) {
      return { acknowledged: false, version: COMPLIANCE_VERSION };
    }
    return {
      acknowledged: true,
      acknowledged_at: rec.acknowledged_at,
      acknowledged_by_admin_id: rec.acknowledged_by_admin_id,
      acknowledged_by_username: rec.acknowledged_by_username,
      version: rec.version,
    };
  } catch {
    return { acknowledged: false, version: COMPLIANCE_VERSION };
  }
}

export async function isComplianceAcknowledged(env: Env): Promise<boolean> {
  const st = await getComplianceStatus(env);
  return st.acknowledged;
}

export async function acknowledgeCompliance(
  env: Env,
  body: { segment1?: string; segment2?: string; segment3?: string },
  admin: { id: number; username: string }
): Promise<ApiResult> {
  const seg1 = (body.segment1 ?? '').trim();
  const seg2 = (body.segment2 ?? '').trim();
  const seg3 = (body.segment3 ?? '').trim();
  if (seg1 !== SEG1 || seg2 !== SEG2 || seg3 !== SEG3) {
    return fail('text_mismatch');
  }
  const prefix = '并确认自行承担部署';
  if (!seg3.startsWith(prefix)) return fail('text_mismatch');
  const full = `${seg1}，${seg2}，${prefix}、${seg3.slice(prefix.length)}`;
  if (full !== FULL) return fail('text_mismatch');

  const cur = await getComplianceStatus(env);
  if (cur.acknowledged) return okData({ already_acknowledged: true });

  const rec: RecordShape = {
    acknowledged: true,
    acknowledged_at: new Date().toISOString(),
    acknowledged_by_admin_id: admin.id,
    acknowledged_by_username: admin.username,
    acknowledged_text: FULL,
    version: COMPLIANCE_VERSION,
  };
  await setConfig(env, COMPLIANCE_CONFIG_KEY, JSON.stringify(rec));
  return okData({ already_acknowledged: false });
}

/** 超管 role=1；普通管理员 role=2 */
export function isSuperAdmin(role: number | undefined): boolean {
  return role === 1 || role === undefined;
}

/**
 * 判定是否为支付/交易受保护路径（已登录之后调用）。
 * 不拦：compliance / me / logout / profile / stats / system-info / logs 只读等。
 */
export function complianceProtectedPath(path: string, method: string): boolean {
  const m = method.toUpperCase();
  if (path.startsWith('/compliance')) return false;
  if (path === '/me' || path === '/logout') return false;
  if (path.startsWith('/profile')) return false;
  if (path === '/stats' || path === '/system-info' || path === '/captcha') return false;
  if (path === '/logs' && m === 'GET') return false;

  const prefixes = [
    '/orders',
    '/orphans',
    '/devices',
    '/passages',
    '/match-rules',
    '/config',
    '/admins',
    '/upload',
  ];
  return prefixes.some((p) => path === p || path.startsWith(p + '/'));
}
