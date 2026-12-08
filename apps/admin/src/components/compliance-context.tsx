import { createContext, useContext, type ReactNode } from 'react';

export type ComplianceStatus = {
  acknowledged: boolean;
  acknowledged_at?: string;
  acknowledged_by_username?: string;
  version?: string;
};

export type ComplianceContextValue = {
  status: ComplianceStatus | null;
  canAcknowledge: boolean;
  openSign: () => void;
};

const ComplianceContext = createContext<ComplianceContextValue>({
  status: null,
  canAcknowledge: false,
  openSign: () => undefined,
});

export function ComplianceProvider({
  value,
  children,
}: {
  value: ComplianceContextValue;
  children: ReactNode;
}) {
  return <ComplianceContext.Provider value={value}>{children}</ComplianceContext.Provider>;
}

export function useCompliance() {
  return useContext(ComplianceContext);
}
