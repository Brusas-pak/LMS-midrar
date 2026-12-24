'use client';

import { Printer } from 'lucide-react';
import { printPage } from '@/lib/appNative';

/** The browser's print window can also "Save as PDF". */
export function PrintButton() {
  return (
    <button type="button" className="btn-primary" onClick={() => printPage()}>
      <Printer size={16} /> Print / save PDF
    </button>
  );
}
