/**
 * 通道展示转换。
 *
 * old_type 保留数字枚举（1 微信 / 2 支付宝 / 4 数币）；type 是列表中文标签。
 */
import { PAY_CODE_LABEL, PAY_TYPE_LABEL } from '../shared/labels';
import { withTimes } from '../shared/format';
import type { PassageListRow } from './passage.repository';

export function toListRow(r: PassageListRow): Record<string, unknown> {
  return {
    ...withTimes(r, ['create_time']),
    old_type: r.type,
    old_code: r.code,
    type: PAY_TYPE_LABEL[Number(r.type)] ?? String(r.type),
    code: PAY_CODE_LABEL[Number(r.code)] ?? String(r.code),
  };
}
