'use client';

import { RotateCw } from 'lucide-react';

export function RetryButton() {
  return (
    <button type="button" className="btn-primary" onClick={() => window.location.reload()}>
      <RotateCw size={15} /> Try again
    </button>
  );
}
