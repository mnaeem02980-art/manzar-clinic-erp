import React, { createContext, useContext, useState } from 'react';
import type { ClinicInfo, UserRole } from './api';

export type PrintPaperFormat = 'thermal' | 'a5' | 'a4' | 'a4-landscape';

export interface PrintMetaField {
  label: string;
  value: string;
}

export interface PrintSummaryLine {
  label: string;
  value: string;
  bold?: boolean;
}

export interface PrintableDocument {
  id?: string;
  title: string;
  subtitle?: string;
  defaultFormat?: PrintPaperFormat;
  filename?: string;
  meta?: PrintMetaField[];
  headers: string[];
  rows: string[][];
  summaryLines?: PrintSummaryLine[];
  customNote?: string;
  footerText?: string;
  showSignature?: boolean;
}

interface PrintContextValue {
  openPrintStudio: (doc: PrintableDocument) => void;
  closePrintStudio: () => void;
  activeDoc: PrintableDocument | null;
}

const PrintContext = createContext<PrintContextValue>({
  openPrintStudio: () => {},
  closePrintStudio: () => {},
  activeDoc: null,
});

export function usePrintStudio() {
  return useContext(PrintContext);
}

export const PrintProvider: React.FC<{
  clinic: ClinicInfo | null;
  userRole: UserRole;
  onClinicUpdated?: (next: Partial<ClinicInfo>) => void;
  children: React.ReactNode;
}> = ({ children }) => {
  const [activeDoc, setActiveDoc] = useState<PrintableDocument | null>(null);

  return (
    <PrintContext.Provider
      value={{
        activeDoc,
        openPrintStudio: (doc) => setActiveDoc(doc),
        closePrintStudio: () => setActiveDoc(null),
      }}
    >
      {children}
    </PrintContext.Provider>
  );
};
