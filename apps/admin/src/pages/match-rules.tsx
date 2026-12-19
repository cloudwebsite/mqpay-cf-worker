import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RefreshCcw, Save } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/page-shell';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ApiError, api } from '@/lib/api';

type AmountPattern = { name: string; regex: string; group: number };

type MatchTemplate = {
  id: string;
  channel: string;
  pkg: string;
  title_equals?: string[];
  title_contains?: string[];
  content_contains_any?: string[];
  money_from?: 'title' | 'content';
};

type AppMatchRules = {
  version: number;
  updated_at?: string;
  watch_packages: Record<string, string>;
  ignore_keywords: string[];
  match_keywords: string[];
  sanitize_patterns: string[];
  amount_patterns: AmountPattern[];
  templates?: MatchTemplate[];
};

function rulesToText(rules: AppMatchRules): string {
  return JSON.stringify(rules, null, 2);
}

export function MatchRulesPage() {
  const qc = useQueryClient();
  const [text, setText] = useState('');

  const q = useQuery({
    queryKey: ['match-rules'],
    queryFn: async () => (await api.get<AppMatchRules>('/match-rules')).data,
  });

  useEffect(() => {
    if (q.data) setText(rulesToText(q.data));
  }, [q.data]);

  const save = useMutation({
    mutationFn: async (raw: string) => {
      const parsed = JSON.parse(raw) as AppMatchRules;
      return api.put('/match-rules', parsed);
    },
    onSuccess: (r) => {
      toast.success(r.msg || '已保存');
      void qc.invalidateQueries({ queryKey: ['match-rules'] });
    },
    onError: (e) => {
      toast.error(e instanceof ApiError ? e.message : e instanceof SyntaxError ? 'JSON 格式不正确' : '保存失败');
    },
  });

  const reset = useMutation({
    mutationFn: () => api.post('/match-rules/reset', {}),
    onSuccess: (r) => {
      toast.success(r.msg || '已重置');
      void qc.invalidateQueries({ queryKey: ['match-rules'] });
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : '重置失败'),
  });

  return (
    <>
      <PageHeader
        title="匹配规则"
        description="v5 以 templates（包名→官方标题→正文）为主，含支付宝店员通；忽略词勿用裸「提现/账单/活动」。须含 dcep 包名 cn.gov.pbc.dcep"
        className="mb-4 border-b border-border pb-4"
      />

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
          <div>
            <CardTitle>规则 JSON</CardTitle>
            <p className="mt-1 text-xs text-muted-foreground">
              公共地址：<code className="rounded bg-muted px-1">/api/v1/public/app-match-rules</code>
              {q.data?.updated_at ? ` · 更新于 ${q.data.updated_at}` : null}
            </p>
          </div>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={reset.isPending || save.isPending || q.isLoading}
              onClick={() => {
                if (reset.isPending) return;
                if (!window.confirm('确认重置为默认规则（含微信/支付宝/数字人民币）？')) return;
                reset.mutate();
              }}
            >
              <RefreshCcw /> 重置默认
            </Button>
            <Button
              size="sm"
              disabled={save.isPending || reset.isPending || q.isLoading}
              onClick={() => {
                if (save.isPending) return;
                save.mutate(text);
              }}
            >
              <Save /> {save.isPending ? '保存中…' : '保存'}
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <textarea
            className="min-h-[28rem] w-full rounded-md border border-border bg-background p-3 font-mono text-xs leading-5"
            value={text}
            onChange={(e) => setText(e.target.value)}
            spellCheck={false}
          />
          <p className="mt-2 text-xs text-muted-foreground">
            保存后 App 约 1 分钟内拉取；请勿删掉 watch_packages.dcep。
          </p>
        </CardContent>
      </Card>
    </>
  );
}
