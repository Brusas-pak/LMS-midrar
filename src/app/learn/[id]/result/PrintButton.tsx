'use client';

import { Printer } from 'lucide-react';

/** The browser's print window can also "Save as PDF". */
export function PrintButton() {
  return (
    <button type="button" className="btn-primary" onClick={() => window.print()}>
      <Printer size={16} /> Print / save PDF
    </button>
  );
}
