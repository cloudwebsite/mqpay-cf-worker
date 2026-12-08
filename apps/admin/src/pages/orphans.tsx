import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RefreshCw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { EmptyRow, PageHeader, Panel, Pagination, Toolbar } from '@/components/page-shell';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { api, ApiError } from '@/lib/api';

interface OrphanRow {
  id: number;
  type: string;
  type_label: string;
  price: string;
  pid: string;
  src_ip: string;
  created_at_text: string;
}

const LIMIT = 20;

export function OrphansPage() {
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<number[]>([]);
  const [confirm, setConfirm] = useState<{
    open: boolean;
    title: string;
    desc?: string;
    action?: () => Promise<void>;
  }>({ open: false, title: '' });

  const query = useQuery({
    queryKey: ['orphans', page],
    queryFn: async () => {
      const qs = new URLSearchParams({ page: String(page), limit: String(LIMIT) });
      const r = await api.get<OrphanRow[]>(`/orphans?${qs.toString()}`);
      return { rows: r.data ?? [], count: r.count ?? 0 };
    },
  });

  function refresh() {
    setSelected([]);
    void qc.invalidateQueries({ queryKey: ['orphans'] });
  }

  const remove = useMutation({
    mutationFn: (ids: number[]) => api.del('/orphans', { ids }),
    onSuccess: (r) => {
      toast.success(r.msg || '已删除');
      refresh();
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : '删除失败'),
  });

  const rows = query.data?.rows ?? [];
  const count = query.data?.count ?? 0;
  const allChecked = rows.length > 0 && selected.length === rows.length;

  return (
    <>
      <PageHeader
        title="孤儿单"
        description="设备上报金额未匹配到待支付订单时记在这里，便于人工核对"
        className="mb-4 border-b border-border pb-4"
      />

      <Toolbar>
        <Button variant="outline" size="sm" onClick={refresh} disabled={query.isFetching}>
          <RefreshCw className={query.isFetching ? 'animate-spin' : ''} /> 刷新
        </Button>
        <Button
          variant="destructive"
          size="sm"
          disabled={!selected.length}
          onClick={() =>
            setConfirm({
              open: true,
              title: `删除 ${selected.length} 条孤儿单？`,
              desc: '仅清除记录，不影响已支付订单。',
              action: async () => {
                await remove.mutateAsync(selected);
              },
            })
          }
        >
          <Trash2 /> 批量删除
        </Button>
      </Toolbar>

      <Panel className="mt-3">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">
                <input
                  type="checkbox"
                  checked={allChecked}
                  onChange={(e) => setSelected(e.target.checked ? rows.map((r) => r.id) : [])}
                  aria-label="全选"
                />
              </TableHead>
              <TableHead className="w-16">ID</TableHead>
              <TableHead className="w-36">渠道</TableHead>
              <TableHead className="w-24">金额</TableHead>
              <TableHead className="w-24">收款码 PID</TableHead>
              <TableHead className="w-32">来源 IP</TableHead>
              <TableHead>上报时间</TableHead>
              <TableHead className="w-20">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {!rows.length ? (
              <EmptyRow colSpan={8} text="暂无孤儿单" />
            ) : (
              rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell>
                    <input
                      type="checkbox"
                      checked={selected.includes(r.id)}
                      onChange={(e) =>
                        setSelected((prev) =>
                          e.target.checked ? [...prev, r.id] : prev.filter((x) => x !== r.id),
                        )
                      }
                      aria-label={`选择孤儿单 ${r.id}`}
                    />
                  </TableCell>
                  <TableCell className="tabular-nums text-muted-foreground">{r.id}</TableCell>
                  <TableCell>{r.type_label}</TableCell>
                  <TableCell className="tabular-nums">¥ {r.price}</TableCell>
                  <TableCell className="tabular-nums">{r.pid || '—'}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">{r.src_ip || '—'}</TableCell>
                  <TableCell className="text-xs tabular-nums text-muted-foreground">
                    {r.created_at_text}
                  </TableCell>
                  <TableCell>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-destructive"
                      onClick={() =>
                        setConfirm({
                          open: true,
                          title: '删除这条孤儿单？',
                          desc: `#${r.id} · ${r.type_label} · ¥${r.price}`,
                          action: async () => {
                            await remove.mutateAsync([r.id]);
                          },
                        })
                      }
                    >
                      删除
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
        <Pagination page={page} limit={LIMIT} count={count} onPage={setPage} />
      </Panel>

      <ConfirmDialog
        open={confirm.open}
        title={confirm.title}
        description={confirm.desc}
        destructive
        busy={remove.isPending}
        onOpenChange={(v) => setConfirm((c) => ({ ...c, open: v }))}
        onConfirm={async () => {
          try {
            await confirm.action?.();
          } finally {
            setConfirm((c) => ({ ...c, open: false }));
          }
        }}
      />
    </>
  );
}
