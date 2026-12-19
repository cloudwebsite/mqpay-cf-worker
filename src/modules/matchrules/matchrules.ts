import type { Env } from '../../lib/db';
import { getConfig, setConfig } from '../../lib/db';
import { fail, okData, type ApiResult } from '../../http/respond';

/** 与 Go / Android 对齐的配置键 */
export const CONFIG_KEY_MATCH_RULES = 'app_payment_match_rules';

export type AmountPattern = { name: string; regex: string; group: number };

export type MatchTemplate = {
  id: string;
  channel: string;
  pkg: string;
  title_equals: string[];
  title_contains: string[];
  content_contains_any: string[];
  money_from: 'title' | 'content';
};

export type AppMatchRules = {
  version: number;
  updated_at?: string;
  watch_packages: Record<string, string>;
  ignore_keywords: string[];
  match_keywords: string[];
  sanitize_patterns: string[];
  amount_patterns: AmountPattern[];
  /** 主匹配路径；字段缺失时归一为默认；显式 [] 则走兼容 match_keywords */
  templates?: MatchTemplate[];
};

function defaultTemplates(): MatchTemplate[] {
  return [
    {
      id: 'alipay_success_title',
      channel: 'alipay',
      pkg: 'com.eg.android.AlipayGphone',
      title_equals: [],
      title_contains: ['你已成功收款'],
      content_contains_any: [],
      money_from: 'title',
    },
    {
      id: 'alipay_qrcode',
      channel: 'alipay',
      pkg: 'com.eg.android.AlipayGphone',
      title_equals: ['收钱码'],
      title_contains: [],
      content_contains_any: [],
      money_from: 'content',
    },
    {
      id: 'alipay_pay_notify',
      channel: 'alipay',
      pkg: 'com.eg.android.AlipayGphone',
      title_equals: ['收款通知'],
      title_contains: [],
      content_contains_any: ['通过扫码向你付款'],
      money_from: 'content',
    },
    {
      // 商家「店员通」推送：标题固定「店员通」，金额在正文「支付宝成功收款xx元」
      id: 'alipay_dianyuantong',
      channel: 'alipay',
      pkg: 'com.eg.android.AlipayGphone',
      title_equals: ['店员通'],
      title_contains: [],
      content_contains_any: ['成功收款'],
      money_from: 'content',
    },
    {
      id: 'wechat_pay',
      channel: 'wechat',
      pkg: 'com.tencent.mm',
      title_equals: ['微信支付'],
      title_contains: [],
      content_contains_any: ['微信支付收款', '二维码赞赏到账'],
      money_from: 'content',
    },
    {
      id: 'wechat_assistant',
      channel: 'wechat',
      pkg: 'com.tencent.mm',
      title_equals: ['微信收款助手'],
      title_contains: [],
      content_contains_any: ['微信支付收款', '收款到账', '个人收款码'],
      money_from: 'content',
    },
    {
      id: 'wechat_biz',
      channel: 'wechat',
      pkg: 'com.tencent.mm',
      title_equals: ['微信收款商业版'],
      title_contains: [],
      content_contains_any: ['收款'],
      money_from: 'content',
    },
    {
      id: 'dcep_notify',
      channel: 'dcep',
      pkg: 'cn.gov.pbc.dcep',
      title_equals: ['收款通知'],
      title_contains: [],
      content_contains_any: ['数字钱包', '数字人民币钱包'],
      money_from: 'content',
    },
  ];
}

export function defaultAppMatchRules(): AppMatchRules {
  return {
    version: 5,
    watch_packages: {
      wechat: 'com.tencent.mm',
      alipay: 'com.eg.android.AlipayGphone',
      dcep: 'cn.gov.pbc.dcep',
    },
    ignore_keywords: [
      // 勿用裸「提现」：营销尾巴「收钱提现免费」会误杀真收款
      '提现到账',
      '提现成功',
      '发起提现',
      '申请提现',
      '提现到',
      '零钱提现',
      '经营账户提现',
      '已打款',
      '转入零钱',
      '转入银行卡',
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
      // 勿用裸「账单」「活动」「月度」
      '服务通知',
      '对账单',
      '月度账单',
      '账单待确认',
      '电子账单',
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
    templates: defaultTemplates(),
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
    const group = Number(obj.group);
    out.push({
      name: String(obj.name ?? '').trim() || `p${out.length + 1}`,
      regex,
      group: Number.isFinite(group) && group > 0 ? group : 1,
    });
  }
  return out;
}

function cleanTemplates(inList: unknown): MatchTemplate[] | undefined {
  if (inList === undefined || inList === null) return undefined;
  if (!Array.isArray(inList)) return [];
  const out: MatchTemplate[] = [];
  for (let i = 0; i < inList.length; i++) {
    const raw = inList[i];
    if (!raw || typeof raw !== 'object') continue;
    const obj = raw as Record<string, unknown>;
    const channel = String(obj.channel ?? '')
      .trim()
      .toLowerCase();
    const pkg = String(obj.pkg ?? '').trim();
    if (!channel || !pkg) continue;
    const moneyFrom = String(obj.money_from ?? 'content')
      .trim()
      .toLowerCase();
    out.push({
      id: String(obj.id ?? '').trim() || `t${i + 1}`,
      channel,
      pkg,
      title_equals: cleanStrings(obj.title_equals),
      title_contains: cleanStrings(obj.title_contains),
      content_contains_any: cleanStrings(obj.content_contains_any),
      money_from: moneyFrom === 'title' ? 'title' : 'content',
    });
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
      : { ...def.watch_packages };

  // 旧库若缺 dcep，合并补齐，避免 Admin 保存后仍丢数币
  if (!watch.dcep) watch.dcep = def.watch_packages.dcep;

  let match = cleanStrings(inRules.match_keywords);
  if (match.length === 0) match = def.match_keywords;

  let amounts = cleanAmountPatterns(inRules.amount_patterns);
  if (amounts.length === 0) amounts = def.amount_patterns;

  // 字段缺失 → 默认模板；显式 [] → 兼容关键词路径
  const cleanedTemplates = cleanTemplates(
    Object.prototype.hasOwnProperty.call(inRules, 'templates') ? inRules.templates : undefined,
  );
  const templates = cleanedTemplates === undefined ? def.templates : cleanedTemplates;

  return {
    version: Number(inRules.version) > 0 ? Number(inRules.version) : def.version,
    updated_at: inRules.updated_at,
    watch_packages: watch,
    ignore_keywords: cleanStrings(inRules.ignore_keywords),
    match_keywords: match,
    sanitize_patterns: cleanStrings(inRules.sanitize_patterns),
    amount_patterns: amounts,
    templates,
  };
}

function validateMatchRules(rules: AppMatchRules): string | null {
  const templates = rules.templates ?? [];
  if (templates.length === 0 && rules.match_keywords.length === 0) {
    return 'templates or match_keywords required';
  }
  if (rules.amount_patterns.length === 0) return 'amount_patterns_required';
  for (const p of rules.amount_patterns) {
    if (!String(p.regex || '').trim()) return 'amount_patterns_required';
    try {
      // eslint-disable-next-line no-new
      new RegExp(p.regex);
    } catch {
      return `bad amount pattern ${p.name}`;
    }
  }
  for (const pat of rules.sanitize_patterns) {
    try {
      // eslint-disable-next-line no-new
      new RegExp(pat);
    } catch {
      return 'bad sanitize pattern';
    }
  }
  for (const t of templates) {
    if ((t.title_equals?.length ?? 0) === 0 && (t.title_contains?.length ?? 0) === 0) {
      return `template ${t.id} needs title_equals or title_contains`;
    }
  }
  return null;
}

/** 存库 JSON 是否仍是当前默认之前形态（需自动重置；含缺店员通模板的 v4）。 */
function matchRulesNeedV4Reset(raw: string, parsed: Partial<AppMatchRules>): boolean {
  const ver = Number(parsed.version ?? 0);
  if (ver > 0 && ver < 5) return true;
  try {
    const probe = JSON.parse(raw) as Record<string, unknown>;
    if (!Object.prototype.hasOwnProperty.call(probe, 'templates')) return true;
  } catch {
    return true;
  }
  for (const kw of parsed.ignore_keywords ?? []) {
    const s = String(kw ?? '').trim();
    if (s === '提现' || s === '账单' || s === '活动' || s === '月度') return true;
  }
  return false;
}

export async function loadAppMatchRules(env: Env): Promise<AppMatchRules> {
  const raw = (await getConfig(env, CONFIG_KEY_MATCH_RULES, '')).trim();
  if (!raw) return defaultAppMatchRules();
  try {
    const parsed = JSON.parse(raw) as Partial<AppMatchRules>;
    // 旧库：version<5 / 无 templates / 仍含裸忽略词 → 一次性重置为当前默认并落库
    if (matchRulesNeedV4Reset(raw, parsed)) {
      const reset = await resetAppMatchRules(env);
      if (reset.code === 1 && reset.data) {
        return reset.data as AppMatchRules;
      }
      return defaultAppMatchRules();
    }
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

function templateTitleMatches(tpl: MatchTemplate, title: string): boolean {
  const eq = tpl.title_equals ?? [];
  const ct = tpl.title_contains ?? [];
  if (eq.length > 0 && ct.length > 0) {
    return eq.some((s) => title === s) || ct.some((s) => title.includes(s));
  }
  if (eq.length > 0) return eq.some((s) => title === s);
  if (ct.length > 0) return ct.some((s) => title.includes(s));
  return true;
}

/** 推送标题是否命中该渠道模板；无模板时放行；有模板时 title 必填。 */
export function titleAllowedForChannel(rules: AppMatchRules, channel: string, title: string): boolean {
  const ch = String(channel || '')
    .trim()
    .toLowerCase();
  const list = (rules.templates ?? []).filter((t) => t.channel === ch);
  if (list.length === 0) return true;
  const t = String(title || '').trim();
  if (!t) return false;
  return list.some((tpl) => templateTitleMatches(tpl, t));
}
