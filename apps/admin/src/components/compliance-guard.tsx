import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, type Me } from '@/lib/api';
import { complianceCopy } from '@/lib/compliance-copy';
import { ComplianceAckDialog } from '@/components/compliance-ack-dialog';
import {
  ComplianceProvider,
  type ComplianceStatus,
} from '@/components/compliance-context';
import { Button } from '@/components/ui/button';

export function ComplianceGuard({ me, children }: { me: Me; children: ReactNode }) {
  const [status, setStatus] = useState<ComplianceStatus | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const canAck = me.role === 1;

  const refresh = useCallback(async () => {
    try {
      const res = await api.get<ComplianceStatus>('/compliance/status');
      setStatus(res.data);
      if (!res.data.acknowledged) setDialogOpen(true);
    } catch {
      /* 门禁兜底 */
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    function onRequired() {
      setDialogOpen(true);
    }
    function onChanged() {
      void refresh();
    }
    window.addEventListener('mqpay-compliance-required', onRequired);
    window.addEventListener('mqpay-compliance-status-changed', onChanged);
    return () => {
      window.removeEventListener('mqpay-compliance-required', onRequired);
      window.removeEventListener('mqpay-compliance-status-changed', onChanged);
    };
  }, [refresh]);

  const ctx = useMemo(
    () => ({
      status,
      canAcknowledge: canAck,
      openSign: () => setDialogOpen(true),
    }),
    [status, canAck]
  );

  return (
    <ComplianceProvider value={ctx}>
      {status && !status.acknowledged ? (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-medium">合规声明待确认</p>
              <p className="mt-0.5 opacity-80">
                {canAck
                  ? '支付与交易相关功能在首次启用前需阅读并确认合规使用声明。'
                  : complianceCopy.staffBlockedMessage}
              </p>
            </div>
            {canAck ? (
              <Button size="sm" onClick={() => setDialogOpen(true)}>
                立即确认
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
      {children}
      <ComplianceAckDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        onAcknowledged={() => {
          void refresh();
          window.dispatchEvent(new Event('mqpay-compliance-status-changed'));
        }}
        canAcknowledge={canAck}
      />
    </ComplianceProvider>
  );
}
