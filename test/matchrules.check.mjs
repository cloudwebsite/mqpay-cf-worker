/**
 * 匹配规则默认值 / 归一化冒烟（含 dcep）。
 */
import assert from 'node:assert/strict';
import {
  defaultAppMatchRules,
  normalizeMatchRules,
} from '../src/modules/matchrules/matchrules.ts';

const def = defaultAppMatchRules();
assert.equal(def.watch_packages.dcep, 'cn.gov.pbc.dcep');
assert.ok(def.match_keywords.includes('数字钱包'));
assert.ok(def.match_keywords.includes('数字人民币钱包'));

const merged = normalizeMatchRules({
  version: 1,
  watch_packages: { wechat: 'com.tencent.mm', alipay: 'com.eg.android.AlipayGphone' },
  match_keywords: ['收款'],
  amount_patterns: [{ name: 'yuan', regex: '([0-9]+)元', group: 1 }],
});
assert.equal(merged.watch_packages.dcep, 'cn.gov.pbc.dcep', '缺 dcep 时应自动补齐');
assert.equal(merged.match_keywords[0], '收款');

console.log('matchrules.check: ok');
