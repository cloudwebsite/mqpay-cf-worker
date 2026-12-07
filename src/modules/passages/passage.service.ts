/**
 * 通道业务：列表、保存、启停、删除。收款码挂靠监控设备。
 */
import type { Env } from '../../lib/db';
import type { ApiResult } from '../../http/respond';
import { fail, ok, table } from '../../http/respond';
import { filterVal, idsOf, intVal, pageArgs } from '../../http/request';
import { dayTs } from '../shared/format';
import * as repo from './passage.repository';
import { toListRow } from './passage.presenter';
import * as deviceRepo from '../devices/device.repository';

export async function listPassages(
  env: Env,
  p: Record<string, string>,
  _reqOrigin = ''
): Promise<ApiResult> {
  const { limit, offset } = pageArgs(p);
  const num = (k: 'type' | 'code' | 'status'): number | undefined => {
    const v = filterVal(p, k);
    return v === '' ? undefined : Number(v);
  };

  const { rows, count } = await repo.list(env.DB, {
    type: num('type'),
    code: num('code'),
    status: num('status'),
    startTs: dayTs(filterVal(p, 'start')),
    endTs: dayTs(filterVal(p, 'end'), true),
    zfPid: filterVal(p, 'zf_pid') || undefined,
    remarks: filterVal(p, 'remarks') || undefined,
    limit,
    offset,
  });

  // 不再按通道生成 App 扫码串；App 只扫「设备」bind JSON
  return table(
    rows.map((r) => ({
      ...toListRow(r),
      device_id: Number((r as { device_id?: number }).device_id ?? 0),
      app_config: '',
    })),
    count
  );
}

/** 新增（id=0）或修改 */
export async function savePassage(
  env: Env,
  p: Record<string, string>,
  id: number
): Promise<ApiResult> {
  const data = repo.parseFields(p);
  if (data['type'] === undefined) return fail('请选择支付模式');
  if (!data['ewm']) return fail('请填写收款码');

  const deviceId = Number(data['device_id'] ?? p['device_id'] ?? 0) || 0;
  if (!deviceId) return fail('请选择所属监控设备');
  const dev = await deviceRepo.findById(env.DB, deviceId);
  if (!dev || dev.status !== 1) return fail('所属设备不存在或已停用');
  data['device_id'] = deviceId;

  if (id) {
    data['update_time'] = Math.floor(Date.now() / 1000);
    await repo.update(env.DB, id, data);
    return ok('保存成功');
  }

  const t = repo.stamps();
  await repo.insert(env.DB, { ...data, create_time: t.create_time, update_time: t.update_time });
  return ok('添加成功');
}

export async function setPassageStatus(
  env: Env,
  p: Record<string, string>
): Promise<ApiResult> {
  const id = intVal(p, 'id');
  if (!id) return fail('缺少 id');
  await repo.setStatus(env.DB, id, intVal(p, 'status'));
  return ok('设置成功');
}

export async function removePassages(env: Env, p: Record<string, string>): Promise<ApiResult> {
  const list = idsOf(p);
  if (!list.length) return fail('缺少 id');
  await repo.removeMany(env.DB, list);
  return ok(`已删除 ${list.length} 条`);
}
