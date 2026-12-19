/**
 * 匹配规则默认值 / 归一化冒烟（含 dcep / v4 templates）。
 */
import assert from 'node:assert/strict';
import {
  defaultAppMatchRules,
  normalizeMatchRules,
  titleAllowedForChannel,
} from '../src/modules/matchrules/matchrules.ts';

const def = defaultAppMatchRules();
assert.equal(def.version, 5);
assert.equal(def.watch_packages.dcep, 'cn.gov.pbc.dcep');
assert.ok(def.match_keywords.includes('数字钱包'));
assert.ok(def.match_keywords.includes('数字人民币钱包'));
assert.ok(Array.isArray(def.templates) && def.templates.length > 0);
assert.ok(def.templates.some((t) => t.id === 'alipay_dianyuantong'));
assert.ok(!def.ignore_keywords.includes('提现'));
assert.ok(def.ignore_keywords.includes('提现到账'));

const merged = normalizeMatchRules({
  version: 1,
  watch_packages: { wechat: 'com.tencent.mm', alipay: 'com.eg.android.AlipayGphone' },
  match_keywords: ['收款'],
  amount_patterns: [{ name: 'yuan', regex: '([0-9]+)元', group: 1 }],
});
assert.equal(merged.watch_packages.dcep, 'cn.gov.pbc.dcep', '缺 dcep 时应自动补齐');
assert.equal(merged.match_keywords[0], '收款');
assert.ok((merged.templates ?? []).length > 0, '缺 templates 字段时应回填默认');

const emptyTpl = normalizeMatchRules({
  ...def,
  templates: [],
});
assert.equal(emptyTpl.templates?.length, 0, '显式空 templates 应保留（兼容关键词路径）');

assert.equal(titleAllowedForChannel(def, 'alipay', '你已成功收款0.80元'), true);
assert.equal(titleAllowedForChannel(def, 'alipay', '店员通'), true);
assert.equal(titleAllowedForChannel(def, 'alipay', '张三'), false);
assert.equal(titleAllowedForChannel(def, 'wechat', '微信收款助手'), true);
assert.equal(titleAllowedForChannel(def, 'wechat', ''), false, '空 title 在有模板时必填');

console.log('matchrules.check: ok');
