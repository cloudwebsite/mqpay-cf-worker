import { ComplianceStatusBadge } from '@/components/compliance-status-badge';
import { useCompliance } from '@/components/compliance-context';

/** 挂到页头标题旁 / actions 区，避免单独占一整行。 */
export function ComplianceHeaderBadge() {
  const { status, canAcknowledge, openSign } = useCompliance();
  if (!status) return null;
  return (
    <ComplianceStatusBadge
      status={status}
      canAcknowledge={canAcknowledge}
      onSign={openSign}
    />
  );
}
