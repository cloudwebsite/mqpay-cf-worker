import { useMemo, useState } from 'react';
import { ShieldAlert, ShieldCheck } from 'lucide-react';
import { complianceCopy } from '@/lib/compliance-copy';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

type ComplianceStatus = {
  acknowledged: boolean;
  acknowledged_at?: string;
  acknowledged_by_username?: string;
  version?: string;
};

type Props = {
  status: ComplianceStatus;
  canAcknowledge?: boolean;
  onSign?: () => void;
};

function fmtDate(iso?: string, withTime = false) {
  if (!iso) return '-';
  try {
    const d = new Date(iso);
    return withTime ? d.toLocaleString() : d.toLocaleDateString();
  } catch {
    return iso;
  }
}

/** 页头徽章：已确认可复看；待确认可点开签署。 */
export function ComplianceStatusBadge({ status, canAcknowledge = true, onSign }: Props) {
  const [reviewOpen, setReviewOpen] = useState(false);
  const acknowledged = status.acknowledged;
  const mode = acknowledged ? 'acked' : 'pending';

  const tooltip = useMemo(() => {
    if (!acknowledged) {
      return canAcknowledge ? complianceCopy.submit : complianceCopy.badge.pending;
    }
    return complianceCopy.badge.by(
      status.acknowledged_by_username || '-',
      fmtDate(status.acknowledged_at, true)
    );
  }, [acknowledged, canAcknowledge, status]);

  function onBadgeClick() {
    if (!acknowledged && canAcknowledge) {
      onSign?.();
      return;
    }
    setReviewOpen(true);
  }

  return (
    <>
      <button
        type="button"
        title={tooltip}
        onClick={onBadgeClick}
        className={cn(
          'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors select-none',
          mode === 'acked'
            ? 'border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300'
            : 'border border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200'
        )}
      >
        {mode === 'acked' ? <ShieldCheck className="size-3.5" /> : <ShieldAlert className="size-3.5" />}
        <span>{mode === 'acked' ? complianceCopy.badge.acked : complianceCopy.badge.pending}</span>
      </button>

      {reviewOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div
            className="flex max-h-[90vh] w-full max-w-4xl flex-col rounded-lg border border-border bg-card shadow-lg"
            role="dialog"
            aria-modal="true"
          >
            <div className="flex items-center gap-2 border-b border-border px-5 py-4">
              {mode === 'acked' ? (
                <ShieldCheck className="size-5 shrink-0 text-emerald-600" />
              ) : (
                <ShieldAlert className="size-5 shrink-0 text-amber-500" />
              )}
              <h2 className="text-base font-medium">
                {mode === 'acked' ? complianceCopy.review.title : complianceCopy.title}
              </h2>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
              <p className="mb-3.5 text-sm leading-relaxed text-muted-foreground">
                {mode === 'acked'
                  ? complianceCopy.review.metadata(
                      status.acknowledged_by_username || '-',
                      fmtDate(status.acknowledged_at, true)
                    )
                  : complianceCopy.intro}
              </p>

              <div className="mb-4 max-h-96 space-y-4 overflow-y-auto rounded-md border border-border bg-muted/40 p-5 text-sm">
                {complianceCopy.sections.map((sec) => (
                  <div key={sec.title}>
                    <p className="mb-1.5 font-medium">{sec.title}</p>
                    <p className="leading-relaxed text-muted-foreground">{sec.body}</p>
                  </div>
                ))}
              </div>

              {mode === 'acked' ? (
                <>
                  <p className="mb-2 text-sm font-medium">{complianceCopy.review.ackedTextLabel}</p>
                  <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm leading-relaxed text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-100">
                    {complianceCopy.confirmFull}
                  </div>
                </>
              ) : null}
            </div>

            <div className="flex justify-end border-t border-border px-5 py-3">
              <Button variant="outline" onClick={() => setReviewOpen(false)}>
                {complianceCopy.review.close}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
