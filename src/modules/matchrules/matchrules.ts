import { getConfig, setConfig, type Env } from '../../lib/db';
import { fail, okData, type ApiResult } from '../../http/respond';

/** 与 Go / Android 对齐的配置键 */
export const CONFIG_KEY_MATCH_RULES = 'app_payment_match_rules';

export type AmountPattern = { name: string; regex: string; group: number };

export type AppMatchRules = {
  version: number;
  updated_at?: string;
  watch_packages: Record<string, string>;
  ignore_keywords: string[];
  match_keywords: string[];
  sanitize_patterns: string[];
  amount_patterns: AmountPattern[];
};

export function defaultAppMatchRules(): AppMatchRules {
  return {
    version: 2,
    watch_packages: {
      wechat: 'com.tencent.mm',
      alipay: 'com.eg.android.AlipayGphone',
      dcep: 'cn.gov.pbc.dcep',
    },
    ignore_keywords: [
      '提现',
      '已打款',
      '转入零钱',
      '转入银行卡',
      '经营账户提现',
      '结算到账',
      '佣金到账',
      '你已支付',
      '你支付了',
      '付款成功',
      '支付成功',
      '已付款',
      '转账成功',
      '向商家付款',
      '付款给',
      '服务通知',
      '账单',
      '对账单',
      '月度',
      '活动',
      '碰一下',
      '0元领',
      '限量发放',
      '恢复原价',
      '昨日收款',
      '今日收款',
      '笔，总计',
      '笔总计',
      '红包封面',
      '好友推荐',
      '新的朋友',
      '语音通话',
      '视频通话',
      '正在通话',
      '表情包',
      '拍了拍',
    ],
    match_keywords: [
      '收款助手',
      '收款商业版',
      '成功收款',
      '已收款',
      '收款到账',
      '个人收款码',
      '二维码收款',
      '收钱码',
      '向你付款',
      '付款给你',
      '扫码向你付款',
      '通过扫码向你付款',
      '数字钱包',
      '数字人民币钱包',
      '数字人民币',
      '收到一笔',
      '收款',
      '到账',
      '收钱',
      '入账',
    ],
    sanitize_patterns: ['\\[\\s*\\d+\\s*条\\s*]', '\\d+\\s*条消息', '\\d+\\s*条新消息'],
    amount_patterns: [
      {
        name: 'yuan',
        regex: '(?<![0-9.])([0-9]+(?:\\.[0-9]{1,2})?)\\s*元(?!\\s*条)',
        group: 1,
      },
      {
        name: 'currency',
        regex: '[¥￥]\\s*([0-9]+(?:\\.[0-9]{1,2})?)',
        group: 1,
      },
    ],
  };
}

function cleanStrings(inList: unknown): string[] {
  if (!Array.isArray(inList)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of inList) {
    const s = String(raw ?? '').trim();
    if (!s || seen.has(s)) continue;
    seen.add(s);
    out.push(s);
  }
  return out;
}

function cleanAmountPatterns(inList: unknown): AmountPattern[] {
  if (!Array.isArray(inList)) return [];
  const out: AmountPattern[] = [];
  for (const raw of inList) {
    if (!raw || typeof raw !== 'object') continue;
    const obj = raw as Record<string, unknown>;
    const regex = String(obj.regex ?? '').trim();
    if (!regex) continue;
    let group = Number(obj.group ?? 1);
    if (!Number.isFinite(group) || group <= 0) group = 1;
    let name = String(obj.name ?? '').trim();
    if (!name) name = `p${out.length + 1}`;
    out.push({ name, regex, group });
  }
  return out;
}

export function normalizeMatchRules(input: Partial<AppMatchRules> | null | undefined): AppMatchRules {
  const def = defaultAppMatchRules();
  const inRules = input ?? {};
  const watch =
    inRules.watch_packages && Object.keys(inRules.watch_packages).length > 0
      ? Object.fromEntries(
          Object.entries(inRules.watch_packages)
            .map(([k, v]) => [String(k).trim().toLowerCase(), String(v ?? '').trim()] as const)
            .filter(([k, v]) => k && v),
        )
      : def.watch_packages;

  // 旧库若缺 dcep，合并补齐，避免 Admin 保存后仍丢数币
  if (!watch.dcep) watch.dcep = def.watch_packages.dcep;

  let match = cleanStrings(inRules.match_keywords);
  if (match.length === 0) match = def.match_keywords;

  let amounts = cleanAmountPatterns(inRules.amount_patterns);
  if (amounts.length === 0) amounts = def.amount_patterns;

  return {
    version: Number(inRules.version) > 0 ? Number(inRules.version) : def.version,
    updated_at: inRules.updated_at,
    watch_packages: watch,
    ignore_keywords: cleanStrings(inRules.ignore_keywords),
    match_keywords: match,
    sanitize_patterns: cleanStrings(inRules.sanitize_patterns),
    amount_patterns: amounts,
  };
}

function validateMatchRules(rules: AppMatchRules): string | null {
  if (rules.match_keywords.length === 0) return 'match_keywords required';
  if (rules.amount_patterns.length === 0) return 'amount_patterns_required';
  for (const p of rules.amount_patterns) {
    try {
      // Workers 支持 JS RegExp；环视在 V8 可用
      new RegExp(p.regex);
    } catch {
      return `bad amount pattern ${p.name}`;
    }
  }
  for (const pat of rules.sanitize_patterns) {
    try {
      new RegExp(pat);
    } catch {
      return 'bad sanitize pattern';
    }
  }
  return null;
}

export async function loadAppMatchRules(env: Env): Promise<AppMatchRules> {
  const raw = (await getConfig(env, CONFIG_KEY_MATCH_RULES, '')).trim();
  if (!raw) return defaultAppMatchRules();
  try {
    const parsed = JSON.parse(raw) as Partial<AppMatchRules>;
    return normalizeMatchRules(parsed);
  } catch {
    return defaultAppMatchRules();
  }
}

export async function saveAppMatchRules(env: Env, input: Partial<AppMatchRules>): Promise<ApiResult> {
  const amounts = cleanAmountPatterns(input.amount_patterns);
  if (amounts.length === 0) return fail('amount_patterns_required');
  const rules = normalizeMatchRules({ ...input, amount_patterns: amounts });
  const err = validateMatchRules(rules);
  if (err) return fail(err);
  rules.updated_at = new Date().toISOString();
  if (rules.version <= 0) rules.version = 1;
  await setConfig(env, CONFIG_KEY_MATCH_RULES, JSON.stringify(rules));
  return okData(rules, '已保存');
}

export async function resetAppMatchRules(env: Env): Promise<ApiResult> {
  const rules = defaultAppMatchRules();
  rules.updated_at = new Date().toISOString();
  await setConfig(env, CONFIG_KEY_MATCH_RULES, JSON.stringify(rules));
  return okData(rules, '已重置为默认');
}
