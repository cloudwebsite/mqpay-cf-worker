import { useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { complianceCopy } from '@/lib/compliance-copy';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from 'sonner';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAcknowledged?: () => void;
  /** 非超管不可提交 */
  canAcknowledge?: boolean;
};

export function ComplianceAckDialog({
  open,
  onOpenChange,
  onAcknowledged,
  canAcknowledge = true,
}: Props) {
  const [segments, setSegments] = useState(['', '', '', '']);
  const [submitting, setSubmitting] = useState(false);
  const composing = useRef([false, false, false, false]);
  const inputRefs = useRef<Array<HTMLInputElement | null>>([null, null, null, null]);

  useEffect(() => {
    if (open) {
      setSegments(['', '', '', '']);
      setTimeout(() => inputRefs.current[0]?.focus(), 50);
    }
  }, [open]);

  const allValid = useMemo(
    () => complianceCopy.expected.every((exp, i) => segments[i] === exp),
    [segments]
  );

  if (!open) return null;

  function blockPaste() {
    toast.error(complianceCopy.pasteBlocked);
  }

  function onSegChange(idx: number, value: string) {
    if (!composing.current[idx] && value.length - (segments[idx]?.length || 0) > 1) {
      blockPaste();
      return;
    }
    setSegments((prev) => {
      const next = [...prev];
      next[idx] = value;
      return next;
    });
  }

  async function handleSubmit() {
    if (!canAcknowledge || !allValid || submitting) return;
    setSubmitting(true);
    try {
      await api.post('/compliance/acknowledge', {
        segment1: segments[0],
        segment2: segments[1],
        segment3: segments[2] + segments[3],
      });
      toast.success('合规声明已确认，感谢您的合规承诺');
      onOpenChange(false);
      onAcknowledged?.();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : '';
      if (msg === 'text_mismatch') {
        toast.error('确认文字输入有误，请检查后重试');
      } else if (msg.includes('super_admin')) {
        toast.error('该操作需超级管理员完成');
      } else {
        toast.error('提交失败，请稍后重试');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div
        className="flex max-h-[90vh] w-full max-w-4xl flex-col rounded-lg border border-border bg-card shadow-lg"
        role="dialog"
        aria-modal="true"
      >
        <div className="border-b border-border px-5 py-4">
          <h2 className="text-base font-medium">{complianceCopy.title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{complianceCopy.intro}</p>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          <div className="mb-4 max-h-64 space-y-3 overflow-y-auto rounded-md border border-border bg-muted/40 p-4 text-sm">
            {complianceCopy.sections.map((sec) => (
              <div key={sec.title}>
                <p className="mb-1 font-medium">{sec.title}</p>
                <p className="leading-relaxed text-muted-foreground">{sec.body}</p>
              </div>
            ))}
          </div>

          {!canAcknowledge ? (
            <p className="text-sm text-amber-700 dark:text-amber-300">
              {complianceCopy.staffBlockedMessage}
            </p>
          ) : (
            <>
              <p className="mb-2 text-sm font-medium">{complianceCopy.confirmLabel}</p>
              <div
                className="mb-3 select-none rounded-md border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm leading-relaxed text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100"
                onCopy={(e) => e.preventDefault()}
                onCut={(e) => e.preventDefault()}
                onContextMenu={(e) => e.preventDefault()}
              >
                {complianceCopy.confirmFull}
              </div>
              <div className="flex flex-wrap items-center gap-1 text-sm">
                {complianceCopy.expected.map((_, idx) => (
                  <span key={idx} className="inline-flex items-center gap-1">
                    <Input
                      ref={(el) => {
                        inputRefs.current[idx] = el;
                      }}
                      value={segments[idx]}
                      maxLength={complianceCopy.maxLengths[idx]}
                      placeholder={`（${complianceCopy.maxLengths[idx]}字）`}
                      autoComplete="off"
                      spellCheck={false}
                      className={
                        segments[idx] === complianceCopy.expected[idx]
                          ? 'border-green-500'
                          : segments[idx] &&
                              !complianceCopy.expected[idx].startsWith(segments[idx])
                            ? 'border-red-500'
                            : undefined
                      }
                      style={{
                        width: idx === 0 ? 200 : idx === 3 ? 220 : 140,
                      }}
                      onPaste={(e) => {
                        e.preventDefault();
                        blockPaste();
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        blockPaste();
                      }}
                      onContextMenu={(e) => e.preventDefault()}
                      onCompositionStart={() => {
                        composing.current[idx] = true;
                      }}
                      onCompositionEnd={(e) => {
                        composing.current[idx] = false;
                        onSegChange(idx, (e.target as HTMLInputElement).value);
                      }}
                      onChange={(e) => onSegChange(idx, e.target.value)}
                    />
                    {idx < 3 ? (
                      <span className="text-muted-foreground">{idx === 2 ? '、' : '，'}</span>
                    ) : null}
                  </span>
                ))}
              </div>
              <p className="mt-2 text-xs text-muted-foreground">{complianceCopy.punctuationHint}</p>
            </>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-border px-5 py-3">
          <Button variant="outline" disabled={submitting} onClick={() => onOpenChange(false)}>
            {complianceCopy.cancel}
          </Button>
          {canAcknowledge ? (
            <Button disabled={!allValid || submitting} onClick={() => void handleSubmit()}>
              {complianceCopy.submit}
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
