/**
 * 监控设备：CRUD、出示绑定二维码 / 复制 JSON、重置密钥、解绑手机、改渠道、看心跳时间。
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Pencil, Plus, QrCode, Smartphone, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { ApkDownload } from '@/components/apk-download';
import { ComplianceHeaderBadge } from '@/components/compliance-header-badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { api, ApiError, type MonitorState } from '@/lib/api';
import { cn } from '@/lib/utils';

interface DeviceRow {
  id: number;
  name: string;
  callback_id: string;
  channels: string[];
  status: number;
  phone_bound: boolean;
  phone_name: string;
  online: boolean;
  last_heart: number;
  heart_age?: number;
  conn_type?: string;
  monitor_state?: MonitorState;
  monitor_label?: string;
}

interface AppBind {
  v: number;
  name: string;
  base_url: string;
  push_url: string;
  heartbeat_url: string;
  heartbeat_ws_url: string;
  callback_id: string;
  secret: string;
  channels: string[];
}

const CHANNEL_OPTS = [
  { id: 'wechat', label: '微信' },
  { id: 'alipay', label: '支付宝' },
  { id: 'dcep', label: '数字人民币' },
] as const;

function channelLabel(id: string): string {
  return CHANNEL_OPTS.find((c) => c.id === id)?.label ?? id;
}

/** unix 秒 → YYYY-MM-DD HH:mm:ss；0/空显示 — */
function formatHeartTime(sec: number | null | undefined): string {
  if (!sec || sec <= 0) return '—';
  const d = new Date(sec * 1000);
  if (Number.isNaN(d.getTime())) return '—';
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ` +
    `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
  );
}

function heartAgeHint(age: number | undefined, lastHeart: number): string {
  if (!lastHeart || lastHeart <= 0 || age === undefined || age < 0) return '从未心跳';
  if (age < 60) return `${age} 秒前`;
  if (age < 3600) return `${Math.floor(age / 60)} 分钟前`;
  if (age < 86400) return `${Math.floor(age / 3600)} 小时前`;
  return `${Math.floor(age / 86400)} 天前`;
}

function resolveState(d: DeviceRow): MonitorState {
  if (d.status !== 1) return 'offline';
  return d.monitor_state ?? (d.online ? 'online' : 'offline');
}

function stateClass(state: MonitorState): string {
  switch (state) {
    case 'online':
      return 'text-emerald-600';
    case 'degraded':
      return 'text-amber-600';
    default:
      return 'text-muted-foreground';
  }
}

function qrSrc(text: string) {
  return `/enQrcode?url=${encodeURIComponent(text)}&size=10`;
}

export function DevicesPage() {
  const qc = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<string[]>(['wechat', 'alipay', 'dcep']);
  const [bind, setBind] = useState<AppBind | null>(null);
  const [editDev, setEditDev] = useState<DeviceRow | null>(null);
  const [editName, setEditName] = useState('');
  const [editChannels, setEditChannels] = useState<string[]>([]);

  const query = useQuery({
    queryKey: ['devices'],
    queryFn: async () => {
      const r = await api.get<DeviceRow[]>('/devices');
      return r.data ?? [];
    },
    refetchInterval: 15_000,
  });

  const create = useMutation({
    mutationFn: () =>
      api.post<{ device: DeviceRow; bind: AppBind }>('/devices', {
        name: name.trim() || '监控设备',
        channels: picked.join(','),
      }),
    onSuccess: (r) => {
      toast.success(r.msg || '已创建');
      setCreateOpen(false);
      setName('');
      if (r.data?.bind) setBind(r.data.bind);
      void qc.invalidateQueries({ queryKey: ['devices'] });
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : '创建失败'),
  });

  const saveEdit = useMutation({
    mutationFn: () => {
      if (!editDev) throw new Error('no device');
      if (!editChannels.length) throw new Error('请至少选择一个渠道');
      return api.patch(`/devices/${editDev.id}`, {
        name: editName.trim() || editDev.name,
        channels: editChannels.join(','),
      });
    },
    onSuccess: (r) => {
      toast.success(r.msg || '已保存');
      setEditDev(null);
      void qc.invalidateQueries({ queryKey: ['devices'] });
    },
    onError: (e) =>
      toast.error(e instanceof ApiError ? e.message : e instanceof Error ? e.message : '保存失败'),
  });

  const showBind = useMutation({
    mutationFn: (id: number) => api.get<{ bind: AppBind }>(`/devices/${id}/bind-config`),
    onSuccess: (r) => {
      if (r.data?.bind) setBind(r.data.bind);
      else toast.error('未返回绑定配置');
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : '获取失败'),
  });

  const reset = useMutation({
    mutationFn: (id: number) => api.post<{ bind: AppBind }>(`/devices/${id}/reset-secret`),
    onSuccess: (r) => {
      toast.success(r.msg || '已重置');
      if (r.data?.bind) setBind(r.data.bind);
      void qc.invalidateQueries({ queryKey: ['devices'] });
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : '重置失败'),
  });

  const release = useMutation({
    mutationFn: (id: number) => api.post(`/devices/${id}/release-phone`),
    onSuccess: (r) => {
      toast.success(r.msg || '已解绑');
      void qc.invalidateQueries({ queryKey: ['devices'] });
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : '解绑失败'),
  });

  const remove = useMutation({
    mutationFn: (ids: number[]) => api.del('/devices', { ids }),
    onSuccess: (r) => {
      toast.success(r.msg || '已删除');
      void qc.invalidateQueries({ queryKey: ['devices'] });
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : '删除失败'),
  });

  const bindJson = useMemo(() => (bind ? JSON.stringify(bind) : ''), [bind]);

  function openEdit(d: DeviceRow) {
    setEditDev(d);
    setEditName(d.name || '');
    setEditChannels([...(d.channels ?? [])]);
  }

  function toggleEditChannel(id: string) {
    setEditChannels((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">监控设备</h1>
          <p className="text-sm text-muted-foreground">
            一台设备可挂多渠道；可随时改渠道（App 下次心跳自动同步）；列表约每 15 秒刷新心跳。先装最新监控 App 再扫码绑定。
          </p>
        </div>
        <div className="flex flex-col items-stretch gap-2 sm:items-end">
          <div className="flex flex-wrap items-center justify-end gap-2">
            <ComplianceHeaderBadge />
            <Button
              onClick={() => {
                setPicked(['wechat', 'alipay', 'dcep']);
                setCreateOpen(true);
              }}
            >
              <Plus className="size-4" /> 创建设备
            </Button>
          </div>
          <ApkDownload size="sm" />
        </div>
      </div>

      <div className="rounded-md border border-border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>名称</TableHead>
              <TableHead>渠道</TableHead>
              <TableHead>状态</TableHead>
              <TableHead>心跳时间</TableHead>
              <TableHead>手机</TableHead>
              <TableHead className="text-right">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(query.data ?? []).map((d) => {
              const state = resolveState(d);
              const label =
                d.status !== 1
                  ? '已停用'
                  : d.monitor_label ??
                    (state === 'online' ? '设备在线' : state === 'degraded' ? '设备异常' : '设备离线');
              return (
                <TableRow key={d.id}>
                  <TableCell>
                    <div className="font-medium">{d.name || `设备 #${d.id}`}</div>
                    <div className="text-xs text-muted-foreground">{d.callback_id}</div>
                  </TableCell>
                  <TableCell className="text-sm">
                    {(d.channels ?? []).map(channelLabel).join(' / ') || '—'}
                  </TableCell>
                  <TableCell>
                    <span className={stateClass(state)}>{label}</span>
                    {d.conn_type ? (
                      <div className="text-xs text-muted-foreground">
                        {d.conn_type === 'ws' || d.conn_type === 'websocket'
                          ? 'WebSocket'
                          : d.conn_type}
                      </div>
                    ) : null}
                  </TableCell>
                  <TableCell className="text-sm">
                    <div className="font-mono text-xs tabular-nums">
                      {formatHeartTime(d.last_heart)}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {heartAgeHint(d.heart_age, d.last_heart)}
                    </div>
                  </TableCell>
                  <TableCell className="text-sm">
                    {d.phone_bound ? d.phone_name || '已绑定' : '未绑定'}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex flex-wrap justify-end gap-1">
                      <Button variant="ghost" size="sm" onClick={() => openEdit(d)}>
                        <Pencil className="size-3.5" /> 改渠道
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => showBind.mutate(d.id)}>
                        <QrCode className="size-3.5" /> 配置
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => reset.mutate(d.id)}>
                        重置密钥
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={!d.phone_bound}
                        onClick={() => release.mutate(d.id)}
                      >
                        <Smartphone className="size-3.5" /> 解绑手机
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          if (confirm(`删除设备「${d.name}」？下属收款码将解除挂靠。`)) {
                            remove.mutate([d.id]);
                          }
                        }}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
            {!query.isLoading && !(query.data ?? []).length ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center text-sm text-muted-foreground">
                  暂无设备，请先创建
                </TableCell>
              </TableRow>
            ) : null}
          </TableBody>
        </Table>
      </div>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>创建监控设备</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>备注名</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="店员机-1" />
            </div>
            <div>
              <Label>渠道</Label>
              <div className="mt-2 flex flex-wrap gap-3">
                {CHANNEL_OPTS.map((c) => (
                  <label key={c.id} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={picked.includes(c.id)}
                      onChange={(e) => {
                        setPicked((prev) =>
                          e.target.checked ? [...prev, c.id] : prev.filter((x) => x !== c.id)
                        );
                      }}
                    />
                    {c.label}
                  </label>
                ))}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              取消
            </Button>
            <Button
              disabled={!picked.length || create.isPending}
              onClick={() => create.mutate()}
            >
              创建
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!editDev} onOpenChange={(o) => !o && setEditDev(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>修改设备渠道</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>备注名</Label>
              <Input
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                placeholder="店员机-1"
              />
            </div>
            <div>
              <Label>支持渠道（可随时修改）</Label>
              <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
                {CHANNEL_OPTS.map((c) => {
                  const on = editChannels.includes(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => toggleEditChannel(c.id)}
                      className={cn(
                        'rounded-lg border px-3 py-2 text-left text-sm font-semibold transition-colors',
                        on
                          ? 'border-primary bg-primary/10 text-foreground'
                          : 'border-border text-muted-foreground hover:bg-muted/60'
                      )}
                    >
                      <div>{c.label}</div>
                      <div className="mt-0.5 text-xs font-normal opacity-80">
                        {on ? '已启用' : '未启用'}
                      </div>
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                保存后 App 下次心跳会同步新渠道，无需重新扫码。
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditDev(null)}>
              取消
            </Button>
            <Button
              disabled={!editChannels.length || saveEdit.isPending}
              onClick={() => saveEdit.mutate()}
            >
              {saveEdit.isPending ? '保存中…' : '保存'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!bind} onOpenChange={(o) => !o && setBind(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>App 扫码 / 手动配置</DialogTitle>
          </DialogHeader>
          {bind ? (
            <div className="space-y-3">
              <img
                src={qrSrc(bindJson)}
                alt="绑定二维码"
                className="mx-auto size-56 rounded-md border border-border bg-white p-2"
              />
              <p className="text-center text-xs text-muted-foreground">
                用监控 App 扫码；或复制下方 JSON 到 App「粘贴导入」
              </p>
              <pre className="max-h-40 overflow-auto rounded-md bg-muted p-2 text-xs break-all whitespace-pre-wrap">
                {bindJson}
              </pre>
              <Button
                className="w-full"
                variant="outline"
                onClick={() =>
                  void navigator.clipboard.writeText(bindJson).then(
                    () => toast.success('已复制配置 JSON'),
                    () => toast.error('复制失败')
                  )
                }
              >
                <Copy className="size-4" /> 复制配置 JSON
              </Button>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
