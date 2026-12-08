/** App 渠道字符串 ↔ 订单/通道内部 type */

export const CHANNELS = ['wechat', 'alipay', 'dcep'] as const;
export type ChannelId = (typeof CHANNELS)[number];

export function normalizeChannel(raw: string | undefined | null): ChannelId | null {
  const c = (raw ?? '').trim().toLowerCase();
  if (c === 'wechat' || c === 'wx' || c === '1') return 'wechat';
  if (c === 'alipay' || c === 'zfb' || c === '2') return 'alipay';
  if (c === 'dcep' || c === 'rmb' || c === 'rmbpay' || c === '4') return 'dcep';
  return null;
}

export function channelToType(ch: ChannelId): number {
  switch (ch) {
    case 'wechat':
      return 1;
    case 'alipay':
      return 2;
    case 'dcep':
      return 4;
  }
}

export function typeToChannel(type: number): ChannelId | null {
  if (type === 1) return 'wechat';
  if (type === 2) return 'alipay';
  if (type === 4) return 'dcep';
  return null;
}

export function parseChannelsCsv(csv: string): ChannelId[] {
  const out: ChannelId[] = [];
  for (const part of csv.split(',')) {
    const c = normalizeChannel(part);
    if (c && !out.includes(c)) out.push(c);
  }
  return out;
}

export function channelsCsv(list: string[]): string {
  const out: ChannelId[] = [];
  for (const raw of list) {
    const c = normalizeChannel(raw);
    if (c && !out.includes(c)) out.push(c);
  }
  return out.join(',');
}

export function deviceSupportsChannel(csv: string, ch: ChannelId): boolean {
  return parseChannelsCsv(csv).includes(ch);
}
